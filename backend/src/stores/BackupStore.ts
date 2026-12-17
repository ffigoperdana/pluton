import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { sql } from 'drizzle-orm/sql';
import { DatabaseType } from '../db';
import { Backup, NewBackup, backups } from '../db/schema/backups';
import { BackupMirror } from '../types/backups';
import { mergeRemoteProgress, type RemoteProgressEvent } from '../utils/remoteBackupProgress';
import type { BackupHistoryQuery } from '../utils/backupHistoryQuery';
import {
	hasExportNamespaceReservation,
	assertExportBackupScope,
} from '../utils/managedExport/NamespaceReservation';

// Explicit projection: never hydrate source/storage configuration or credentials
// just to render history. Shared with the bounded plan-header summary.
export const backupHistoryColumns = {
	id: true,
	title: true,
	description: true,
	status: true,
	inProgress: true,
	errorMsg: true,
	download: true,
	createdAt: true,
	started: true,
	ended: true,
	completionStats: true,
	taskStats: true,
	mirrors: true,
} as const;

// This is the Date column's existing ended -> started fallback (created for old
// rows missing both). Keep this expression identical to migration 0013.
export const backupHistoryDate = sql<number>`coalesce(${backups.ended}, ${backups.started}, ${backups.createdAt})`;

/**
 * BackupStore is a class for managing backup records in the database.
 */
export class BackupStore {
	private db: DatabaseType;
	/**
	 * Per-backup promise chain that serializes `updateMirrorStatus` calls
	 * to prevent lost-update races when concurrent replications modify the
	 * same mirrors JSON array.
	 */
	private mirrorUpdateChain = new Map<string, Promise<Backup | null>>();

	constructor(db: DatabaseType) {
		this.db = db;
	}

	async getAll(): Promise<Backup[] | null> {
		const backups = await this.db.query.backups.findMany();
		return backups || null;
	}

	async getById(backupId: string): Promise<Backup | null> {
		const backup = await this.db.query.backups.findFirst({
			where: eq(backups.id, backupId),
		});

		return backup || null;
	}

	/** The plan's newest backup in history order (the Date column), in progress or not. */
	async latestPlanBackup(planId: string): Promise<Backup | null> {
		const rows = await this.db
			.select()
			.from(backups)
			.where(eq(backups.planId, planId))
			.orderBy(desc(backupHistoryDate), desc(backups.id))
			.limit(1);
		return rows[0] || null;
	}
	/** Bounded history lookup; never hydrate an entire plan history for comparison. */
	async comparisonCandidates(current: Backup) {
		const at = Math.floor((current.ended || current.started || current.createdAt).getTime() / 1000);
		return this.db
			.select()
			.from(backups)
			.where(
				and(
					eq(backups.planId, current.planId!),
					eq(backups.method, 'backup'),
					eq(backups.status, 'completed'),
					eq(backups.sourceId, current.sourceId),
					eq(backups.sourceType, current.sourceType),
					eq(backups.storageId, current.storageId!),
					eq(backups.storagePath, current.storagePath || ''),
					sql`coalesce(${backups.inProgress},0)=0 AND coalesce(${backups.success},1)!=0`,
					sql`(${backupHistoryDate}<${at} OR (${backupHistoryDate}=${at} AND ${backups.id}<${current.id}))`
				)
			)
			.orderBy(desc(backupHistoryDate), desc(backups.id))
			.limit(32);
	}

	/**
	 * Completed backups of a plan nearest to a moment: up to `limit` at or before it
	 * and up to `limit` after it, nearest first in each direction. Bounded; never
	 * hydrates a whole plan history.
	 */
	async completedNear(planId: string, at: Date, limit = 8): Promise<Backup[]> {
		const seconds = Math.floor(at.getTime() / 1000);
		const completed = and(
			eq(backups.planId, planId),
			eq(backups.method, 'backup'),
			eq(backups.status, 'completed'),
			sql`coalesce(${backups.inProgress},0)=0 AND coalesce(${backups.success},1)!=0`
		);
		const before = await this.db
			.select()
			.from(backups)
			.where(and(completed, sql`${backupHistoryDate}<=${seconds}`))
			.orderBy(desc(backupHistoryDate), desc(backups.id))
			.limit(limit);
		const after = await this.db
			.select()
			.from(backups)
			.where(and(completed, sql`${backupHistoryDate}>${seconds}`))
			.orderBy(backupHistoryDate, backups.id)
			.limit(limit);
		return [...before, ...after];
	}

	/**
	 * Whether any backup started at or after `since` is still in progress. Rows left
	 * in progress before `since` (an interrupted process) do not count.
	 */
	async hasActiveBackup(since: Date): Promise<boolean> {
		const seconds = Math.floor(since.getTime() / 1000);
		const rows = await this.db
			.select({ id: backups.id })
			.from(backups)
			.where(
				and(
					sql`coalesce(${backups.inProgress},0)=1`,
					sql`coalesce(${backups.started}, ${backups.createdAt})>=${seconds}`
				)
			)
			.limit(1);
		return rows.length > 0;
	}

	/**
	 * Storages of the backups in progress that started at or after `since`, with the
	 * same staleness rule as hasActiveBackup (docs/BACKUP_PRIORITY.md).
	 */
	async activeStorageIds(since: Date): Promise<string[]> {
		const seconds = Math.floor(since.getTime() / 1000);
		const rows = await this.db
			.selectDistinct({ storageId: backups.storageId })
			.from(backups)
			.where(
				and(
					sql`coalesce(${backups.inProgress},0)=1`,
					sql`coalesce(${backups.started}, ${backups.createdAt})>=${seconds}`
				)
			)
			.limit(256);
		return rows.flatMap(row => (row.storageId ? [row.storageId] : []));
	}

	/**
	 * Backups in progress, oldest first, for the Activity panel
	 * (docs/ACTIVITY_RUNNING_BACKUPS.md). A narrow projection: no source configuration,
	 * storage path or error text. Like the plan page, every row still in progress counts,
	 * however old, because an Agent upload can run for days.
	 */
	async listInProgress(limit = 50) {
		return this.db
			.select({
				id: backups.id,
				planId: backups.planId,
				status: backups.status,
				sourceType: backups.sourceType,
				sourceId: backups.sourceId,
				started: backups.started,
				createdAt: backups.createdAt,
				progressStats: backups.progressStats,
			})
			.from(backups)
			.where(sql`coalesce(${backups.inProgress},0)=1`)
			.orderBy(sql`coalesce(${backups.started}, ${backups.createdAt})`, backups.id)
			.limit(limit);
	}

	/** The latest completed backup of each plan, for at most `maxPlans` plans. */
	async latestCompletedBackupIds(maxPlans = 200): Promise<string[]> {
		const plans = await this.db
			.selectDistinct({ planId: backups.planId })
			.from(backups)
			.where(
				and(
					eq(backups.method, 'backup'),
					eq(backups.status, 'completed'),
					sql`${backups.planId} IS NOT NULL`
				)
			)
			.limit(maxPlans);
		const latest: string[] = [];
		for (const { planId } of plans) {
			const [backup] = await this.completedNear(planId!, new Date(), 1);
			if (backup) latest.push(backup.id);
		}
		return latest;
	}

	async getHistoryPage(planId: string, query: BackupHistoryQuery) {
		const where = and(
			eq(backups.planId, planId),
			sql`coalesce(${backups.inProgress}, 0) = 0`,
			query.from === undefined ? undefined : gte(backupHistoryDate, query.from),
			query.until === undefined ? undefined : lt(backupHistoryDate, query.until)
		);
		// Synchronous SQLite transaction: count and page share one read snapshot.
		return this.db.transaction(tx => {
			const total = tx
				.select({ count: sql<number>`count(*)` })
				.from(backups)
				.where(where)
				.get()!.count;
			const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
			const page = Math.min(query.page, totalPages);
			const offset = (page - 1) * query.pageSize;
			const items = tx.query.backups
				.findMany({
					where,
					columns: backupHistoryColumns,
					orderBy: [desc(backupHistoryDate), desc(backups.id)],
					limit: query.pageSize,
					offset,
				})
				.sync();
			return {
				items,
				total,
				page,
				pageSize: query.pageSize,
				totalPages,
				hasPrevious: page > 1,
				hasNext: page < totalPages,
				timeZone: query.timeZone,
			};
		});
	}

	async create(backupData: NewBackup): Promise<Backup | null> {
		if (this.db.$client && this.db.transaction)
			return this.db.transaction(
				tx => {
					assertExportBackupScope(this.db.$client, backupData);
					return (
						tx
							.insert(backups)
							.values({ ...backupData, createdAt: sql`(unixepoch())`, started: sql`(unixepoch())` })
							.returning()
							.all()[0] || null
					);
				},
				{ behavior: 'immediate' }
			);
		const result = await this.db
			.insert(backups)
			.values({ ...backupData, createdAt: sql`(unixepoch())`, started: sql`(unixepoch())` })
			.returning();
		return result[0] || null;
	}

	async update(id: string, updates: Partial<NewBackup>): Promise<Backup | null> {
		const updatedPayload = { ...updates, updatedAt: sql`(unixepoch())` };
		if (this.db.$client && this.db.transaction)
			return this.db.transaction(
				tx => {
					if (hasExportNamespaceReservation(this.db.$client)) {
						const old = tx.select().from(backups).where(eq(backups.id, id)).get();
						if (old) assertExportBackupScope(this.db.$client, { ...old, ...updates });
					}
					return (
						tx.update(backups).set(updatedPayload).where(eq(backups.id, id)).returning().all()[0] ||
						null
					);
				},
				{ behavior: 'immediate' }
			);
		const result = await this.db
			.update(backups)
			.set(updatedPayload)
			.where(eq(backups.id, id))
			.returning();

		return result[0] || null;
	}

	async updateRemoteProgress(
		id: string,
		planId: string,
		commandId: string,
		attempt: number,
		sequence: number,
		event: RemoteProgressEvent
	): Promise<Backup | null> {
		return this.db.transaction(tx => {
			const current = tx.select().from(backups).where(eq(backups.id, id)).get();
			if (!current || current.planId !== planId || current.sourceId === 'main') return null;
			const update = mergeRemoteProgress(current, commandId, attempt, sequence, event);
			if (!update) return null;
			return (
				tx
					.update(backups)
					.set({ ...update, updatedAt: sql`(unixepoch())` })
					.where(eq(backups.id, id))
					.returning()
					.get() || null
			);
		});
	}

	async updateMirrorStatus(
		backupId: string,
		replicationId: string,
		update: Partial<BackupMirror>
	): Promise<Backup | null> {
		// Chain concurrent calls for the same backup so each read-modify-write
		// sees the result of the previous one (prevents lost updates).
		const prev = this.mirrorUpdateChain.get(backupId) ?? Promise.resolve(null);
		const current = prev.then(async () => {
			const backup = await this.getById(backupId);
			if (!backup) return null;
			const currentMirrors = (backup.mirrors || []) as BackupMirror[];
			const exists = currentMirrors.some(m => m.replicationId === replicationId);

			let mirrors: BackupMirror[];
			if (exists) {
				// Update existing mirror entry
				mirrors = currentMirrors.map(m =>
					m.replicationId === replicationId ? { ...m, ...update } : m
				);
			} else {
				// Upsert: create a new mirror entry with the provided fields
				mirrors = [
					...currentMirrors,
					{
						replicationId,
						storageId: '',
						storageName: '',
						storagePath: '',
						storageType: '',
						status: 'pending',
						...update,
					} as BackupMirror,
				];
			}

			return this.update(backupId, { mirrors } as any);
		});
		this.mirrorUpdateChain.set(backupId, current);

		try {
			return await current;
		} finally {
			// Clean up when this is still the tail of the chain
			if (this.mirrorUpdateChain.get(backupId) === current) {
				this.mirrorUpdateChain.delete(backupId);
			}
		}
	}

	async delete(id: string): Promise<boolean> {
		const result = await this.db.delete(backups).where(eq(backups.id, id));
		return result.changes > 0;
	}

	async deleteByPlanId(id: string): Promise<boolean> {
		const result = await this.db.delete(backups).where(eq(backups.planId, id));
		return result.changes > 0;
	}
}

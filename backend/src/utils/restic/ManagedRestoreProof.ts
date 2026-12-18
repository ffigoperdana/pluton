import Database from 'better-sqlite3';
import type {
	ArchiveActivityObserver,
	ManagedRepositorySession,
} from './ManagedSftpRepositorySession';
import type { ManagedSnapshotIndex } from './ManagedSnapshotIndex';
import { ManagedExportProof } from './ManagedExportProof';
import { ManagedExportError, MANAGED_EXPORT_LIMITS } from './ManagedExportPolicy';
import { prepareManagedExport } from './ManagedTarExport';

/** What restored-file validation consults: per-file SHA-256 and link targets. */
export type ManagedRestoreProof = Pick<ManagedExportProof, 'get'> & {
	/** Releases a private proof; a no-op for the durable Full proof. */
	close(): void;
};

/**
 * Proof for validating a native Restic restore (staged restore, Recovery Test,
 * replica stage). Restic restore writes extended attributes itself; validation
 * compares only the authenticated TAR's file hashes and link targets.
 *
 * The durable Full proof is reused or prepared first, so ordinary snapshots behave
 * as before and a later Full Download can still reuse it. Only when that proof
 * refuses extended attributes no archive can carry exactly is a private temporary
 * proof prepared that leaves them out. Everything else is still verified exactly:
 * TAR structure, entry completeness, link graph and per-file hashes. The private
 * proof is a SQLite temporary database, deleted on close or crash and capped like
 * durable proof sidecars, and it is never offered to Full Download.
 */
export async function prepareManagedRestoreProof(
	index: Pick<ManagedSnapshotIndex, 'get' | 'assertExportEntries'>,
	session: ManagedRepositorySession,
	durable: ManagedExportProof,
	signal: AbortSignal,
	onActivity?: ArchiveActivityObserver
): Promise<ManagedRestoreProof> {
	try {
		await prepareManagedExport(index, session, durable, signal, onActivity);
		return { get: value => durable.get(value), close: () => undefined };
	} catch (error) {
		if (
			!(error instanceof ManagedExportError) ||
			error.reason !== 'extended-attribute-unsupported' ||
			signal.aborted
		)
			throw error;
	}
	const db = new Database('');
	try {
		db.pragma('cache_size=-2048');
		db.pragma('temp_store=FILE');
		db.pragma('journal_mode=MEMORY');
		db.pragma('synchronous=OFF');
		db.pragma('max_page_count=' + MANAGED_EXPORT_LIMITS.maxProofBytes / 4096);
		const proof = new ManagedExportProof(db, durable.binding, 'full', durable.counts);
		await prepareManagedExport(index, session, proof, signal, onActivity, 'omit');
		return { get: value => proof.get(value), close: () => db.close() };
	} catch (error) {
		db.close();
		throw error;
	}
}

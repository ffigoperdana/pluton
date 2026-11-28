import type { SnapShotFile } from '../../types/restic';
import type { ManagedSnapshotIndex } from '../restic/ManagedSnapshotIndex';

/**
 * Splits the `xl.meta` restore of one MinIO bucket into batches of bounded size,
 * so listing a bucket never needs disk space for all of its metadata at once
 * (docs/MINIO_OBJECT_BROWSE.md, "Bucket catalog"). MinIO keeps the data of small
 * objects inside `xl.meta`, so a bucket of a few hundred thousand objects can
 * hold many GiB of metadata.
 *
 * A batch is a few Restic includes; each include ("unit") selects a known set of
 * files, planned from the snapshot index alone:
 *
 * - `tree`:   `<dir>/**\/xl.meta`, every `xl.meta` below a folder;
 * - `prefix`: `<dir>/<prefix>*\/**\/xl.meta`, every `xl.meta` below the children
 *   of a folder whose names start with `<prefix>`. A folder with very many
 *   children, for example 300,000 objects without a key prefix, is split by the
 *   leading characters of their names, so a batch holds few includes (Restic
 *   matches every visited node against every include);
 * - `file`:   one exact `<dir>/xl.meta`, the object stored at the folder itself.
 *
 * Units never overlap and together select every `xl.meta` of the bucket. A name
 * holding a glob character (`* ? [ ] \`) or a character that a snapshot path
 * refuses cannot be written into an include, so a folder or prefix group that
 * would need one stays one unit, larger than the batch size.
 */
export const METADATA_FILE = 'xl.meta';

export type MetadataUnit =
	| { kind: 'tree'; directory: string; bytes: number; files: number }
	| { kind: 'prefix'; directory: string; prefix: string; bytes: number; files: number }
	| { kind: 'file'; path: string; bytes: number; files: number };

export type MetadataBatch = {
	units: MetadataUnit[];
	includes: string[];
	bytes: number;
	files: number;
};

export type MetadataBatchLimits = { batchBytes: number; maxIncludes: number };

type Index = Pick<ManagedSnapshotIndex, 'filesNamedBelow' | 'get'>;
type Total = { bytes: number; files: number };

const PAGE = 2048;

/** The Restic include of a unit; accepted by ManagedSnapshotFiles.restoreFiles. */
export function unitInclude(unit: MetadataUnit) {
	if (unit.kind === 'file') return unit.path;
	if (unit.kind === 'tree') return `${unit.directory}/**/${METADATA_FILE}`;
	return `${unit.directory}/${unit.prefix}*/**/${METADATA_FILE}`;
}

/**
 * The `xl.meta` files a unit selects, in pages of snapshot path order. Pages keep
 * no statement open, so the caller may await between them.
 */
export function* unitFiles(index: Index, unit: MetadataUnit, pageSize = 512) {
	if (unit.kind === 'file') {
		const file = index.get(unit.path);
		if (file?.type === 'file') yield [file];
		return;
	}
	const { directory } = unit;
	// Paths that start with `<dir>/<prefix>` are contiguous in path order.
	const start = unit.kind === 'prefix' ? `${directory}/${unit.prefix}` : undefined;
	for (let after = start; ; ) {
		const page = index.filesNamedBelow(directory, METADATA_FILE, after, pageSize);
		let done = page.length < pageSize;
		const selected: SnapShotFile[] = [];
		for (const file of page) {
			if (start && !file.path.startsWith(start)) {
				done = true;
				break;
			}
			// `<dir>/<prefix>*/**/xl.meta` needs a child folder: `<dir>/xl.meta` is not selected.
			if (start && !file.path.slice(directory.length + 1).includes('/')) continue;
			selected.push(file);
		}
		if (selected.length) yield selected;
		if (done) return;
		after = page[page.length - 1].path;
	}
}

/** A character that may appear literally in a Restic include and a snapshot path. */
function literal(character: string) {
	const code = character.codePointAt(0)!;
	return !/[*?[\]\\/]/.test(character) && code > 0x1f && code !== 0x7f && code !== 0xfffd;
}

/**
 * Plans the batches of one bucket. `checkpoint` runs after every page of the
 * index; it yields to the event loop and throws when the listing is cancelled.
 */
export async function planMetadataBatches(
	index: Index,
	bucketPath: string,
	total: Total,
	limits: MetadataBatchLimits,
	checkpoint: () => Promise<void>
): Promise<MetadataBatch[]> {
	const units: MetadataUnit[] = [];
	const fits = (value: Total) => value.bytes <= limits.batchBytes;

	type Pending = MetadataUnit | { split: string; total: Total };

	/** Units for the children of `directory` whose names start with `prefix`, or null. */
	const group = (
		directory: string,
		names: string[],
		prefix: string,
		totals: Map<string, Total>
	): Pending[] | null => {
		const pending: Pending[] = [];
		const next = new Map<string, string[]>();
		for (const name of names) {
			if (name.length === prefix.length) {
				// The child named exactly `prefix`; its characters are all literal.
				const value = totals.get(name)!;
				const child = `${directory}/${name}`;
				pending.push(
					fits(value)
						? { kind: 'tree', directory: child, ...value }
						: { split: child, total: value }
				);
				continue;
			}
			const character = String.fromCodePoint(name.codePointAt(prefix.length)!);
			if (!literal(character)) return null;
			const key = prefix + character;
			const members = next.get(key);
			if (members) members.push(name);
			else next.set(key, [name]);
		}
		for (const key of [...next.keys()].sort()) {
			const members = next.get(key)!;
			const value = members.reduce(
				(sum, name) => {
					const item = totals.get(name)!;
					return { bytes: sum.bytes + item.bytes, files: sum.files + item.files };
				},
				{ bytes: 0, files: 0 }
			);
			const unit: MetadataUnit = { kind: 'prefix', directory, prefix: key, ...value };
			// A group that cannot be split further stays one unit, larger than a batch.
			if (fits(value)) pending.push(unit);
			else for (const item of group(directory, members, key, totals) ?? [unit]) pending.push(item);
		}
		return pending;
	};

	const split = async (directory: string, value: Total): Promise<void> => {
		const totals = new Map<string, Total>();
		let direct: number | undefined;
		for (let after: string | undefined; ; ) {
			const page = index.filesNamedBelow(directory, METADATA_FILE, after, PAGE);
			for (const file of page) {
				const rest = file.path.slice(directory.length + 1);
				const slash = rest.indexOf('/');
				if (slash < 0) {
					direct = file.size;
					continue;
				}
				const name = rest.slice(0, slash);
				const item = totals.get(name);
				if (item) {
					item.bytes += file.size;
					item.files++;
				} else totals.set(name, { bytes: file.size, files: 1 });
			}
			await checkpoint();
			if (page.length < PAGE) break;
			after = page[page.length - 1].path;
		}
		const pending = group(directory, [...totals.keys()].sort(), '', totals);
		if (!pending) {
			// A child name starts with a character an include cannot hold.
			units.push({ kind: 'tree', directory, ...value });
			return;
		}
		if (direct !== undefined)
			units.push({ kind: 'file', path: `${directory}/${METADATA_FILE}`, bytes: direct, files: 1 });
		for (const item of pending)
			if ('split' in item) await split(item.split, item.total);
			else units.push(item);
	};

	if (fits(total)) units.push({ kind: 'tree', directory: bucketPath, ...total });
	else await split(bucketPath, total);

	const batches: MetadataBatch[] = [];
	let current: MetadataBatch | undefined;
	for (const unit of units) {
		if (
			!current ||
			current.bytes + unit.bytes > limits.batchBytes ||
			current.units.length >= limits.maxIncludes
		) {
			current = { units: [], includes: [], bytes: 0, files: 0 };
			batches.push(current);
		}
		current.units.push(unit);
		current.includes.push(unitInclude(unit));
		current.bytes += unit.bytes;
		current.files += unit.files;
	}
	return batches;
}

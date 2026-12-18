export type RestoreEntry = { path: string; isDirectory: boolean; size: number; type?: string };
export type RestoreSelection = { includes: Set<string>; excludes: Set<string> };
const canonical = (path: string) => path.replace(/\\/g, '/').replace(/\/$/, '') || '/';
const contains = (parent: string, child: string) =>
   canonical(parent) === canonical(child) || canonical(child).startsWith(`${canonical(parent) === '/' ? '' : canonical(parent)}/`);

export function selectedRestorePaths(files: RestoreEntry[], selection: RestoreSelection): Set<string> {
   const includes = [...selection.includes],
      excludes = [...selection.excludes];
   const result = new Set(
      files
         .filter(
            (file) => (!includes.length || includes.some((path) => contains(path, file.path))) && !excludes.some((path) => contains(path, file.path)),
         )
         .map((file) => file.path),
   );
   // Necessary ancestor directories are entries, not additional regular files.
   for (const directory of files.filter((file) => file.isDirectory)) {
      if (files.some((file) => result.has(file.path) && contains(directory.path, file.path))) result.add(directory.path);
   }
   return result;
}

export function encodeRestoreSelection(files: RestoreEntry[], chosen: Set<string>): RestoreSelection {
   if (files.length && files.every((file) => chosen.has(file.path))) return { includes: new Set(), excludes: new Set() };
   if (!chosen.size) {
      return {
         includes: new Set(),
         excludes: new Set(
            files
               .filter((file) => !files.some((parent) => parent.isDirectory && parent.path !== file.path && contains(parent.path, file.path)))
               .map((file) => file.path),
         ),
      };
   }
   const complete = files.filter(
      (file) => chosen.has(file.path) && (!file.isDirectory || files.every((child) => !contains(file.path, child.path) || chosen.has(child.path))),
   );
   // Empty includes means ALL to Restic/the API. Ancestors alone are not a
   // selectable recursive subtree; never encode an empty leaf set as Select All.
   if (!complete.length) return encodeRestoreSelection(files, new Set());
   return {
      includes: new Set(
         complete
            .filter((file) => !complete.some((parent) => parent.isDirectory && parent.path !== file.path && contains(parent.path, file.path)))
            .map((file) => file.path),
      ),
      excludes: new Set(),
   };
}

export function restoreSelectionState(files: RestoreEntry[], selected: Set<string>, pathname: string): 'all' | 'partial' | 'none' {
   const subtree = files.filter((file) => contains(pathname, file.path));
   return subtree.length && subtree.every((file) => selected.has(file.path))
      ? 'all'
      : subtree.some((file) => selected.has(file.path))
        ? 'partial'
        : 'none';
}

export function toggleRestoreSelection(files: RestoreEntry[], selection: RestoreSelection, pathname: string): RestoreSelection {
   const selected = selectedRestorePaths(files, selection);
   const remove = restoreSelectionState(files, selected, pathname) === 'all';
   for (const file of files)
      if (contains(pathname, file.path)) {
         if (remove) selected.delete(file.path);
         else selected.add(file.path);
      }
   // Keep only ancestors still necessary for selected descendants.
   for (const directory of files.filter((file) => file.isDirectory)) {
      if (files.some((child) => child.path !== directory.path && selected.has(child.path) && contains(directory.path, child.path)))
         selected.add(directory.path);
   }
   return encodeRestoreSelection(files, selected);
}

/** How one browsed path relates to the include list: chosen itself, restored
 * because an ancestor directory is included, or not included. */
export function includeState(includes: string[], pathname: string): 'included' | 'parent' | 'none' {
   if (includes.includes(pathname)) return 'included';
   return includes.some((include) => include !== pathname && contains(include, pathname)) ? 'parent' : 'none';
}

/** Counts the server validated for a staged restore preview. Staged restores
 * never load the snapshot inventory into the browser, so these are the only
 * counts the confirmation can truthfully show. */
export type StagedRestoreCounts = {
   full: boolean;
   files: number;
   directories: number;
   links: number;
   entries: number;
   totalEntries: number;
   /** Symbolic links left out because the user chose to skip them. */
   skippedLinks?: number;
   /** Where the selection's symbolic links are (bounded), restored or skipped. */
   linkPaths?: string[];
};

const count = (value: number) => value.toLocaleString('en-US');
// Same units as utils/helpers formatBytes, kept here so this module stays free of browser globals.
const size = (bytes: number) => {
   const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
   let value = bytes || 0;
   let unit = 0;
   while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
   }
   return `${value.toFixed(2)} ${units[unit]}`;
};

export function stagedRestoreSummary(counts: StagedRestoreCounts, bytes: number) {
   const parts = [`${count(counts.files)} files`, `${count(counts.directories)} directories`];
   if (counts.links) parts.push(`${count(counts.links)} symbolic links`);
   const skipped = counts.skippedLinks ? `; ${count(counts.skippedLinks)} symbolic links skipped` : '';
   return `${counts.full ? 'Entire snapshot' : 'Selection'}: ${parts.join(' + ')} (${count(counts.entries)} of ${count(counts.totalEntries)} snapshot entries, ${size(bytes)}${skipped})`;
}

export function restoreSelectionSummary(files: RestoreEntry[], selection: RestoreSelection) {
   const selected = selectedRestorePaths(files, selection);
   const regularFiles = files.filter((file) => !file.isDirectory && (!file.type || file.type === 'file')),
      directories = files.filter((file) => file.isDirectory);
   const otherEntries = files.filter((file) => !file.isDirectory && file.type && file.type !== 'file' && selected.has(file.path)).length;
   return {
      files: regularFiles.filter((file) => selected.has(file.path)).length,
      directories: directories.filter((file) => selected.has(file.path)).length,
      entries: files.filter((file) => selected.has(file.path)).length,
      totalFiles: regularFiles.length,
      totalDirectories: directories.length,
      totalEntries: files.length,
      ...(otherEntries ? { otherEntries } : {}),
      bytes: regularFiles.reduce((sum, file) => sum + (selected.has(file.path) ? file.size : 0), 0),
      totalBytes: regularFiles.reduce((sum, file) => sum + file.size, 0),
   };
}

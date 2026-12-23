/**
 * folderReader.ts
 * ───────────────
 * Recursive folder traversal using the FileSystem Access API
 * (webkitGetAsEntry / FileSystemEntry).  Works in every modern browser
 * and requires zero permissions — it only reads what the user explicitly
 * dragged in.
 *
 * Key design decisions:
 *  - Pure functions, no React, no side-effects beyond the returned data.
 *  - Concurrency is intentionally sequential to keep memory flat and
 *    allow easy progress reporting.
 *  - File skipping is explicit (SKIP_EXTENSIONS) so callers know exactly
 *    which files were ignored.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DroppedFile {
  file: File;
  /** Full path from the drop root, e.g. "Case_2024/logs/access.log" */
  relativePath: string;
  /** Top-level folder name if the user dropped a directory, else '' */
  folderName: string;
}

export interface FolderReadResult {
  accepted: DroppedFile[];
  skipped: string[];        // paths of files that were skipped
  errors: string[];         // paths of files that could not be read
}

// ─── Configuration ────────────────────────────────────────────────────────────

/**
 * Executables / compiled bytecode extensions we skip.
 * Images, Office documents (.docx, .xlsx, .pptx), PDFs, and ZIP archives are ACCEPTED
 * and read as binary ArrayBuffer/Blob so they are never skipped with 0 B size.
 */
const SKIP_EXTENSIONS = new Set([
  'exe','dll','so','dylib',
  'ttf','otf','woff','woff2',
  'class','jar','war',
]);

/** Maximum individual evidence file size (50 GB); backend enforces the same limit. */
const MAX_FILE_BYTES = 50 * 1024 * 1024 * 1024;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function ext(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot !== -1 ? name.slice(dot + 1).toLowerCase() : '';
}

function shouldSkip(name: string, size: number): boolean {
  if (SKIP_EXTENSIONS.has(ext(name))) return true;
  if (size > MAX_FILE_BYTES) return true;
  return false;
}

/**
 * Reads the actual binary bytes (ArrayBuffer & Blob) of a File before upload/parsing.
 */
export async function readFileAsBinaryBlob(file: File): Promise<{ buffer: ArrayBuffer; blob: Blob }> {
  const buffer = await file.arrayBuffer();
  const blob = new Blob([buffer], { type: file.type || 'application/octet-stream' });
  return { buffer, blob };
}

// ─── FileSystemEntry traversal ────────────────────────────────────────────────

/**
 * Recursively collect all FileSystemFileEntry objects from a
 * FileSystemDirectoryEntry, yielding them one by one (no recursion
 * depth limit because we use an explicit queue).
 */
function collectEntries(
  dirEntry: FileSystemDirectoryEntry,
): Promise<FileSystemFileEntry[]> {
  return new Promise((resolve) => {
    const collected: FileSystemFileEntry[] = [];
    const queue: FileSystemDirectoryEntry[] = [dirEntry];

    function drainNext() {
      const dir = queue.shift();
      if (!dir) { resolve(collected); return; }

      const reader = dir.createReader();

      // createReader returns results in batches; we must call readEntries
      // repeatedly until it returns an empty array.
      function readBatch() {
        reader.readEntries(
          (entries) => {
            if (entries.length === 0) {
              drainNext();
              return;
            }
            for (const entry of entries) {
              if (entry.isFile) {
                collected.push(entry as FileSystemFileEntry);
              } else if (entry.isDirectory) {
                queue.push(entry as FileSystemDirectoryEntry);
              }
            }
            readBatch(); // read the next batch from the same reader
          },
          () => drainNext(), // skip unreadable sub-dirs
        );
      }

      readBatch();
    }

    drainNext();
  });
}

/** Resolve a FileSystemFileEntry to a File object */
function entryToFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Process a DataTransfer from a drag-and-drop event.
 *
 * - Flat files dropped: returned as-is.
 * - Directories dropped: recursively traversed.
 * - Mixed drops work correctly.
 *
 * @param dataTransfer  The event.dataTransfer object from a React DragEvent.
 * @param onProgress    Optional callback fired for each file resolved.
 */
export async function readDroppedItems(
  dataTransfer: DataTransfer,
  onProgress?: (resolved: number, total: number, currentName: string) => void,
): Promise<FolderReadResult> {
  const result: FolderReadResult = { accepted: [], skipped: [], errors: [] };

  const items = Array.from(dataTransfer.items);
  if (items.length === 0) return result;

  // ── Collect all FileSystemFileEntry objects ──────────────────────────────
  const fileEntries: Array<{ entry: FileSystemFileEntry; folderName: string }> = [];

  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (!entry) {
      // Fallback: older browsers or items without entry API
      const f = item.getAsFile();
      if (f) {
        fileEntries.push({
          entry: { name: f.name, fullPath: `/${f.name}`, isFile: true, isDirectory: false,
                   file: (ok: (f: File) => void) => ok(f) } as unknown as FileSystemFileEntry,
          folderName: '',
        });
      }
      continue;
    }

    if (entry.isFile) {
      fileEntries.push({ entry: entry as FileSystemFileEntry, folderName: '' });
    } else if (entry.isDirectory) {
      const dirEntry  = entry as FileSystemDirectoryEntry;
      const folderName = dirEntry.name;
      const children  = await collectEntries(dirEntry);
      for (const child of children) {
        fileEntries.push({ entry: child, folderName });
      }
    }
  }

  // ── Resolve each entry to a File and classify ────────────────────────────
  const total = fileEntries.length;
  for (let i = 0; i < fileEntries.length; i++) {
    const { entry, folderName } = fileEntries[i];
    onProgress?.(i, total, entry.name);

    let file: File;
    try {
      file = await entryToFile(entry);
    } catch {
      result.errors.push(entry.fullPath);
      continue;
    }

    // Build relative path: strip leading '/' from fullPath
    const relativePath = entry.fullPath.replace(/^\//, '');

    if (shouldSkip(file.name, file.size)) {
      result.skipped.push(relativePath);
      continue;
    }

    result.accepted.push({ file, relativePath, folderName });
  }

  onProgress?.(total, total, '');
  return result;
}

/**
 * Process files from an <input webkitdirectory> change event.
 * The browser already does the recursion; we just normalise the shape.
 */
export function readInputFiles(fileList: FileList): FolderReadResult {
  const result: FolderReadResult = { accepted: [], skipped: [], errors: [] };

  Array.from(fileList).forEach((file) => {
    const relativePath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const folderName = relativePath.includes('/')
      ? relativePath.split('/')[0]
      : '';

    if (shouldSkip(file.name, file.size)) {
      result.skipped.push(relativePath);
      return;
    }

    result.accepted.push({ file, relativePath, folderName });
  });

  return result;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/** Group an array of DroppedFiles by their folderName ('' = loose files) */
export function groupByFolder(
  files: DroppedFile[],
): Map<string, DroppedFile[]> {
  const map = new Map<string, DroppedFile[]>();
  for (const f of files) {
    const key = f.folderName || '';
    const bucket = map.get(key);
    if (bucket) bucket.push(f);
    else map.set(key, [f]);
  }
  return map;
}

/** Human-readable file size */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

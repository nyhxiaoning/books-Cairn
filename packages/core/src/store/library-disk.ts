/**
 * The library on disk: the one module that knows how a book is laid out under
 * the data directory, and the only one that writes it. The app and `add-book`
 * both go through it, so a book made by either is the same book to the player.
 * The file layout itself is `store/library.ts`, which the webview can import.
 */
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import type { Chapter, ChapterNote, ImportedBook, NodeDeck, ParsedBook, Path } from '../types';
import {
  audioFile, bookDir, bookFile, type DeckIndex, deckFile, deckIndexFile, isBookId,
  LIBRARY_INDEX, type LibraryEntry, type LibrarySyncFile, normalizeEntry,
} from './library';
import { syncContentType } from '../sync/manifest';

export interface Library {
  readonly root: string;
  /** Generation-side scratch for one book: map results, build cache, audio, traces. Never travels. */
  cacheDir(bookId: string): string;

  list(): Promise<readonly LibraryEntry[]>;
  listImported(): Promise<readonly ImportedBook[]>;
  installImported(book: ParsedBook, entry: ImportedBook): Promise<
    | { readonly status: 'imported'; readonly book: ImportedBook }
    | { readonly status: 'already_exists'; readonly book: ImportedBook }
  >;
  removeImported(bookId: string): Promise<boolean>;
  renameImported(bookId: string, title: string): Promise<ImportedBook | undefined>;
  readImported(bookId: string): Promise<ImportedBook | undefined>;
  loadImportedChapters(bookId: string): Promise<readonly Chapter[]>;
  /** Put the path on disk and make the book openable, before a single deck exists. */
  installPath(
    path: Path, notes: readonly ChapterNote[], chapters: readonly Chapter[], entry: LibraryEntry,
  ): Promise<LibraryEntry>;
  /** One station becomes playable: its deck and optional audio, together. */
  installDeck(bookId: string, deck: NodeDeck, audioDir: string): Promise<void>;
  writeDeckIndex(bookId: string, index: DeckIndex): Promise<void>;
  readDeckIndex(bookId: string): Promise<DeckIndex | undefined>;
  /** Replace the path once its real audio length is known. */
  rewritePath(path: Path): Promise<void>;
  patchEntry(bookId: string, patch: Partial<LibraryEntry>): Promise<LibraryEntry | undefined>;
  /** Delist the book, then remove its files and its cache. Irreversible. */
  remove(bookId: string): Promise<boolean>;

  loadPath(bookId: string): Promise<Path>;
  loadNotes(bookId: string): Promise<ChapterNote[]>;
  /** Chapter text stays out of what the player loads; anchored questions read it here. */
  loadChapter(bookId: string, idx: number): Promise<Chapter | undefined>;
  /** Read only resources that are safe and useful to reproduce the player view. */
  readSyncFiles(bookId: string): Promise<readonly LibrarySyncFile[]>;
  /** Replace syncable resources from a staged directory, preserving local-only data. */
  installSyncFiles(
    bookId: string,
    entry: LibraryEntry,
    files: readonly LibrarySyncFile[],
    tempRoot: string,
  ): Promise<LibraryEntry>;
}

const APP_DIR = 'Cairn';
const IMPORT_INDEX = 'imported-books.json';

function isImportedBook(value: unknown): value is ImportedBook {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const book = value as Record<string, unknown>;
  return typeof book.id === 'string'
    && isBookId(book.id)
    && typeof book.title === 'string'
    && typeof book.importedAt === 'string'
    && typeof book.chapterCount === 'number'
    && Number.isSafeInteger(book.chapterCount)
    && book.chapterCount >= 0
    && (book.author === undefined || typeof book.author === 'string');
}

/**
 * `~/Library/Application Support/Cairn` on macOS, `%APPDATA%\Cairn` on Windows,
 * XDG elsewhere. Never cwd-derived: the app starts inside its own bundle, which
 * the next build wipes.
 */
export function defaultLibraryDir(
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env,
  home: string = homedir(),
): string {
  const override = env.CAIRN_DATA_DIR;
  if (override) return override;

  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', APP_DIR);
  }
  if (platform === 'win32') {
    return join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), APP_DIR);
  }
  const xdg = env.XDG_DATA_HOME;
  return xdg ? join(xdg, APP_DIR) : join(home, '.local', 'share', 'cairn');
}

/**
 * One per root per process: the write chain and the read cache are per
 * instance, and a second instance would race the first and serve stale reads.
 */
export function openLibrary(root: string): Library {
  const at = (relative: string): string => join(root, relative);
  const dirOf = (bookId: string): string => at(bookDir(bookId));

  // Decks land from several lanes at once; a read-modify-write of the index
  // from two of them at the same time loses one of the updates.
  let queue: Promise<unknown> = Promise.resolve();
  const serialize = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const cache = new Map<string, unknown>();
  const forget = (bookId: string): void => {
    for (const key of [...cache.keys()]) {
      if (key.startsWith(`books/${bookId}/`)) cache.delete(key);
    }
  };
  const json = async <T>(relative: string): Promise<T> => {
    const hit = cache.get(relative);
    if (hit !== undefined) return hit as T;
    const value = JSON.parse(await readFile(at(relative), 'utf8')) as T;
    cache.set(relative, value);
    return value;
  };

  const list = async (): Promise<readonly LibraryEntry[]> => {
    try {
      const raw = JSON.parse(await readFile(at(LIBRARY_INDEX), 'utf8')) as LibraryEntry[];
      return raw.map(normalizeEntry);
    } catch {
      return [];
    }
  };
  // Whole-file replace: a torn index reads as empty, and the next write would then drop every book
  const writeIndex = (entries: readonly LibraryEntry[]): Promise<void> =>
    writeAtomic(at(LIBRARY_INDEX), JSON.stringify(entries));

  const writeDeckIndex = async (bookId: string, index: DeckIndex): Promise<void> => {
    await mkdir(join(dirOf(bookId), 'decks'), { recursive: true });
    await writeFile(at(deckIndexFile(bookId)), JSON.stringify(index));
  };

  const upsert = (entry: LibraryEntry): Promise<LibraryEntry> => serialize(async () => {
    const index = await list();
    await writeIndex([entry, ...index.filter((b) => b.id !== entry.id)]);
    return entry;
  });

  const readChapters = (bookId: string): Promise<Chapter[]> =>
    json<Chapter[]>(bookFile(bookId, 'chapters.json'));

  const listImported = async (): Promise<ImportedBook[]> => {
    let contents: string;
    try {
      contents = await readFile(at(IMPORT_INDEX), 'utf8');
    } catch (cause) {
      if (cause instanceof Error && 'code' in cause && cause.code === 'ENOENT') return [];
      throw new Error('read_imported_book_index_failed', { cause });
    }
    let value: unknown;
    try {
      value = JSON.parse(contents);
    } catch (cause) {
      throw new Error('invalid_imported_book_index', { cause });
    }
    if (!Array.isArray(value) || !value.every(isImportedBook)) {
      throw new Error('invalid_imported_book_index');
    }
    return value;
  };

  const rejectImportSymlinks = async (bookId: string): Promise<void> => {
    for (const path of [at('books'), dirOf(bookId), at(join(bookDir(bookId), 'import'))]) {
      try {
        const info = await lstat(path);
        if (info.isSymbolicLink()) throw new Error('symlinked_import_path');
        if (!info.isDirectory()) throw new Error('invalid_import_path');
      } catch (cause) {
        if (cause instanceof Error && 'code' in cause && cause.code === 'ENOENT') continue;
        throw cause;
      }
    }
  };

  return {
    root,
    cacheDir: (bookId) => at(join('.cache', bookId)),
    list,
    listImported,

    installImported(book, entry) {
      if (!isBookId(entry.id) || entry.chapterCount !== book.chapters.length) {
        throw new Error('invalid_imported_book');
      }
      return serialize(async () => {
        const imports = await listImported();
        const existing = imports.find((item) => item.id === entry.id);
        if (existing) return { status: 'already_exists', book: existing };

        await rejectImportSymlinks(entry.id);
        const chapterFile = at(bookFile(entry.id, 'import/chapters.json'));
        let chapterFileExists = false;
        try {
          await stat(chapterFile);
          chapterFileExists = true;
        } catch (cause) {
          if (!(cause instanceof Error && 'code' in cause && cause.code === 'ENOENT')) throw cause;
        }
        if (chapterFileExists) throw new Error('orphaned_import_chapters');

        const importDir = at(bookFile(entry.id, 'import'));
        let importDirExisted = false;
        try {
          await lstat(importDir);
          importDirExisted = true;
        } catch (cause) {
          if (!(cause instanceof Error && 'code' in cause && cause.code === 'ENOENT')) throw cause;
        }
        await mkdir(importDir, { recursive: true });
        await writeAtomic(chapterFile, JSON.stringify(book.chapters));
        try {
          await writeAtomic(at(IMPORT_INDEX), JSON.stringify([
            entry, ...imports.filter((item) => item.id !== entry.id),
          ]));
        } catch (cause) {
          const rollbackErrors: unknown[] = [];
          try {
            await rm(chapterFile, { force: true });
          } catch (rollbackCause) {
            rollbackErrors.push(rollbackCause);
          }
          if (!importDirExisted) {
            try {
              await rmdir(importDir);
            } catch (rollbackCause) {
              rollbackErrors.push(rollbackCause);
            }
          }
          if (rollbackErrors.length > 0) {
            throw new AggregateError([cause, ...rollbackErrors], 'install_imported_rollback_failed');
          }
          throw cause;
        }
        forget(entry.id);
        return { status: 'imported', book: entry };
      });
    },

    removeImported(bookId) {
      if (!isBookId(bookId)) throw new Error('invalid_book_id');
      return serialize(async () => {
        const imports = await listImported();
        if (!imports.some((item) => item.id === bookId)) return false;
        const importDir = at(bookFile(bookId, 'import'));
        const stagedDir = `${importDir}.removing-${crypto.randomUUID()}`;
        let staged = false;
        try {
          try {
            await rename(importDir, stagedDir);
            staged = true;
          } catch (cause) {
            if (!(cause instanceof Error && 'code' in cause && cause.code === 'ENOENT')) throw cause;
          }

          await writeAtomic(
            at(IMPORT_INDEX),
            JSON.stringify(imports.filter((item) => item.id !== bookId)),
          );
        } catch (cause) {
          const rollbackErrors: unknown[] = [];
          try {
            await writeAtomic(at(IMPORT_INDEX), JSON.stringify(imports));
          } catch (rollbackCause) {
            rollbackErrors.push(rollbackCause);
          }
          if (staged) {
            try {
              await rename(stagedDir, importDir);
            } catch (rollbackCause) {
              rollbackErrors.push(rollbackCause);
            }
          }
          if (rollbackErrors.length > 0) {
            throw new AggregateError([cause, ...rollbackErrors], 'remove_imported_rollback_failed');
          }
          throw cause;
        }
        forget(bookId);
        if (staged) await rm(stagedDir, { recursive: true });
        return true;
      });
    },

    renameImported(bookId, title) {
      if (!isBookId(bookId)) throw new Error('invalid_book_id');
      return serialize(async () => {
        const imports = await listImported();
        const current = imports.find((item) => item.id === bookId);
        if (!current) return undefined;
        const updated = { ...current, title };
        await writeAtomic(at(IMPORT_INDEX), JSON.stringify(
          imports.map((item) => item.id === bookId ? updated : item),
        ));
        return updated;
      });
    },

    async readImported(bookId) {
      if (!isBookId(bookId)) return undefined;
      return (await listImported()).find((item) => item.id === bookId);
    },

    async loadImportedChapters(bookId) {
      if (!isBookId(bookId)) return [];
      return json<Chapter[]>(bookFile(bookId, 'import/chapters.json')).catch(() => []);
    },

    async installPath(path, notes, chapters, entry) {
      // Decks and audio go, not the directory: a re-run at another budget need
      // not reuse the same node ids, and stale stations would linger.
      const dir = dirOf(path.bookId);
      await rm(join(dir, 'decks'), { recursive: true, force: true });
      await rm(join(dir, 'audio'), { recursive: true, force: true });
      await mkdir(join(dir, 'decks'), { recursive: true });
      await mkdir(join(dir, 'audio'), { recursive: true });

      await writeFile(join(dir, 'path.json'), JSON.stringify(path));
      await writeFile(join(dir, 'notes.json'), JSON.stringify(notes));
      await writeFile(join(dir, 'chapters.json'), JSON.stringify(chapters));
      await writeDeckIndex(path.bookId, {
        total: path.nodes.length, ready: [], failed: [], complete: path.nodes.length === 0,
      });

      forget(path.bookId);
      return upsert(entry);
    },

    async installDeck(bookId, deck, audioDir) {
      if (deck.audioPath !== undefined) {
        await mkdir(join(dirOf(bookId), 'audio'), { recursive: true });
        // Source is content-keyed (`deckKey`), destination is the station id the
        // player builds its URL from; rebuilding the source from the id shipped
        // one budget's audio under another budget's subtitles.
        await Bun.write(
          at(audioFile(bookId, deck.nodeId)),
          Bun.file(join(audioDir, basename(deck.audioPath))),
        );
      }

      // Relative to the book, never the build cache: see `NodeDeck.audioPath`
      await mkdir(join(dirOf(bookId), 'decks'), { recursive: true });
      await writeFile(
        at(deckFile(bookId, deck.nodeId)),
        JSON.stringify({
          ...deck,
          ...(deck.audioPath === undefined ? {} : { audioPath: `audio/${deck.nodeId}.mp3` }),
        }),
      );
    },

    writeDeckIndex,

    async readDeckIndex(bookId) {
      try {
        return JSON.parse(await readFile(at(deckIndexFile(bookId)), 'utf8')) as DeckIndex;
      } catch {
        return undefined;
      }
    },

    async rewritePath(path) {
      await writeFile(at(bookFile(path.bookId, 'path.json')), JSON.stringify(path));
      forget(path.bookId);
    },

    patchEntry: (bookId, patch) => serialize(async () => {
      const index = await list();
      const current = index.find((b) => b.id === bookId);
      if (!current) return undefined;
      const updated = { ...current, ...patch };
      await writeIndex(index.map((b) => (b.id === bookId ? updated : b)));
      return updated;
    }),

    // The id crosses the RPC bridge and is joined onto the root, so it must be a
    // shape `bookSlug` produces *and* already listed. Delisting goes first: a
    // failed removal then leaves an absent book, not a listed one that cannot open.
    remove: (bookId) => serialize(async () => {
      if (!isBookId(bookId)) return false;
      const index = await list();
      if (!index.some((b) => b.id === bookId)) return false;

      await writeIndex(index.filter((b) => b.id !== bookId));
      await rm(dirOf(bookId), { recursive: true, force: true });
      await rm(at(join('.cache', bookId)), { recursive: true, force: true });
      forget(bookId);
      return true;
    }),

    loadPath: (bookId) => json<Path>(bookFile(bookId, 'path.json')),
    loadNotes: (bookId) => json<ChapterNote[]>(bookFile(bookId, 'notes.json')),
    async loadChapter(bookId, idx) {
      const chapters = await readChapters(bookId).catch(() => []);
      return chapters.find((c) => c.idx === idx);
    },

    async readSyncFiles(bookId) {
      if (!isBookId(bookId)) return [];
      const dir = dirOf(bookId);
      const files: LibrarySyncFile[] = [];
      const visit = async (relativeDir: string): Promise<void> => {
        const absoluteDir = at(join(bookDir(bookId), relativeDir));
        const entries = await readdir(absoluteDir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            if (relative === 'decks' || relative === 'audio') await visit(relative);
            continue;
          }
          if (!entry.isFile() || syncContentType(relative) === undefined) continue;
          files.push({ path: relative, bytes: new Uint8Array(await readFile(join(dir, relative))) });
        }
      };
      await visit('');
      return files.sort((left, right) => left.path.localeCompare(right.path));
    },

    async installSyncFiles(bookId, entry, files, tempRoot) {
      if (!isBookId(bookId) || entry.id !== bookId) throw new Error('invalid_sync_book');
      const currentDir = dirOf(bookId);
      await mkdir(tempRoot, { recursive: true });
      const stagingRoot = await mkdtemp(join(tempRoot, 'cairn-sync-'));
      const stagingDir = join(stagingRoot, bookDir(bookId));
      const backupDir = `${currentDir}.${process.pid}.${Date.now()}.bak`;
      let movedCurrent = false;
      try {
        if (await pathExists(currentDir)) await cp(currentDir, stagingDir, { recursive: true });
        await mkdir(stagingDir, { recursive: true });
        for (const file of files) {
          const target = join(stagingDir, file.path);
          await mkdir(join(target, '..'), { recursive: true });
          await writeFile(target, file.bytes);
        }
        await mkdir(join(currentDir, '..'), { recursive: true });
        if (await pathExists(currentDir)) {
          await rename(currentDir, backupDir);
          movedCurrent = true;
        }
        await rename(stagingDir, currentDir);
        forget(bookId);
        const installed = await upsert(entry);
        await rm(backupDir, { recursive: true, force: true });
        return installed;
      } catch (error) {
        if (movedCurrent && await pathExists(backupDir)) {
          await rm(currentDir, { recursive: true, force: true });
          await rename(backupDir, currentDir);
          forget(bookId);
        } else if (!movedCurrent) {
          await rm(currentDir, { recursive: true, force: true });
        }
        throw error;
      } finally {
        await rm(stagingRoot, { recursive: true, force: true });
        await rm(backupDir, { recursive: true, force: true });
      }
    },
  };
}

async function pathExists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}

async function writeAtomic(file: string, contents: string): Promise<void> {
  await mkdir(join(file, '..'), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, contents);
  await rename(tmp, file);
}

import { openExternal, openFileDialog } from 'electrobun/main/utils';
import type { BookBuilder } from '@cairn/core/books/builder';
import type { Weread } from './weread/service';
import { ACCEPTED_EXTENSIONS } from '@cairn/core/parse/format';
import type { BudgetId } from '@cairn/core/pipeline/budget';
import type { CatalogFile, CatalogPatch, CatalogSuggestionResult } from '@cairn/core/catalog/types';
import { suggestCatalog } from '@cairn/core/catalog/classify';
import type { LlmProvider } from '@cairn/core/llm/types';
import { isBookId, type LibraryEntry } from '@cairn/core/store/library';
import { bookIdentity } from '@cairn/core/universe/identity';
import { parseUniverse, type BookUniverse, type UniverseRole } from '@cairn/core/universe/types';
import type { CatalogStore } from '@cairn/core/store/catalog-disk';
import type { Library } from '@cairn/core/store/library-disk';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { speakSample } from '@cairn/core/runtime';
import { readSettings, readSyncSettings, writeSettings } from './settings';
import type {
  ContentLocale, ModelStatus, ShellSettingsValues, UiLocale,
} from '../shared/settings';
import { webUrl } from './external-url';
import { libraryServer, previewFile } from './library-server';
import { DATA_DIR, library } from './store';
import { markBookFinished } from './reading';
import { loadSession, saveSession } from './companion/session';
import { saveWorking } from './companion/working';
import { runTurn } from './companion/run';
import type { CompanionEvent } from '../shared/companion-events';
import type { RequestParams, SyncSettingsValues, UniverseChange } from '../shared/schema';
import { modelStatus } from './provider';
import type { BookMeta, BookPreview, Progress } from '../shared/types';
import { inspect, readBook, sourceOf } from './inspect';
import { CairnError } from '@cairn/core/errors';
import { encodingErrors } from '../shared/errors';
import type { UniverseService } from './universe/service';
import type { ExportService } from './export/service';
import type { SyncService } from './sync/service';
import type { SyncStatus } from '../shared/schema';


const quietly = <T>(what: string, fallback: T) => (cause: unknown): T => {
  console.error(what, cause);
  return fallback;
};

const message = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

/** What the handlers need from the rest of the process, assembled once in `index.ts`. */
export interface HandlerDeps {
  readonly books: BookBuilder;
  readonly weread: Weread;
  readonly catalog: CatalogStore;
  readonly universe: UniverseService;
  readonly exporter: ExportService;
  readonly sync?: SyncService;
  readonly providerFor: (bookId: string) => Promise<LlmProvider>;
  readonly library: Pick<Library, 'list' | 'loadNotes' | 'patchEntry' | 'loadPath' | 'rewritePath'>;
  readonly devBuild: boolean;
  /** Rebuilds the native menu in the reader's language. */
  readonly menu: (locale: UiLocale) => void;
  /** Pushed to the window; fire-and-forget, so each has a pull-side twin. */
  readonly emit: {
    readonly progress: (p: Progress) => void;
    readonly companion: (event: CompanionEvent) => void;
    readonly syncStatus?: (status: SyncStatus) => void;
  };
}

export function createHandlers({
  books, weread, catalog, universe, exporter, sync, providerFor, library: bookLibrary, devBuild, menu, emit,
}: HandlerDeps) {
  /** One reader, one conversation: a second send while a turn runs is refused. */
  let activeChat: { readonly turnId: string; readonly controller: AbortController } | undefined;
  let activeImport: AbortController | undefined;

  /**
   * The last progress of the run in flight. Pushed messages are fire-and-forget:
   * a reloaded window, or a dropped message, would leave the modal frozen for a
   * run that takes minutes, so the window can also ask.
   */
  let latest: Progress | undefined;

  const rawHandlers = {
    /** Where the webview reads generated books from. Token included; do not log it. */
    async libraryBase(): Promise<string> {
      return libraryServer().base;
    },

    /** Where the run in flight has got to, or nothing when none is running. */
    async progressNow(): Promise<Progress | null> {
      return latest ?? null;
    },

    /** Native picker, then a parse-only preview so the budget choice is informed. */
    /** Several files are several notes; `readBook` refuses a mix of notes and books. */
    async pickBook(): Promise<BookPreview | null> {
      if (activeImport) throw new CairnError('generation_stopped');
      const controller = new AbortController();
      activeImport = controller;
      const picked = (await openFileDialog({
        allowedFileTypes: ACCEPTED_EXTENSIONS.map((e) => e.slice(1)).join(','),
        canChooseFiles: true,
        canChooseDirectory: false,
        allowsMultipleSelection: true,
      })).filter((p) => p.length > 0);
      try {
        return picked.length > 0 ? await inspect(picked, controller.signal) : null;
      } catch (cause) {
        if (controller.signal.aborted) throw new CairnError('cancelled');
        throw cause;
      } finally {
        if (activeImport === controller) activeImport = undefined;
      }
    },

    async generateBook(params: { filePaths: readonly string[]; budgetId: BudgetId }): Promise<LibraryEntry> {
      if (activeImport) throw new CairnError('generation_stopped');
      const controller = new AbortController();
      activeImport = controller;
      latest = { stage: 'map', done: 0, total: 1 };
      try {
        const settings = await readSettings();
        const book = await readBook(params.filePaths, controller.signal);
        const { entry } = await books.generate(book, sourceOf(params.filePaths), params.budgetId, (p) => {
          latest = p;
          emit.progress(p);
        }, { generateAudio: settings.generateAudio, signal: controller.signal });
        // A new mapped book may complete candidates in existing universes.
        await universe.relink().catch(quietly('universe relink failed', undefined));
        return entry;
      } catch (cause) {
        if (controller.signal.aborted) throw new CairnError('cancelled');
        throw cause;
      } finally {
        if (activeImport === controller) activeImport = undefined;
        latest = undefined;
      }
    },

    async cancelGenerateBook(): Promise<boolean> {
      if (!activeImport) return false;
      activeImport.abort();
      return true;
    },

    /**
     * The reader moved. Build what they are about to reach, not what comes next
     * in the path they have already walked past.
     */
    async focusStation(params: { bookId: string; nodeId: string }): Promise<null> {
      books.schedulerFor(params.bookId)?.focus(params.nodeId);
      return null;
    },

    /** Opening a half-built book restarts its builder where it stopped. */
    async resumeBook(params: { bookId: string }): Promise<boolean> {
      return books.resume(params.bookId).catch(() => false);
    },

    async retryBook(params: { bookId: string }): Promise<boolean> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return books.retry(params.bookId);
    },

    async catalogGet(): Promise<CatalogFile> {
      return catalog.read();
    },

    async catalogPatch(params: { bookId: string; patch: CatalogPatch }): Promise<CatalogFile> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return catalog.patch(params.bookId, params.patch);
    },

    async catalogSuggest(params: { bookId: string }): Promise<CatalogSuggestionResult> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      const entry = (await bookLibrary.list()).find((book) => book.id === params.bookId);
      if (!entry) throw new Error('book_not_found');
      const [notes, provider] = await Promise.all([
        bookLibrary.loadNotes(params.bookId), providerFor(params.bookId),
      ]);
      const suggestion = await suggestCatalog(
        entry.title, notes, provider, undefined, entry.language ?? 'en',
      );
      return {
        catalog: await catalog.patch(params.bookId, { ...suggestion, source: 'automatic' }),
        suggestion,
      };
    },

    async universeGet(params: { bookId: string }): Promise<BookUniverse | null> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return (await universe.get(params.bookId)) ?? null;
    },

    async universeBuild(params: { bookId: string }): Promise<BookUniverse> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return universe.build(params.bookId);
    },

    async universePatch(params: { bookId: string; change: UniverseChange }): Promise<BookUniverse> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      const change = parseUniverseChange(params.change);
      if (change === undefined) throw new Error('invalid_universe_change');
      const next = await universe.patch(params.bookId, (current) => applyUniverseChange(current, change));
      if (next === undefined) throw new Error('universe_not_found');
      return next;
    },

    /* ---- WeChat Reading: an extra, so a failure is logged and reads as nothing ---- */

    async wereadQuotes(params: { title: string; author?: string }): Promise<readonly string[]> {
      return weread.quotes(params.title, params.author).catch(quietly('wereadQuotes', []));
    },

    async bookMeta(params: { bookId: string }): Promise<BookMeta | null> {
      return weread.meta(params.bookId).catch(quietly('bookMeta', null));
    },

    async wereadStart(params: { bookId: string }): Promise<string | null> {
      return weread.startStation(params.bookId).catch(quietly('wereadStart', null));
    },

    async markBookFinished(params: { bookId: string; nodeId: string }): Promise<boolean> {
      return markBookFinished(params.bookId, params.nodeId);
    },

    /** The reader's own display name for the book: shelf, player and path.json follow it. */
    async renameBook(params: { bookId: string; title: string }): Promise<LibraryEntry> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      const title = params.title.trim().slice(0, 200);
      if (title.length === 0) throw new Error('invalid_title');
      const updated = await bookLibrary.patchEntry(params.bookId, { title });
      if (!updated) throw new CairnError('book_not_listed', { id: params.bookId });
      // The player's header reads path.json, not the index, so both follow.
      const path = await bookLibrary.loadPath(params.bookId);
      await bookLibrary.rewritePath({ ...path, title });
      return updated;
    },

    async chatHistory(params: { bookId: string }) {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      const path = await library.loadPath(params.bookId);
      return loadSession(DATA_DIR, params.bookId, path.generatedAt);
    },

    async chatSend(params: RequestParams<'chatSend'>): Promise<boolean> {
      if (activeChat) return false;
      const controller = new AbortController();
      activeChat = { turnId: params.turnId, controller };
      let terminal = false;
      void runTurn({ ...params, signal: controller.signal }, (event) => {
        if (event.type === 'final' || event.type === 'error') terminal = true;
        emit.companion(event);
      }, () => books.pauseAll())
        .catch((cause: unknown) => {
          if (!terminal) emit.companion({
            type: 'error', turnId: params.turnId, bookId: params.bookId,
            code: 'model_failed', message: cause instanceof Error ? cause.message : String(cause),
          });
          console.error('chatSend failed', cause);
        })
        .finally(() => { if (activeChat?.turnId === params.turnId) activeChat = undefined; });
      return true;
    },

    /** Refused mid-turn: the turn would save the old conversation back over the cleared one. */
    async chatClear(params: { bookId: string }): Promise<boolean> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      if (activeChat) return false;
      const { generatedAt } = await library.loadPath(params.bookId);
      await saveSession(DATA_DIR, params.bookId, { pathGeneratedAt: generatedAt, messages: [], evidence: [] });
      await saveWorking(DATA_DIR, params.bookId, generatedAt, { summary: '', retainedFrom: 0 });
      return true;
    },

    async chatCancel(params: { turnId: string }): Promise<boolean> {
      if (activeChat?.turnId !== params.turnId) return false;
      activeChat.controller.abort();
      return true;
    },

    /** Irreversible, and the reader has already confirmed it in the shelf. */
    async deleteBook(params: { bookId: string }): Promise<boolean> {
      try {
        if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
        const removed = await books.remove(params.bookId);
        if (!removed) throw new CairnError('book_not_listed', { id: params.bookId });
        await catalog.remove(params.bookId).catch(quietly('catalog cleanup failed', undefined));
        await universe.relink().catch(quietly('universe relink failed', undefined));
        return true;
      } catch (cause) {
        // The terminal gets the stack; the reader gets a code the player words.
        console.error('deleteBook failed', params.bookId, cause);
        if (cause instanceof CairnError) throw cause;
        throw new CairnError('delete_failed', { id: params.bookId }, message(cause));
      }
    },

    /* ---- settings ---- */

    async getSettings(): Promise<ShellSettingsValues> {
      return readSettings();
    },

    async setSettings(patch: Partial<ShellSettingsValues>): Promise<ShellSettingsValues> {
      return writeSettings(patch);
    },

    async getSyncSettings(): Promise<SyncSettingsValues> {
      return readSyncSettings();
    },

    async devBuild(): Promise<boolean> {
      return devBuild;
    },

    /** Where generated books live, as a path a human can read and open. */
    async dataDir(): Promise<string> {
      return DATA_DIR;
    },

    /**
     * Audition a voice, in that voice's own language.
     *
     * The sample is never translated across languages: an English voice reading a
     * Chinese sentence is exactly the noise the per-language split exists to
     * prevent, and hearing it would teach the reader nothing about the voice.
     *
     * Written under the library root so the player can fetch it over the same
     * loopback server as the book audio — the webview cannot play a file path.
     */
    async previewVoice(params: { locale: ContentLocale }): Promise<string> {
      const settings = await readSettings();
      const voice = settings.voices[params.locale];
      // Named after the voice: a fixed name per language made the player replay
      // the audio it already had, so every voice after the first sounded broken.
      const rel = previewFile(voice);
      await speakSample(SAMPLE[params.locale], voice, join(DATA_DIR, rel));
      return rel;
    },

    /** Show the library in the system file manager. Never opens a file, only reveals the folder. */
    async revealDataDir(): Promise<null> {
      const opener = { darwin: 'open', win32: 'explorer' }[process.platform as string] ?? 'xdg-open';
      Bun.spawn([opener, DATA_DIR], { stdout: 'ignore', stderr: 'ignore' });
      return null;
    },

    /** Merge the book's installed station audio into one MP3 under exports/. */
    async exportAudio(params: { bookId: string }): Promise<{ path: string; missing: readonly string[] }> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      const result = await exporter.exportAudio(params.bookId);
      const opener = { darwin: 'open', win32: 'explorer' }[process.platform as string] ?? 'xdg-open';
      Bun.spawn([opener, result.path], { stdout: 'ignore', stderr: 'ignore' });
      return result;
    },

    async updateStationScript(params: {
      bookId: string; nodeId: string; script: string;
    }) {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return books.updateStationScript(params.bookId, params.nodeId, params.script);
    },

    /** Write the webview-rendered slides document under exports/ and reveal it. */
    async exportSlides(params: { bookId: string; fileName: string; html: string }): Promise<{ path: string }> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      if (!params.fileName.endsWith('.html') || params.fileName.includes('/') || params.fileName.includes('\\')) {
        throw new Error('invalid_file_name');
      }
      const result = await exporter.writeExport(params.bookId, params.fileName, params.html);
      const opener = { darwin: 'open', win32: 'explorer' }[process.platform as string] ?? 'xdg-open';
      Bun.spawn([opener, result.path], { stdout: 'ignore', stderr: 'ignore' });
      return result;
    },

    /** Which model route is in force, for the settings panel to show. */
    async modelStatus(): Promise<ModelStatus> {
      return modelStatus();
    },

    async openExternal(params: { url: string }): Promise<boolean> {
      const url = webUrl(params.url);
      return url !== undefined && openExternal(url);
    },

    async setMenuLocale(params: { locale: UiLocale }): Promise<null> {
      menu(params.locale);
      return null;
    },

    /**
     * Throw away everything derived from the books, keeping the books themselves.
     * Irreversible, and the reader has already confirmed it in the panel.
     */
    async clearCache(): Promise<null> {
      await rm(join(DATA_DIR, '.cache'), { recursive: true, force: true });
      await rm(join(DATA_DIR, '.preview'), { recursive: true, force: true });
      return null;
    },

    async syncLogin(params: { username: string; password: string }) {
      if (!sync) throw new Error('sync_unavailable');
      return sync.login(params.username, params.password);
    },

    async syncConfigure(params: { workerUrl: string }) {
      if (!sync) throw new Error('sync_unavailable');
      return sync.configure(params.workerUrl);
    },

    async syncLogout(): Promise<null> {
      if (!sync) throw new Error('sync_unavailable');
      await sync.logout();
      return null;
    },

    async syncBook(params: { bookId: string; overwrite?: boolean }) {
      if (!sync) throw new Error('sync_unavailable');
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return sync.syncBook(params.bookId, params.overwrite === true);
    },

    async syncStatus() {
      if (!sync) return { state: 'disabled' as const, failedBookIds: [] as readonly string[] };
      return sync.status();
    },
  };

  /** Every failure leaves as an encoded payload, so the player can word it in the reader's language. */
  return encodingErrors(rawHandlers);
}

/** One sentence per language, each written in that language on purpose. */
const SAMPLE: Readonly<Record<ContentLocale, string>> = {
  en: 'A chapter that cannot make one thing clear is worth nothing.',
  zh: '一章讲不清一件事，就什么都不是。',
};

const UNIVERSE_ROLES: readonly UniverseRole[] = ['foundation', 'support', 'oppose', 'verify', 'apply', 'extend'];

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseUniverseChange(value: unknown): UniverseChange | undefined {
  if (!isRecord(value) || typeof value.type !== 'string') return undefined;
  if (value.type === 'setRole' && typeof value.id === 'string' &&
    UNIVERSE_ROLES.includes(value.role as UniverseRole)) {
    return { type: 'setRole', id: value.id, role: value.role as UniverseRole };
  }
  if (value.type === 'dismiss' && typeof value.id === 'string') return { type: 'dismiss', id: value.id };
  if (value.type === 'add' && typeof value.title === 'string' && Array.isArray(value.authors) &&
    value.authors.every((author) => typeof author === 'string') &&
    UNIVERSE_ROLES.includes(value.role as UniverseRole)) {
    return {
      type: 'add', title: value.title, authors: value.authors as readonly string[],
      role: value.role as UniverseRole,
    };
  }
  return undefined;
}

function applyUniverseChange(current: BookUniverse, change: UniverseChange): BookUniverse {
  if (change.type === 'setRole') {
    return requireUniverse({
      ...current,
      books: current.books.map((book) => book.id === change.id
        ? { ...book, role: change.role, roleEdited: true }
        : book),
    });
  }
  if (change.type === 'dismiss') {
    const target = current.books.find((book) => book.id === change.id);
    if (target === undefined) return current;
    return requireUniverse({
      ...current,
      books: current.books.filter((book) => book.id !== change.id),
      dismissed: target.origin === 'generated'
        ? [...new Set([...current.dismissed, bookIdentity(target)])]
        : current.dismissed,
    });
  }
  const title = change.title.trim();
  const authors = change.authors.map((author) => author.trim()).filter(Boolean);
  return requireUniverse({
    ...current,
    books: [...current.books, {
      id: `manual-${crypto.randomUUID()}`,
      title,
      authors,
      role: change.role,
      sharedTopics: [],
      rationale: title,
      sources: [],
      evidence: 'candidate',
      origin: 'manual',
      roleEdited: true,
    }],
  });
}

function requireUniverse(value: unknown): BookUniverse {
  const parsed = parseUniverse(value);
  if (parsed === undefined) throw new Error('invalid_universe_change');
  return parsed;
}

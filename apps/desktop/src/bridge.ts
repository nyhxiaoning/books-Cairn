import { CairnError } from '@cairn/core/errors';
import type { ChatSession } from '@cairn/core/companion/types';
import type { CompanionEvent } from './shared/companion-events';
import type { BudgetId } from '@cairn/core/pipeline/budget';
import {
  emptyCatalog, type CatalogFile, type CatalogPatch, type CatalogSuggestionResult,
} from '@cairn/core/catalog/types';
import { LIBRARY_INDEX, type LibraryEntry } from '@cairn/core/store/library';
import type { NodeDeck } from '@cairn/core/types';
import type { BookUniverse } from '@cairn/core/universe/types';
import { decodeError } from './shared/errors';
import type {
  ContentLocale, ModelStatus, ShellSettingsValues, UiLocale,
} from './shared/settings';
import type { CairnRPC, RequestParams, SyncSettingsValues, UniverseChange } from './shared/schema';
import type { BookMeta, BookPreview, DeckStatus, Progress } from './shared/types';
import type { AccountStatus, SyncStatus, SyncSummary } from './shared/schema';

/**
 * Renderer side of the bridge.
 *
 * The Electrobun SDK loads lazily and only when the shell is present: importing
 * it at module scope takes the whole page down when it is not, which is exactly
 * what `bun run dev` is.
 */
type RequestOptions = { maxRequestTime: number };

/**
 * The RPC layer times requests out after one second by default, which is shorter
 * than every call here that does real work: parsing a 14 MB EPUB, waiting on a
 * native dialog the reader is still looking at, or a `codex exec` round trip.
 *
 * No bound at all where the wait is the reader's own (the file dialog) or is
 * reported by progress messages anyway (generation). A generous but finite bound
 * on questions, so a wedged model surfaces as an error instead of a spinner.
 */
const NO_LIMIT: RequestOptions = { maxRequestTime: Infinity };
const ANSWER_LIMIT: RequestOptions = { maxRequestTime: 5 * 60_000 };
/** A poll that cannot answer within this is a poll worth dropping. */
const POLL_LIMIT: RequestOptions = { maxRequestTime: 10_000 };
const START_LIMIT: RequestOptions = { maxRequestTime: 4_000 };

/**
 * The shell injects `__electrobun` (with the underscores) before the page runs.
 * Guessing this name wrong silently disables every shell-only feature, so it is
 * read from the same global the SDK itself uses.
 */
export const inShell =
  typeof window !== 'undefined' && '__electrobun' in (window as unknown as Record<string, unknown>);

const progressListeners = new Set<(p: Progress) => void>();
const deckStatusListeners = new Set<(s: DeckStatus) => void>();
const companionListeners = new Set<(event: CompanionEvent) => void>();
const openSettingsListeners = new Set<() => void>();
const syncStatusListeners = new Set<(status: SyncStatus) => void>();

export function onProgress(fn: (p: Progress) => void): () => void {
  progressListeners.add(fn);
  return () => progressListeners.delete(fn);
}

/** Stations arriving after generation's modal has closed. */
export function onDeckStatus(fn: (s: DeckStatus) => void): () => void {
  deckStatusListeners.add(fn);
  return () => deckStatusListeners.delete(fn);
}

export function onCompanionEvent(fn: (event: CompanionEvent) => void): () => void {
  companionListeners.add(fn);
  return () => companionListeners.delete(fn);
}

/** The native menu's Settings item. */
export function onOpenSettings(fn: () => void): () => void {
  openSettingsListeners.add(fn);
  return () => openSettingsListeners.delete(fn);
}

export function onSyncStatus(fn: (status: SyncStatus) => void): () => void {
  syncStatusListeners.add(fn);
  return () => syncStatusListeners.delete(fn);
}

async function makeRpc() {
  const { Electroview } = await import('electrobun/view');
  // Same helper as the bun side, so both derive local/remote from one schema
  const rpc = Electroview.defineRPC<CairnRPC>({
    handlers: {
      requests: {},
      messages: {
        progress: (p: Progress) => {
          for (const fn of progressListeners) fn(p);
        },
        deckStatus: (s: DeckStatus) => {
          for (const fn of deckStatusListeners) fn(s);
        },
        companion: (event: CompanionEvent) => {
          for (const fn of companionListeners) fn(event);
        },
        openSettings: () => {
          for (const fn of openSettingsListeners) fn();
        },
        syncStatus: (status: SyncStatus) => {
          for (const fn of syncStatusListeners) fn(status);
        },
      },
    },
  });
  new Electroview({ rpc });
  return rpc;
}

/** Typed from the schema by the SDK itself, so a request cannot drift from its handler. */
type Rpc = Awaited<ReturnType<typeof makeRpc>>;

let rpcPromise: Promise<Rpc> | undefined;

function connect(): Promise<Rpc> {
  rpcPromise ??= makeRpc();
  return rpcPromise;
}

/**
 * Asked of a webview with no main process behind it — `bun run dev`.
 * A code rather than a sentence, because the player words it in the reader's
 * own language; see `packages/core/src/errors.ts`.
 */
const offline = (code: 'offline_pick' | 'offline_generate' | 'offline_chat' | 'offline_settings' | 'offline_delete'):
  CairnError => new CairnError(code);

/**
 * Re-throw whatever came back over the bridge as the failure it actually was.
 * The bridge only carries `error.message`, so the payload travels inside it.
 */
function rethrow(cause: unknown): never {
  const payload = decodeError(cause instanceof Error ? cause.message : String(cause));
  throw new CairnError(payload.code, payload.params, payload.detail);
}

let basePromise: Promise<string> | undefined;

/**
 * Where book files are read from.
 *
 * In the shell this is the loopback library server, whose port and token are
 * new on every launch, so it is asked for once and reused. Without the shell
 * there is no server and no library — only the sample Vite serves from public/.
 */
export async function libraryBase(): Promise<string> {
  if (!inShell) return '.';
  basePromise ??= connect().then((rpc) => rpc.request.libraryBase());
  return basePromise;
}

/** Reads the index over the same channel as the books themselves. */
export async function listBooks(): Promise<readonly LibraryEntry[]> {
  const res = await fetch(`${await libraryBase()}/${LIBRARY_INDEX}`).catch(() => undefined);
  return res?.ok ? ((await res.json()) as LibraryEntry[]) : [];
}

export async function getCatalog(): Promise<CatalogFile> {
  if (!inShell) return emptyCatalog();
  return (await connect()).request.catalogGet(undefined, POLL_LIMIT).catch(rethrow);
}

export async function patchCatalog(bookId: string, patch: CatalogPatch): Promise<CatalogFile> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.catalogPatch({ bookId, patch }, POLL_LIMIT).catch(rethrow);
}

export async function suggestCatalogFor(bookId: string): Promise<CatalogSuggestionResult> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.catalogSuggest({ bookId }, ANSWER_LIMIT).catch(rethrow);
}

export async function universeGet(bookId: string): Promise<BookUniverse | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.universeGet({ bookId }, POLL_LIMIT)
    .then((value) => value ?? undefined).catch(rethrow);
}

export async function universeBuild(bookId: string): Promise<BookUniverse> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.universeBuild({ bookId }, ANSWER_LIMIT).catch(rethrow);
}

export async function universePatch(bookId: string, change: UniverseChange): Promise<BookUniverse> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.universePatch({ bookId, change }, POLL_LIMIT)
    .catch(rethrow);
}

export async function renameBook(bookId: string, title: string): Promise<LibraryEntry> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.renameBook({ bookId, title }, POLL_LIMIT).catch(rethrow);
}

export async function exportAudio(bookId: string): Promise<{ path: string; missing: readonly string[] }> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.exportAudio({ bookId }, ANSWER_LIMIT).catch(rethrow);
}

export async function updateStationScript(
  bookId: string,
  nodeId: string,
  script: string,
): Promise<NodeDeck> {
  if (!inShell) throw offline('offline_generate');
  return (await connect()).request.updateStationScript({ bookId, nodeId, script }, ANSWER_LIMIT).catch(rethrow);
}

export async function exportSlides(bookId: string, fileName: string, html: string): Promise<{ path: string }> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.exportSlides({ bookId, fileName, html }, ANSWER_LIMIT).catch(rethrow);
}

/**
 * Ask the main process where the current run is.
 *
 * The pushed `progress` message is the fast path; this is the one that cannot be
 * missed, so the modal polls it rather than trusting the stream.
 */
export async function progressNow(): Promise<Progress | undefined> {
  if (!inShell) return undefined;
  const rpc = await connect();
  return (await rpc.request.progressNow(undefined, POLL_LIMIT)) ?? undefined;
}

export async function pickBook(): Promise<BookPreview | null> {
  if (!inShell) throw offline('offline_pick');
  return (await connect()).request.pickBook(undefined, NO_LIMIT).catch(rethrow);
}

export async function generateBook(filePaths: readonly string[], budgetId: BudgetId): Promise<LibraryEntry> {
  if (!inShell) throw offline('offline_generate');
  return (await connect()).request.generateBook({ filePaths, budgetId }, NO_LIMIT).catch(rethrow);
}

export async function cancelGenerateBook(): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.cancelGenerateBook(undefined, POLL_LIMIT).catch(rethrow);
}

/** Every WeChat Reading call degrades to nothing: none of them is worth an error in the reader's face. */
export async function wereadQuotes(title: string, author?: string): Promise<readonly string[]> {
  if (!inShell) return [];
  return (await connect()).request.wereadQuotes({ title, ...(author ? { author } : {}) }, POLL_LIMIT)
    .catch(() => []);
}

export async function bookMeta(bookId: string): Promise<BookMeta | null> {
  if (!inShell) return null;
  return (await connect()).request.bookMeta({ bookId }, POLL_LIMIT).catch(() => null);
}

/** Bounded tightly: the first station waits on it. */
export async function wereadStart(bookId: string): Promise<string | null> {
  if (!inShell) return null;
  return (await connect()).request.wereadStart({ bookId }, START_LIMIT).catch(() => null);
}

export async function markBookFinished(bookId: string, nodeId: string): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.markBookFinished({ bookId, nodeId }, POLL_LIMIT).catch(rethrow);
}

export async function chatHistory(bookId: string): Promise<ChatSession> {
  if (!inShell) return { pathGeneratedAt: '', messages: [], evidence: [] };
  return (await connect()).request.chatHistory({ bookId }, POLL_LIMIT).catch(rethrow);
}

export async function chatSend(params: RequestParams<'chatSend'>): Promise<boolean> {
  if (!inShell) throw offline('offline_chat');
  return (await connect()).request.chatSend(params, POLL_LIMIT).catch(rethrow);
}

export async function chatClear(bookId: string): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.chatClear({ bookId }, POLL_LIMIT).catch(rethrow);
}

export async function retryBook(bookId: string): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.retryBook({ bookId }, POLL_LIMIT).catch(rethrow);
}

export async function chatCancel(turnId: string): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.chatCancel({ turnId }, POLL_LIMIT).catch(rethrow);
}

/* ---- settings the main process owns ---- */

/** Nothing stored is readable without the shell, so dev mode gets the defaults. */
export async function getSettings(): Promise<ShellSettingsValues | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.getSettings(undefined, POLL_LIMIT).catch(rethrow);
}

export async function setSettings(
  patch: Partial<ShellSettingsValues>,
): Promise<ShellSettingsValues> {
  if (!inShell) throw offline('offline_settings');
  return (await connect()).request.setSettings(patch, POLL_LIMIT).catch(rethrow);
}

export async function getSyncSettings(): Promise<SyncSettingsValues | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.getSyncSettings(undefined, POLL_LIMIT).catch(rethrow);
}

export async function devBuild(): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.devBuild(undefined, POLL_LIMIT).catch(() => false);
}

export async function dataDir(): Promise<string> {
  if (!inShell) return '';
  return (await connect()).request.dataDir(undefined, POLL_LIMIT).catch(() => '');
}

/** Which model route is in force. Dev mode has no main process to ask. */
export async function modelStatus(): Promise<ModelStatus | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.modelStatus(undefined, POLL_LIMIT).catch(() => undefined);
}

/**
 * Synthesise a sample and hand back a URL the player can put in an `<audio>`.
 * Synthesis is a network round trip to Microsoft, so it gets the answer budget
 * rather than the poll one.
 */
export async function previewVoice(locale: ContentLocale): Promise<string> {
  if (!inShell) throw offline('offline_settings');
  const rpc = await connect();
  const rel = await rpc.request.previewVoice({ locale }, ANSWER_LIMIT).catch(rethrow);
  return `${await libraryBase()}/${rel}`;
}

export async function revealDataDir(): Promise<void> {
  if (!inShell) return;
  await (await connect()).request.revealDataDir(undefined, POLL_LIMIT).catch(() => null);
}

export async function clearCache(): Promise<void> {
  if (!inShell) throw offline('offline_delete');
  await (await connect()).request.clearCache(undefined, ANSWER_LIMIT).catch(rethrow);
}

export async function syncLogin(username: string, password: string): Promise<AccountStatus> {
  if (!inShell) throw offline('offline_settings');
  return (await connect()).request.syncLogin({ username, password }, ANSWER_LIMIT).catch(rethrow);
}

export async function syncConfigure(workerUrl: string): Promise<SyncStatus | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.syncConfigure({ workerUrl }, ANSWER_LIMIT).catch(rethrow);
}

export async function syncLogout(): Promise<void> {
  if (!inShell) return;
  await (await connect()).request.syncLogout(undefined, POLL_LIMIT).catch(rethrow);
}

export async function syncBook(bookId: string, overwrite = false): Promise<SyncSummary> {
  if (!inShell) throw offline('offline_settings');
  return (await connect()).request.syncBook({ bookId, overwrite }, ANSWER_LIMIT).catch(rethrow);
}

export async function syncStatus(): Promise<SyncStatus | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.syncStatus(undefined, POLL_LIMIT).catch(rethrow);
}

/**
 * Put the native menu in the reader's language.
 *
 * Fire-and-forget, like `focusStation`: a dropped call leaves the menu in the
 * previous language until the next change or launch, which is not worth
 * blocking a language switch on.
 */
export function setMenuLocale(locale: UiLocale): void {
  if (!inShell) return;
  void connect()
    .then((rpc) => rpc.request.setMenuLocale({ locale }, POLL_LIMIT))
    .catch(() => undefined);
}

/** Open a web page in the system browser. Fire-and-forget: the main process refuses anything but http(s). */
export function openExternal(url: string): void {
  void connect()
    .then((rpc) => rpc.request.openExternal({ url }, POLL_LIMIT))
    .catch(() => undefined);
}

/**
 * Tell the builder where the reader is.
 *
 * Fire-and-forget: a dropped hint costs a slightly worse build order, never
 * correctness, and blocking navigation on an RPC round trip would be worse than
 * the thing it is optimising.
 */
export function focusStation(bookId: string, nodeId: string): void {
  if (!inShell) return;
  void connect()
    .then((rpc) => rpc.request.focusStation({ bookId, nodeId }, POLL_LIMIT))
    .catch(() => undefined);
}

/** Opening a half-built book asks the main process to pick it back up. */
export async function resumeBook(bookId: string): Promise<void> {
  if (!inShell) return;
  await connect()
    .then((rpc) => rpc.request.resumeBook({ bookId }, POLL_LIMIT))
    .catch(() => undefined);
}

/**
 * Remove a book and everything built from it. Throws if it could not be done,
 * because a delete that silently failed leaves the shelf lying about itself.
 */
export async function deleteBook(bookId: string): Promise<boolean> {
  if (!inShell) throw offline('offline_delete');
  const rpc = await connect();
  // An empty message means the bridge itself failed rather than the handler,
  // which usually means the shell predates this handler — `decodeError` turns
  // that into `main_silent` instead of an empty sentence.
  return rpc.request.deleteBook({ bookId }, ANSWER_LIMIT).catch(rethrow);
}

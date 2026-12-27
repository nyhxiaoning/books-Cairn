import { CairnError } from '@cairn/core/errors';
import type { ChatSession } from '@cairn/core/companion/types';
import type { CompanionEvent } from './shared/companion-events';
import type { ImportedBook } from '@cairn/core/types';
import { decodeError } from './shared/errors';
import type { ModelStatus, ShellSettingsValues, UiLocale } from './shared/settings';
import type { CairnRPC, RequestParams } from './shared/schema';
import type { BookPreview, ImportedBookInstall } from './shared/types';

type RequestOptions = { maxRequestTime: number };
const ANSWER_LIMIT: RequestOptions = { maxRequestTime: 5 * 60_000 };
const POLL_LIMIT: RequestOptions = { maxRequestTime: 10_000 };

export const inShell =
  typeof window !== 'undefined' && '__electrobun' in (window as unknown as Record<string, unknown>);

const companionListeners = new Set<(event: CompanionEvent) => void>();
const openSettingsListeners = new Set<() => void>();

export function onCompanionEvent(fn: (event: CompanionEvent) => void): () => void {
  companionListeners.add(fn);
  return () => companionListeners.delete(fn);
}

export function onOpenSettings(fn: () => void): () => void {
  openSettingsListeners.add(fn);
  return () => openSettingsListeners.delete(fn);
}

async function makeRpc() {
  const { Electroview } = await import('electrobun/view');
  const rpc = Electroview.defineRPC<CairnRPC>({
    handlers: {
      requests: {},
      messages: {
        companion: (event: CompanionEvent) => { for (const fn of companionListeners) fn(event); },
        openSettings: () => { for (const fn of openSettingsListeners) fn(); },
      },
    },
  });
  new Electroview({ rpc });
  return rpc;
}

type Rpc = Awaited<ReturnType<typeof makeRpc>>;
let rpcPromise: Promise<Rpc> | undefined;
const connect = (): Promise<Rpc> => (rpcPromise ??= makeRpc());

const offline = (code: 'offline_pick' | 'offline_chat' | 'offline_settings' | 'offline_delete'): CairnError =>
  new CairnError(code);

function rethrow(cause: unknown): never {
  const payload = decodeError(cause instanceof Error ? cause.message : String(cause));
  throw new CairnError(payload.code, payload.params, payload.detail);
}

export async function listBooks(): Promise<readonly ImportedBook[]> {
  if (!inShell) return [];
  return (await connect()).request.listImportedBooks(undefined, POLL_LIMIT).catch(rethrow);
}

export async function importedChapters(bookId: string): Promise<readonly { idx: number; title: string }[]> {
  if (!inShell) return [];
  return (await connect()).request.importedChapters({ bookId }, POLL_LIMIT).catch(rethrow);
}

export async function renameBook(bookId: string, title: string): Promise<ImportedBook> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.renameImportedBook({ bookId, title }, POLL_LIMIT).catch(rethrow);
}

export async function pickBook(): Promise<BookPreview | null> {
  if (!inShell) throw offline('offline_pick');
  return (await connect()).request.pickBook(undefined, ANSWER_LIMIT).catch(rethrow);
}

export async function installImportedBook(importToken: string): Promise<ImportedBookInstall> {
  if (!inShell) throw offline('offline_pick');
  return (await connect()).request.importBook({ importToken }, ANSWER_LIMIT).catch(rethrow);
}

export async function chatHistory(bookId: string): Promise<ChatSession> {
  if (!inShell) return { messages: [], evidence: [] };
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

export async function chatCancel(bookId: string, turnId: string): Promise<boolean> {
  if (!inShell) return false;
  return (await connect()).request.chatCancel({ bookId, turnId }, POLL_LIMIT).catch(rethrow);
}

export async function deleteBook(bookId: string): Promise<boolean> {
  if (!inShell) throw offline('offline_delete');
  return (await connect()).request.deleteBook({ bookId }, ANSWER_LIMIT).catch(rethrow);
}

export async function getSettings(): Promise<ShellSettingsValues | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.getSettings(undefined, POLL_LIMIT).catch(rethrow);
}

export async function setSettings(patch: Partial<ShellSettingsValues>): Promise<ShellSettingsValues> {
  if (!inShell) throw offline('offline_settings');
  return (await connect()).request.setSettings(patch, POLL_LIMIT).catch(rethrow);
}

export async function modelStatus(): Promise<ModelStatus | undefined> {
  if (!inShell) return undefined;
  return (await connect()).request.modelStatus(undefined, POLL_LIMIT).catch(() => undefined);
}

export function setMenuLocale(locale: UiLocale): void {
  if (!inShell) return;
  void connect().then((rpc) => rpc.request.setMenuLocale({ locale }, POLL_LIMIT)).catch(() => undefined);
}

export function openExternal(url: string): void {
  if (!inShell) return;
  void connect().then((rpc) => rpc.request.openExternal({ url }, POLL_LIMIT)).catch(() => undefined);
}

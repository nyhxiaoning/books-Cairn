import { openExternal, openFileDialog } from 'electrobun/main/utils';
import { ACCEPTED_EXTENSIONS } from '@cairn/core/parse/format';
import { isBookId } from '@cairn/core/store/library';
import type { Library } from '@cairn/core/store/library-disk';
import type { ImportedBook } from '@cairn/core/types';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readSettings, writeSettings } from './settings';
import type { UiLocale } from '../shared/settings';
import { webUrl } from './external-url';
import { loadSession, saveSession } from './companion/session';
import { saveWorking } from './companion/working';
import { runTurn } from './companion/run';
import type { CompanionEvent } from '../shared/companion-events';
import type { RequestParams } from '../shared/schema';
import { modelStatus } from './provider';
import type { BookPreview, ImportedBookInstall } from '../shared/types';
import { bookIdFor, readBook, sourceOf } from './inspect';
import { CairnError } from '@cairn/core/errors';
import { encodingErrors } from '../shared/errors';

const message = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

export interface HandlerDeps {
  readonly library: Pick<Library,
    'root' | 'listImported' | 'installImported' | 'removeImported' | 'readImported'
    | 'loadImportedChapters' | 'renameImported'>;
  readonly dataDir: string;
  readonly menu: (locale: UiLocale) => void;
  readonly emit: (event: CompanionEvent) => void;
}

export function createHandlers({ library, dataDir, menu, emit }: HandlerDeps) {
  let activeChat: { readonly turnId: string; readonly bookId: string; readonly controller: AbortController } | undefined;
  const deletingBooks = new Set<string>();
  let activeImport = false;
  const pendingImports = new Map<string, { readonly book: Awaited<ReturnType<typeof readBook>>; readonly preview: BookPreview }>();

  const rawHandlers = {
    async pickBook(): Promise<BookPreview | null> {
      if (activeImport) throw new Error('import_in_progress');
      activeImport = true;
      try {
        const picked = (await openFileDialog({
          allowedFileTypes: ACCEPTED_EXTENSIONS.map((extension) => extension.slice(1)).join(','),
          canChooseFiles: true,
          canChooseDirectory: false,
          allowsMultipleSelection: true,
        })).filter((path) => path.length > 0);
        if (picked.length === 0) return null;
        const book = await readBook(picked);
        const importToken = crypto.randomUUID();
        const preview: BookPreview = {
          id: bookIdFor(book, sourceOf(picked)), importToken,
          title: book.title, ...(book.author ? { author: book.author } : {}),
          chapterCount: book.chapters.length,
        };
        pendingImports.set(importToken, { book, preview });
        return preview;
      } finally {
        activeImport = false;
      }
    },

    async listImportedBooks(): Promise<readonly ImportedBook[]> {
      return library.listImported();
    },

    async importBook(params: { importToken: string }): Promise<ImportedBookInstall> {
      const pending = pendingImports.get(params.importToken);
      if (!pending) throw new Error('invalid_import_token');
      pendingImports.delete(params.importToken);
      const { book, preview } = pending;
      const entry: ImportedBook = {
        id: preview.id, title: preview.title,
        ...(preview.author ? { author: preview.author } : {}),
        importedAt: new Date().toISOString(), chapterCount: book.chapters.length,
      };
      return library.installImported(book, entry);
    },

    async importedChapters(params: { bookId: string }) {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      if (!(await library.readImported(params.bookId))) {
        throw new CairnError('book_not_listed', { id: params.bookId });
      }
      return (await library.loadImportedChapters(params.bookId)).map(({ idx, title }) => ({ idx, title }));
    },

    async renameImportedBook(params: { bookId: string; title: string }): Promise<ImportedBook> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      const title = params.title.trim().slice(0, 200);
      if (!title) throw new Error('invalid_title');
      const updated = await library.renameImported(params.bookId, title);
      if (!updated) throw new CairnError('book_not_listed', { id: params.bookId });
      return updated;
    },

    async chatHistory(params: { bookId: string }) {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      return loadSession(dataDir, params.bookId);
    },

    async chatSend(params: RequestParams<'chatSend'>): Promise<boolean> {
      if (!isBookId(params.bookId) || activeChat || deletingBooks.has(params.bookId)) return false;
      const controller = new AbortController();
      activeChat = { turnId: params.turnId, bookId: params.bookId, controller };
      let terminal = false;
      void runTurn({ ...params, signal: controller.signal }, (event: CompanionEvent) => {
        if (event.type === 'final' || event.type === 'error') terminal = true;
        emit(event);
      })
        .catch((cause: unknown) => {
          if (!terminal) emit({
            type: 'error', turnId: params.turnId, bookId: params.bookId,
            code: 'model_failed', message: message(cause),
          });
          console.error('chatSend failed', cause);
        })
        .finally(() => { if (activeChat?.turnId === params.turnId) activeChat = undefined; });
      return true;
    },

    async chatCancel(params: { bookId: string; turnId: string }): Promise<boolean> {
      if (activeChat?.turnId !== params.turnId || activeChat.bookId !== params.bookId) return false;
      activeChat.controller.abort();
      return true;
    },

    async chatClear(params: { bookId: string }): Promise<boolean> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      if (activeChat || deletingBooks.has(params.bookId)) return false;
      await saveSession(dataDir, params.bookId, { messages: [], evidence: [] });
      await saveWorking(dataDir, params.bookId, { summary: '', retainedFrom: 0 });
      return true;
    },

    async deleteBook(params: { bookId: string }): Promise<boolean> {
      if (!isBookId(params.bookId)) throw new Error('invalid_book_id');
      if (deletingBooks.has(params.bookId)) return false;
      deletingBooks.add(params.bookId);
      const stagedState: { readonly original: string; readonly staged: string }[] = [];
      let deletionCommitted = false;
      try {
        if (activeChat?.bookId === params.bookId) throw new Error('book_chat_active');
        if (!(await library.readImported(params.bookId))) return false;
        const bookDir = join(library.root, 'books', params.bookId);
        const token = crypto.randomUUID();
        for (const name of ['chat.json', 'working.json']) {
          const original = join(bookDir, name);
          const staged = join(bookDir, `.${name}.deleting-${token}`);
          try {
            await rename(original, staged);
            stagedState.push({ original, staged });
          } catch (cause) {
            if (!(cause instanceof Error && 'code' in cause && cause.code === 'ENOENT')) throw cause;
          }
        }

        const removed = await library.removeImported(params.bookId);
        if (!removed) {
          await restoreStateFiles(stagedState);
          return false;
        }
        deletionCommitted = true;
        await Promise.all(stagedState.map(({ staged }) =>
          rm(staged, { force: true }).catch((cause: unknown) => {
            console.error('deleteBook state cleanup failed', params.bookId, cause);
          }),
        ));
        return true;
      } catch (cause) {
        if (!deletionCommitted) {
          try {
            await restoreStateFiles(stagedState);
          } catch (rollbackCause) {
            console.error('deleteBook state rollback failed', params.bookId, rollbackCause);
            throw new CairnError(
              'delete_failed', { id: params.bookId },
              `${message(cause)}; rollback failed: ${message(rollbackCause)}`,
            );
          }
        }
        console.error('deleteBook failed', params.bookId, cause);
        if (cause instanceof CairnError) throw cause;
        throw new CairnError('delete_failed', { id: params.bookId }, message(cause));
      } finally {
        deletingBooks.delete(params.bookId);
      }
    },

    async getSettings() { return readSettings(); },
    async setSettings(patch: Parameters<typeof writeSettings>[0]) { return writeSettings(patch); },
    async modelStatus() { return modelStatus(); },

    async openExternal(params: { url: string }): Promise<boolean> {
      const url = webUrl(params.url);
      return url !== undefined && openExternal(url);
    },

    async setMenuLocale(params: { locale: UiLocale }): Promise<null> {
      menu(params.locale);
      return null;
    },
  };

  const handlers = encodingErrors(rawHandlers);
  return handlers;
}

async function restoreStateFiles(
  staged: readonly { readonly original: string; readonly staged: string }[],
): Promise<void> {
  const errors: unknown[] = [];
  for (const item of [...staged].reverse()) {
    try {
      await rename(item.staged, item.original);
    } catch (cause) {
      errors.push(cause);
    }
  }
  if (errors.length > 0) throw new AggregateError(errors, 'restore_chat_state_failed');
}

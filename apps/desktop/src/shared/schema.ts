import type { RPCSchema } from 'electrobun/view';
import type { Chapter, ImportedBook } from '@cairn/core/types';
import type { ChatSession } from '@cairn/core/companion/types';
import type { CompanionEvent } from './companion-events';
import type { ModelStatus, ShellSettingsValues, UiLocale } from './settings';
import type { BookPreview, ImportedBookInstall } from './types';

export type BunSchema = RPCSchema<{
  requests: {
    pickBook: { params: void; response: BookPreview | null };
    listImportedBooks: { params: void; response: readonly ImportedBook[] };
    importBook: { params: { importToken: string }; response: ImportedBookInstall };
    importedChapters: { params: { bookId: string }; response: readonly Pick<Chapter, 'idx' | 'title'>[] };
    renameImportedBook: { params: { bookId: string; title: string }; response: ImportedBook };
    deleteBook: { params: { bookId: string }; response: boolean };
    chatHistory: { params: { bookId: string }; response: ChatSession };
    chatSend: { params: { turnId: string; bookId: string; question: string; locale: UiLocale }; response: boolean };
    chatCancel: { params: { bookId: string; turnId: string }; response: boolean };
    chatClear: { params: { bookId: string }; response: boolean };
    getSettings: { params: void; response: ShellSettingsValues };
    setSettings: { params: Partial<ShellSettingsValues>; response: ShellSettingsValues };
    modelStatus: { params: void; response: ModelStatus };
    setMenuLocale: { params: { locale: UiLocale }; response: null };
    openExternal: { params: { url: string }; response: boolean };
  };
}>;

export type WebviewSchema = RPCSchema<{
  requests: Record<never, never>;
  messages: {
    companion: CompanionEvent;
    openSettings: null;
  };
}>;

export type CairnRPC = { bun: BunSchema; webview: WebviewSchema };
export type RequestParams<K extends keyof BunSchema['requests']> = BunSchema['requests'][K]['params'];

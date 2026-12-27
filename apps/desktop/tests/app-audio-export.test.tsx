import { describe, expect, mock, spyOn, test } from 'bun:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Window } from 'happy-dom';
import { CairnError } from '@cairn/core/errors';
import type { CatalogFile, CatalogPatch } from '@cairn/core/catalog/types';
import type { LibraryEntry } from '@cairn/core/store/library';
import { SettingsProvider } from '@cairn/ui';

const book: LibraryEntry = {
  id: 'thinking', title: 'Thinking, Fast and Slow', author: 'Daniel Kahneman',
  stations: 8, minutes: 42, budgetId: 'solid', generatedAt: '2026-09-28',
};

let catalog: CatalogFile;

const mockExportAudio = mock(async (
  _bookId: string,
): Promise<{ path: string; missing: readonly string[] }> => {
  throw new CairnError('ffmpeg_missing');
});

function resetCatalog(): void {
  catalog = { version: 1, records: {} };
}

mock.module('../src/bridge', () => ({
  inShell: true,
  libraryBase: async () => '.',
  listBooks: async () => [book],
  getCatalog: async () => catalog,
  patchCatalog: async (bookId: string, patch: CatalogPatch) => {
    const current = catalog.records[bookId];
    if (!current) throw new Error(`Unknown book: ${bookId}`);
    catalog = {
      ...catalog,
      records: {
        ...catalog.records,
        [bookId]: {
          ...current,
          ...patch,
          categorySource: patch.source,
          tagsSource: patch.source,
          updatedAt: '2026-09-28',
        },
      },
    };
    return catalog;
  },
  suggestCatalogFor: async () => ({ catalog, suggestion: undefined }),
  bookMeta: async () => null,
  cancelGenerateBook: async () => false,
  chatCancel: async () => false,
  chatClear: async () => false,
  chatHistory: async () => ({ pathGeneratedAt: '', messages: [], evidence: [] }),
  chatSend: async () => false,
  clearCache: async () => undefined,
  dataDir: async () => '',
  deleteBook: async () => false,
  devBuild: async () => false,
  focusStation: () => undefined,
  getSettings: async () => undefined,
  getSyncSettings: async () => undefined,
  markBookFinished: async () => false,
  modelStatus: async () => undefined,
  onCompanionEvent: () => () => undefined,
  onDeckStatus: () => () => undefined,
  onOpenSettings: () => () => undefined,
  onSyncStatus: () => () => undefined,
  onProgress: () => () => undefined,
  pickBook: async () => null,
  previewVoice: async () => '',
  progressNow: async () => undefined,
  generateBook: async () => book,
  revealDataDir: async () => undefined,
  resumeBook: async () => undefined,
  retryBook: async () => false,
  setMenuLocale: () => undefined,
  setSettings: async () => undefined,
  syncBook: async () => ({ uploadedBookIds: [], downloadedBookIds: [], failedBookIds: [], status: { state: 'success', failedBookIds: [] } }),
  syncConfigure: async () => ({ state: 'disabled', failedBookIds: [] }),
  syncLogin: async () => undefined,
  syncLogout: async () => undefined,
  syncStatus: async () => undefined,
  universeBuild: async () => { throw new Error('not used'); },
  universeGet: async () => undefined,
  universePatch: async () => { throw new Error('not used'); },
  exportAudio: mockExportAudio,
  exportSlides: async () => ({ path: '' }),
  renameBook: async () => book,
  wereadQuotes: async () => [],
  wereadStart: async () => null,
}));

const { App } = await import('../src/App');

interface Mounted {
  readonly window: Window;
  readonly root: Root;
  readonly host: HTMLDivElement;
  close(): void;
}

async function mount(): Promise<Mounted> {
  resetCatalog();
  mockExportAudio.mockImplementation(async () => { throw new CairnError('ffmpeg_missing'); });
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, {
    window, document: window.document, Node: window.Node, HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement, HTMLInputElement: window.HTMLInputElement,
    Event: window.Event, MouseEvent: window.MouseEvent, KeyboardEvent: window.KeyboardEvent,
    navigator: window.navigator, IS_REACT_ACT_ENVIRONMENT: true,
  });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<SettingsProvider storageKey="app-audio-export-test"><App /></SettingsProvider>));
  return { window, root, host, close: () => act(() => root.unmount()) };
}

function button(mounted: Mounted, label: string): HTMLButtonElement {
  const found = [...mounted.host.querySelectorAll('button')].find((element) => element.textContent === label);
  if (!(found instanceof mounted.window.HTMLButtonElement)) throw new Error(`Missing button: ${label}`);
  return found;
}

function buttonByAriaLabel(mounted: Mounted, label: string): HTMLButtonElement {
  const found = mounted.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!found) throw new Error(`Missing button: ${label}`);
  return found;
}

function click(mounted: Mounted, element: Element): void {
  act(() => element.dispatchEvent(new mounted.window.MouseEvent('click', { bubbles: true })));
}

function deferredExport(): {
  readonly promise: Promise<{ path: string; missing: readonly string[] }>;
  resolve(result: { path: string; missing: readonly string[] }): void;
} {
  let settle: ((result: { path: string; missing: readonly string[] }) => void) | undefined;
  const promise = new Promise<{ path: string; missing: readonly string[] }>((resolve) => {
    settle = resolve;
  });
  return {
    promise,
    resolve(result) {
      if (!settle) throw new Error('Export promise was not initialized');
      settle(result);
    },
  };
}

async function openBookDetails(mounted: Mounted): Promise<void> {
  click(mounted, buttonByAriaLabel(mounted, 'More actions for Thinking, Fast and Slow'));
  click(mounted, button(mounted, 'Book details'));
  await act(async () => undefined);
}

describe('App audio export', () => {
  test('shows export failure from the book details action', async () => {
    const mounted = await mount();
    const errorLog = spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await openBookDetails(mounted);
      click(mounted, button(mounted, 'Export audio'));
      await act(async () => undefined);

      const notice = mounted.host.querySelector('[role="alertdialog"]');
      expect(notice?.textContent).toContain('Export failed');
      expect(notice?.textContent).toContain('ffmpeg');
      const closeNotice = notice?.querySelector('button');
      if (!closeNotice) throw new Error('Missing export notice close button');
      click(mounted, closeNotice);
      expect(button(mounted, 'Export audio').disabled).toBe(false);
    } finally {
      errorLog.mockRestore();
      mounted.close();
    }
  });

  test('shows pending state in book details until export completes', async () => {
    const pending = deferredExport();
    const mounted = await mount();
    try {
      mockExportAudio.mockImplementation(() => pending.promise);
      await openBookDetails(mounted);
      click(mounted, button(mounted, 'Export audio'));
      await act(async () => undefined);

      const exporting = button(mounted, 'Exporting audio…');
      expect(exporting.disabled).toBe(true);

      await act(async () => {
        pending.resolve({ path: '/tmp/Thinking-2026-09-28.mp3', missing: [] });
        await pending.promise;
      });
      expect(mounted.host.textContent).toContain('/tmp/Thinking-2026-09-28.mp3');

      const notice = mounted.host.querySelector('[role="alertdialog"]');
      const closeNotice = notice?.querySelector('button');
      if (!closeNotice) throw new Error('Missing export notice close button');
      click(mounted, closeNotice);
      expect(button(mounted, 'Export audio').disabled).toBe(false);
    } finally {
      mounted.close();
    }
  });

  test('disables the shelf menu export while its book is exporting', async () => {
    const pending = deferredExport();
    const mounted = await mount();
    try {
      mockExportAudio.mockImplementation(() => pending.promise);
      click(mounted, buttonByAriaLabel(mounted, 'More actions for Thinking, Fast and Slow'));
      click(mounted, button(mounted, 'Export audio'));
      await act(async () => undefined);

      const exporting = button(mounted, 'Exporting audio…');
      expect(exporting.disabled).toBe(true);

      await act(async () => {
        pending.resolve({ path: '/tmp/Thinking-2026-09-28.mp3', missing: [] });
        await pending.promise;
      });
      expect(mounted.host.querySelector('[role="menu"]')).toBeNull();
    } finally {
      mounted.close();
    }
  });
});

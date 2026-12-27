import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { ImportedBook, Chapter } from '@cairn/core/types';
import type { ImportedBookInstall } from './shared/types';
import { CompanionPane, SettingsPanel, useUi } from '@cairn/ui';
import { AddBook } from './AddBook';
import { Home } from './Home';
import {
  chatCancel, chatClear, chatHistory, chatSend, importedChapters, listBooks,
  onCompanionEvent, onOpenSettings, setMenuLocale,
} from './bridge';
import { useShellSettings } from './useShellSettings';
import { applyCompanionEvent, beginCompanionTurn, emptyCompanionView } from './companion-state';
import type { CompanionViewState } from './companion-state';
import type { CompanionEvent } from './shared/companion-events';

export function App(): ReactElement {
  const [books, setBooks] = useState<readonly ImportedBook[]>([]);
  const [selected, setSelected] = useState<ImportedBook>();
  const [chapters, setChapters] = useState<readonly Pick<Chapter, 'idx' | 'title'>[]>([]);
  const [adding, setAdding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chat, setChat] = useState<CompanionViewState>(() => emptyCompanionView(''));
  const [loading, setLoading] = useState(true);
  const { prefs, t } = useUi();
  const shell = useShellSettings();

  useEffect(() => {
    let live = true;
    void listBooks().then((entries) => { if (live) setBooks(entries); }).catch(console.error)
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => setMenuLocale(prefs.locale), [prefs.locale]);
  useEffect(() => onOpenSettings(() => setSettingsOpen(true)), []);
  useEffect(() => onCompanionEvent((event: CompanionEvent) => {
    setChat((state) => applyCompanionEvent(state, event));
    if (event.type === 'final' || event.type === 'error') {
      void chatHistory(event.bookId).then((session) => setChat((state) =>
        state.bookId === event.bookId && !state.pendingTurn ? { ...state, messages: session.messages } : state));
    }
  }), []);

  const openBook = useCallback(async (id: string, known?: ImportedBook): Promise<void> => {
    const entry = known ?? books.find((book) => book.id === id);
    if (!entry) return;
    setSelected(entry);
    setChapters(await importedChapters(id));
    setChat(emptyCompanionView(id));
    try {
      const session = await chatHistory(id);
      setChat((state) => state.bookId === id && !state.pendingTurn ? { ...state, messages: session.messages } : state);
    } catch (cause) { console.error('chatHistory', cause); }
  }, [books]);

  const onAdded = useCallback((result: ImportedBookInstall) => {
    const entry = result.book;
    if (result.status === 'already_exists') window.alert(t.add.alreadyExists);
    setBooks((current) => [entry, ...current.filter((book) => book.id !== entry.id)]);
    setAdding(false);
    void openBook(entry.id, entry);
  }, [openBook, t.add.alreadyExists]);

  const ask = (question: string): void => {
    if (!selected) return;
    const turnId = crypto.randomUUID();
    setChat((state) => beginCompanionTurn(state, turnId, question));
    void chatSend({ turnId, bookId: selected.id, question, locale: prefs.locale }).then((started) => {
      if (!started) setChat((state) => applyCompanionEvent(state, {
        bookId: selected.id, turnId, type: 'error', code: 'busy', message: t.companion.busy,
      }));
    }).catch((cause: unknown) => setChat((state) => applyCompanionEvent(state, {
      bookId: selected.id, turnId, type: 'error', code: 'request_failed',
      message: cause instanceof Error ? cause.message : String(cause),
    })));
  };

  const goHome = (): void => {
    if (chat.pendingTurn && selected) void chatCancel(selected.id, chat.pendingTurn);
    setSelected(undefined); setChapters([]); setChat(emptyCompanionView(''));
  };

  return <div className="app-root">
    {selected ? <>
      <header className="analysis-header">
        <button type="button" className="ghost" onClick={goHome}>{t.app.backToShelf}</button>
        <strong>{selected.title}</strong>
        <button type="button" className="home-gear" onClick={() => setSettingsOpen(true)} aria-label={t.home.settings}>⚙</button>
      </header>
      <CompanionPane title={selected.title} chapters={chapters} messages={chat.messages}
        pending={chat.pendingTurn !== undefined} draftAnswer={chat.draft} error={chat.error} errorCode={chat.errorCode}
        onAsk={ask} onCancel={() => { if (chat.pendingTurn) void chatCancel(selected.id, chat.pendingTurn); }}
        onClear={() => { void chatClear(selected.id).then((ok) => { if (ok) setChat(emptyCompanionView(selected.id)); }); }} />
    </> : <Home books={books} onAdd={() => setAdding(true)} onOpen={(id) => void openBook(id)}
      onRenamed={(entry) => setBooks((current) => current.map((book) => book.id === entry.id ? entry : book))}
      onDelete={async (id) => setBooks((current) => current.filter((book) => book.id !== id))}
      onSettings={() => setSettingsOpen(true)} />}
    {loading && !selected && <div className="library-loading">{t.app.loading}</div>}
    {adding && <AddBook onDone={onAdded} onClose={() => setAdding(false)} />}
    {settingsOpen && <SettingsPanel shell={shell} onClose={() => setSettingsOpen(false)} />}
  </div>;
}

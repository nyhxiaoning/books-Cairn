import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { ImportedBook } from '@cairn/core/types';
import { errorText, GearMark, useT } from '@cairn/ui';
import { payloadOf } from '@cairn/core/errors';
import { deleteBook, inShell, renameBook } from './bridge';

export function Home({ books, onAdd, onOpen, onRenamed, onDelete, onSettings }: {
  books: readonly ImportedBook[];
  onAdd: () => void;
  onOpen: (bookId: string) => void;
  onRenamed: (entry: ImportedBook) => void;
  onDelete: (bookId: string) => Promise<void>;
  onSettings: () => void;
}): ReactElement {
  const t = useT();
  const [renaming, setRenaming] = useState<string>();
  const [failure, setFailure] = useState<string>();

  const commitRename = async (book: ImportedBook, title: string): Promise<void> => {
    try { onRenamed(await renameBook(book.id, title)); setRenaming(undefined); setFailure(undefined); }
    catch (cause) { setFailure(errorText(payloadOf(cause), t)); }
  };

  const remove = async (book: ImportedBook): Promise<void> => {
    if (!window.confirm(t.home.deleteAsk)) return;
    setFailure(undefined);
    try {
      await deleteBook(book.id);
      await onDelete(book.id);
    } catch {
      setFailure(t.home.deleteFailed);
    }
  };

  return <main className="library-home">
    <header className="library-header">
      <div><h1>Cairn</h1><p>{t.home.tagline}</p></div>
      <button type="button" className="home-gear" onClick={onSettings} aria-label={t.home.settings}><GearMark /></button>
    </header>
    <div className="library-toolbar">
      <h2>{t.home.shelf}</h2>
      <button type="button" className="primary" onClick={onAdd} disabled={!inShell}>{t.home.dropCta}</button>
    </div>
    {!books.length ? <p className="library-empty">{t.home.emptyLibrary}</p> : <section className="library-list">
      {books.map((book) => <article className="library-row" key={book.id}>
        <button type="button" className="library-open" onClick={() => onOpen(book.id)}>
          <span className="library-title">{book.title}</span>
          <span className="library-meta">{book.author ? `${book.author} · ` : ''}{t.unit.count(book.chapterCount)}</span>
        </button>
        {renaming === book.id
          ? <RenameInput initial={book.title} onCancel={() => setRenaming(undefined)} onCommit={(title) => void commitRename(book, title)} />
          : <div className="library-actions">
            <button type="button" onClick={() => { setRenaming(book.id); setFailure(undefined); }}>{t.home.rename}</button>
            <button type="button" className="danger-text" onClick={() => void remove(book)}>{t.home.delete}</button>
          </div>}
      </article>)}
      {failure && <p className="modal-error" role="alert">{failure}</p>}
    </section>}
  </main>;
}

function RenameInput({ initial, onCommit, onCancel }: {
  initial: string;
  onCommit: (title: string) => void;
  onCancel: () => void;
}): ReactElement {
  const t = useT();
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return <form className="library-rename" onSubmit={(event) => { event.preventDefault(); if (value.trim()) onCommit(value.trim()); }}>
    <input ref={ref} value={value} onChange={(event) => setValue(event.currentTarget.value)} aria-label={t.home.rename} />
    <button type="submit">{t.home.save}</button><button type="button" onClick={onCancel}>{t.home.cancel}</button>
  </form>;
}

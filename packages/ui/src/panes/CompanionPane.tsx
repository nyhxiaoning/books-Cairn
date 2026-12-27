import { useState, type ReactElement } from 'react';
import type { ChatMessage } from '@cairn/core/companion/types';
import { useT } from '../settings/SettingsProvider';
import { Markdown, markCitations } from './markdown';

export function CompanionPane({
  title, chapters, messages, pending, draftAnswer, error, errorCode, onAsk, onCancel, onClear,
}: {
  title: string;
  chapters: readonly { readonly idx: number; readonly title: string }[];
  messages: readonly ChatMessage[];
  pending: boolean;
  draftAnswer?: string;
  error?: string;
  errorCode?: string;
  onAsk: (question: string) => void;
  onCancel: () => void;
  onClear: () => void;
}): ReactElement {
  const t = useT();
  const [draft, setDraft] = useState('');
  return <section className="analysis-layout">
    <aside className="chapter-sidebar">
      <h2>{title}</h2><h3>{t.home.chapters}</h3>
      <ol>{chapters.map((chapter) => <li key={chapter.idx}>{chapter.title}</li>)}</ol>
    </aside>
    <aside className="pane ask-pane analysis-chat">
      <div className="ask-scroll" aria-live="polite">
        {messages.map((message) => {
          if (message.role === 'tool') return <details className="companion-tool" key={message.id}><summary>{message.name}</summary><pre>{message.text}</pre></details>;
          if (message.role === 'user') return <div className="q" key={message.id}>{message.text}</div>;
          return <div className="a book" key={message.id}>
            <Markdown text={markCitations(message.text, message.citations.map((citation) => citation.span[1]))}
              renderMark={(index) => {
                const citation = message.citations[index];
                if (!citation || citation.source !== 'book' || !('chapter' in citation.ref)) return <span key={index} />;
                const ref = citation.ref;
                return <span className="chip" key={index} title={ref.title}>{t.companion.chapter(ref.chapter)}</span>;
              }} />
          </div>;
        })}
        {pending && <div className="a pending">{draftAnswer ? <Markdown text={draftAnswer} /> : t.companion.thinking}</div>}
        {error && <div className="a companion-error" role="alert">{errorCode ? t.companion.error(errorCode) : error}</div>}
      </div>
      {pending && <div className="companion-actions"><button type="button" onClick={onCancel}>{t.companion.stop}</button></div>}
      <div className="companion-actions"><button type="button" onClick={onClear} disabled={pending || messages.length === 0}>{t.companion.clear}</button></div>
      <form className="composer" onSubmit={(event) => { event.preventDefault(); const question = draft.trim(); if (question && !pending) { onAsk(question); setDraft(''); } }}>
        <input value={draft} onChange={(event) => setDraft(event.currentTarget.value)} placeholder={t.companion.placeholder} />
        <button type="submit" disabled={!draft.trim() || pending}>{t.companion.send}</button>
      </form>
    </aside>
  </section>;
}

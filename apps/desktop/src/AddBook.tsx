import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { errorText, useT } from '@cairn/ui';
import { payloadOf } from '@cairn/core/errors';
import { installImportedBook, pickBook } from './bridge';
import type { BookPreview, ImportedBookInstall } from './shared/types';

export function AddBook({ onDone, onClose }: {
  onDone: (result: ImportedBookInstall) => void;
  onClose: () => void;
}): ReactElement {
  const t = useT();
  const [preview, setPreview] = useState<BookPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const didPick = useRef(false);

  const choose = async (): Promise<void> => {
    setBusy(true); setError(undefined);
    try {
      const next = await pickBook();
      if (next) setPreview(next);
    } catch (cause) { setError(errorText(payloadOf(cause), t)); }
    finally { setBusy(false); }
  };

  useEffect(() => { if (!didPick.current) { didPick.current = true; void choose(); } }, []);

  const confirm = async (): Promise<void> => {
    if (!preview) return;
    setBusy(true); setError(undefined);
    try { onDone(await installImportedBook(preview.importToken)); }
    catch (cause) { setError(errorText(payloadOf(cause), t)); setBusy(false); }
  };

  return <div className="modal-scrim" onClick={busy ? undefined : onClose}>
    <div className="modal import-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
      <h2>{preview?.title ?? t.add.title}</h2>
      <p className="modal-sub">{preview ? `${preview.author ? `${preview.author} · ` : ''}${t.unit.count(preview.chapterCount)}` : busy ? t.add.parsing : t.add.supported}</p>
      {error && <p className="modal-error" role="alert">{error}</p>}
      <div className="details-actions">
        {preview && <button type="button" className="ghost" disabled={busy} onClick={() => { setPreview(undefined); void choose(); }}>{t.add.another}</button>}
        <button type="button" className="ghost" disabled={busy} onClick={onClose}>{t.home.cancel}</button>
        {preview
          ? <button type="button" className="primary" disabled={busy} onClick={() => void confirm()}>{busy ? t.add.picking : t.add.import}</button>
          : <button type="button" className="primary" disabled={busy} onClick={() => void choose()}>{busy ? t.add.picking : t.add.pick}</button>}
      </div>
    </div>
  </div>;
}

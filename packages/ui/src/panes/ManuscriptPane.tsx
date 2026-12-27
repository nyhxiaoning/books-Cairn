import { useEffect, useState, type ReactElement } from 'react';
import { useT } from '../settings/SettingsProvider';

export interface ManuscriptPaneProps {
  readonly script: string;
  readonly ready: boolean;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly error?: string;
  readonly pendingStationTitle?: string;
  readonly onChange: (script: string) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
  readonly onSaveAndSwitch: () => void;
  readonly onDiscardAndSwitch: () => void;
  readonly onKeepEditing: () => void;
}

export function ManuscriptPane({
  script, ready, dirty, saving, error, pendingStationTitle, onChange,
  onSave, onCancel, onSaveAndSwitch, onDiscardAndSwitch, onKeepEditing,
}: ManuscriptPaneProps): ReactElement {
  const t = useT();
  const [editing, setEditing] = useState(dirty);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    if (dirty) setEditing(true);
    else if (!saving) setEditing(false);
  }, [dirty, saving]);

  const copy = async (): Promise<void> => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(script);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <section className="manuscript-pane">
      {ready ? (
        <textarea
          aria-label={t.companion.manuscriptLabel}
          className="manuscript-editor"
          value={script}
          readOnly={!editing || saving}
          spellCheck={false}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      ) : (
        <div className="manuscript-empty">{t.companion.manuscriptPending}</div>
      )}

      <div className="manuscript-actions">
        <button type="button" disabled={!ready || saving} onClick={() => void copy()}>
          {t.companion.copyScript}
        </button>
        {ready && !editing && (
          <button type="button" disabled={saving} onClick={() => setEditing(true)}>
            {t.companion.editScript}
          </button>
        )}
        {ready && editing && (
          <>
            <button type="button" disabled={saving} onClick={() => { setEditing(false); onCancel(); }}>
              {t.companion.cancelEdit}
            </button>
            <button type="button" disabled={!dirty || !script.trim() || saving} onClick={onSave}>
              {saving ? t.companion.savingScript : t.companion.saveScript}
            </button>
          </>
        )}
      </div>

      {copyError && <p className="manuscript-error" role="alert">{t.companion.copyFailed}</p>}
      {error && <p className="manuscript-error" role="alert">{error}</p>}

      {pendingStationTitle && dirty && (
        <div className="manuscript-switch-confirm" role="alertdialog">
          <p>{t.companion.unsavedSwitch(pendingStationTitle)}</p>
          <div className="manuscript-actions">
            <button type="button" disabled={saving} onClick={onSaveAndSwitch}>
              {t.companion.saveAndSwitch}
            </button>
            <button type="button" disabled={saving} onClick={onDiscardAndSwitch}>
              {t.companion.discardAndSwitch}
            </button>
            <button type="button" onClick={onKeepEditing}>
              {t.companion.keepEditing}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

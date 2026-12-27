import { describe, expect, test } from 'bun:test';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Window } from 'happy-dom';
import type { ReactElement } from 'react';
import { SettingsProvider } from '../../src/settings/SettingsProvider';
import { ManuscriptPane, type ManuscriptPaneProps } from '../../src/panes/ManuscriptPane';

interface Mounted {
  readonly window: Window;
  readonly host: HTMLDivElement;
  close(): void;
}

function mount(element: ReactElement): Mounted {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    HTMLElement: window.HTMLElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    navigator: window.navigator,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root: Root = createRoot(host);
  act(() => root.render(
    <SettingsProvider storageKey="manuscript-pane-test">
      {element}
    </SettingsProvider>,
  ));
  return { window, host, close: () => act(() => root.unmount()) };
}

function props(overrides: Partial<ManuscriptPaneProps> = {}): ManuscriptPaneProps {
  return {
    script: 'First sentence.\n第二句。',
    ready: true,
    dirty: false,
    saving: false,
    onChange: () => undefined,
    onSave: () => undefined,
    onCancel: () => undefined,
    onSaveAndSwitch: () => undefined,
    onDiscardAndSwitch: () => undefined,
    onKeepEditing: () => undefined,
    ...overrides,
  };
}

function CancelHarness({ initialDraft }: { readonly initialDraft?: string }): ReactElement {
  const saved = 'Saved manuscript.';
  const [draft, setDraft] = useState<string | undefined>(initialDraft);
  return <ManuscriptPane {...props({
    script: draft ?? saved,
    dirty: draft !== undefined && draft !== saved,
    onChange: setDraft,
    onCancel: () => setDraft(undefined),
  })} />;
}

describe('ManuscriptPane', () => {
  test('keeps a station without a ready deck pending', () => {
    const mounted = mount(<ManuscriptPane {...props({ ready: false })} />);
    try {
      expect(mounted.host.querySelector('textarea')).toBeNull();
      expect(mounted.host.querySelector('.manuscript-empty')?.textContent)
        .toBe('The manuscript will be available when this station is ready.');
      expect(mounted.host.querySelector('.manuscript-actions button')?.disabled).toBe(true);
    } finally {
      mounted.close();
    }
  });

  test('shows the complete script read-only and copies it', async () => {
    const mounted = mount(<ManuscriptPane {...props()} />);
    const copied: string[] = [];
    Object.defineProperty(mounted.window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { copied.push(text); } },
    });
    try {
      const editor = mounted.host.querySelector('textarea');
      expect(editor?.value).toBe('First sentence.\n第二句。');
      expect(editor?.readOnly).toBe(true);

      const copyButton = mounted.host.querySelector('.manuscript-actions button');
      await act(async () => { copyButton?.click(); });

      expect(copied).toEqual(['First sentence.\n第二句。']);
    } finally {
      mounted.close();
    }
  });

  test('opens the editor when the draft is dirty and leaves save enabled', () => {
    const mounted = mount(<ManuscriptPane {...props({ dirty: true })} />);
    try {
      const editor = mounted.host.querySelector('textarea');
      expect(editor?.readOnly).toBe(false);
      const buttons = mounted.host.querySelectorAll('.manuscript-actions button');
      expect(buttons[2]?.disabled).toBe(false);
    } finally {
      mounted.close();
    }
  });

  test('cancel exits edit mode and keeps the saved script when nothing changed', () => {
    const mounted = mount(<CancelHarness />);
    try {
      act(() => mounted.host.querySelectorAll('.manuscript-actions button')[1]?.click());
      const buttons = mounted.host.querySelectorAll('.manuscript-actions button');
      act(() => buttons[1]?.click());

      expect(mounted.host.querySelector('textarea')?.value).toBe('Saved manuscript.');
      expect(mounted.host.querySelector('textarea')?.readOnly).toBe(true);
      expect(mounted.host.querySelectorAll('.manuscript-actions button')[1]?.textContent).toBe('Edit');
    } finally {
      mounted.close();
    }
  });

  test('cancel restores the saved script after a dirty edit', () => {
    const mounted = mount(<CancelHarness initialDraft="Unsaved revision." />);
    try {
      act(() => mounted.host.querySelectorAll('.manuscript-actions button')[1]?.click());

      expect(mounted.host.querySelector('textarea')?.value).toBe('Saved manuscript.');
      expect(mounted.host.querySelector('textarea')?.readOnly).toBe(true);
    } finally {
      mounted.close();
    }
  });

  test('shows copy and synthesis failures as alerts', async () => {
    const mounted = mount(<ManuscriptPane {...props({ dirty: true, error: 'Synthesis failed.' })} />);
    Object.defineProperty(mounted.window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('clipboard unavailable'); } },
    });
    try {
      const copyButton = mounted.host.querySelector('.manuscript-actions button');
      await act(async () => { copyButton?.click(); });
      expect(mounted.host.querySelectorAll('[role="alert"]')).toHaveLength(2);
      expect(mounted.host.textContent).toContain('Synthesis failed.');
    } finally {
      mounted.close();
    }
  });

  test('offers save, discard, and keep-editing for a pending station switch', () => {
    const actions: string[] = [];
    const mounted = mount(<ManuscriptPane {...props({
      dirty: true,
      pendingStationTitle: 'Next station',
      onSaveAndSwitch: () => actions.push('save'),
      onDiscardAndSwitch: () => actions.push('discard'),
      onKeepEditing: () => actions.push('keep'),
    })} />);
    try {
      const buttons = mounted.host.querySelectorAll('.manuscript-switch-confirm button');
      act(() => buttons.forEach((button) => button.click()));
      expect(actions).toEqual(['save', 'discard', 'keep']);
    } finally {
      mounted.close();
    }
  });
});

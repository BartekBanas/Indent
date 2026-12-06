import { useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import type { IndentStore } from '../state/useIndentStore.ts';

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'OS']);

function shortcutKey({ key, code }: KeyboardEvent): string {
  if (key === ' ') return 'Space';
  if (key.startsWith('Arrow')) return key.slice(5);
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) return code;
  if (key.length === 1) return /^[a-z0-9]$/i.test(key) ? key.toUpperCase() : code;
  return key;
}

interface ShortcutRecorderProps {
  shortcut: string;
  onRecord: IndentStore['setShortcut'];
}

export function ShortcutRecorder({ shortcut, onRecord }: ShortcutRecorderProps): ReactElement {
  const [mode, setMode] = useState<'idle' | 'recording' | 'saving'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function capture(event: KeyboardEvent<HTMLButtonElement>): Promise<void> {
    if (mode !== 'recording') return;
    const { ctrlKey, altKey, shiftKey, metaKey, key } = event;
    const modifiers = [ctrlKey && 'Ctrl', altKey && 'Alt', shiftKey && 'Shift', metaKey && 'Super'].filter(Boolean);
    if (key === 'Tab' && modifiers.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (key === 'Escape' && modifiers.length === 0) {
      setMode('idle');
      setError(null);
      return;
    }
    if (MODIFIER_KEYS.has(key) || event.repeat || event.nativeEvent.isComposing) return;

    const mainKey = shortcutKey(event);
    if (!modifiers.length || !mainKey) {
      setError('Use a modifier and a key.');
      return;
    }

    setMode('saving');
    setError(null);
    const result = await onRecord([...modifiers, mainKey].join('+'));
    setError(result.ok ? null : (result.error ?? 'Could not save shortcut'));
    setMode('idle');
  }

  return (
    <>
      <div className="settings-row">
        <span>Shortcut</span>
        <button type="button" className="shortcut-button" aria-disabled={mode === 'saving' || undefined}
          aria-label={mode === 'recording' ? 'Press keys...' : `Change shortcut, ${shortcut}`}
          onClick={() => {
            if (mode === 'saving') return;
            setError(null);
            setMode('recording');
          }} onBlur={() => { if (mode === 'recording') setMode('idle'); }}
          onKeyDown={event => void capture(event)}>
          {mode === 'recording' ? <span>Press keys...</span> : shortcut.split('+').map((part, index) => (
            <kbd key={`${part}-${index}`}>{part.replace(/^Arrow/, '')}</kbd>
          ))}
        </button>
      </div>
      {error && <p className="shortcut-error" role="alert">{error}</p>}
    </>
  );
}

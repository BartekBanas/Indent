import { useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import type { IndentStore } from '../state/useIndentStore.ts';

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'OS']);
const NAMED_KEYS = new Set([
  'Space', 'Backspace', 'Tab', 'Enter', 'Escape', 'CapsLock', 'NumLock', 'ScrollLock',
  'PageUp', 'PageDown', 'End', 'Home', 'Insert', 'Delete', 'PrintScreen', 'Pause',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute',
  'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaTrackNext', 'MediaTrackPrevious',
]);
const PUNCTUATION_CODES = new Set([
  'Backquote', 'Backslash', 'BracketLeft', 'BracketRight', 'Comma', 'Equal',
  'Minus', 'Period', 'Quote', 'Semicolon', 'Slash',
]);

function shortcutKey({ key, code }: KeyboardEvent): string | null {
  if (/^Numpad(?:[0-9]|Add|Decimal|Divide|Enter|Multiply|Subtract)$/.test(code)) return code;
  if (code.startsWith('Numpad')) return null;
  if (/^[A-Z0-9]$/i.test(key)) return key.toUpperCase();
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (PUNCTUATION_CODES.has(code)) return code;
  if (key === ' ') return 'Space';
  return NAMED_KEYS.has(key) || /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key) ? key : null;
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

    if (!modifiers.length) {
      setError('Use a modifier and a key.');
      return;
    }
    const mainKey = shortcutKey(event);
    if (!mainKey || event.getModifierState('AltGraph')) {
      setError('Use a supported shortcut key.');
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

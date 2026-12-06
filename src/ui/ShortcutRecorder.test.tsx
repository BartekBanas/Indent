import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShortcutRecorder } from './ShortcutRecorder.tsx';

afterEach(cleanup);

function startRecorder() {
  const record = vi.fn(async (_shortcut: string) => ({ ok: true }));
  render(<ShortcutRecorder shortcut="Ctrl+Shift+Space" onRecord={record} />);
  const button = screen.getByRole('button', { name: /Change shortcut/ });
  fireEvent.click(button);
  return { button, record };
}

it('emits parser-compatible chording for letters, digits, arrows, and supported named keys', async () => {
  const { button, record } = startRecorder();
  const chordKeys = [
    ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', key => ({ key: key.toLowerCase(), code: `Key${key}`, label: key })),
    ...Array.from('0123456789', digit => ({ key: '!', code: `Digit${digit}`, label: digit })),
    ...Array.from({ length: 24 }, (_, index) => {
      const key = `F${index + 1}`;
      return { key, code: key, label: key };
    }),
    ...[
      'Backspace', 'Tab', 'Enter', 'Escape', 'CapsLock', 'NumLock', 'ScrollLock', 'PageUp', 'PageDown',
      'End', 'Home', 'Insert', 'Delete', 'PrintScreen', 'Pause', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute',
      'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaTrackNext', 'MediaTrackPrevious',
    ].map(key => ({ key, code: key, label: key })),
    { key: ' ', code: 'Space', label: 'Space' },
    { key: 'z', code: 'KeyY', label: 'Z' },
  ];
  for (const { key, code, label } of chordKeys) {
    await act(async () => {
      fireEvent.keyDown(button, { key, code, ctrlKey: true, altKey: true, shiftKey: true, metaKey: true });
    });
    expect(record).toHaveBeenLastCalledWith(`Ctrl+Alt+Shift+Super+${label}`);
    fireEvent.click(button);
  }
  expect(record).toHaveBeenCalledTimes(chordKeys.length);
});

it('uses code names for punctuation and numpad keys', async () => {
  const { button, record } = startRecorder();
  const codes = [
    'Backquote', 'Backslash', 'BracketLeft', 'BracketRight', 'Comma', 'Equal',
    'Minus', 'Period', 'Quote', 'Semicolon', 'Slash',
    ...Array.from('0123456789', digit => `Numpad${digit}`),
    'NumpadAdd', 'NumpadDecimal', 'NumpadDivide', 'NumpadEnter', 'NumpadMultiply', 'NumpadSubtract',
  ];
  for (const code of codes) {
    await act(async () => { fireEvent.keyDown(button, { key: '+', code, ctrlKey: true }); });
    expect(record).toHaveBeenLastCalledWith(`Ctrl+${code}`);
    fireEvent.click(button);
  }
  expect(record).toHaveBeenCalledTimes(codes.length);
});

it('keeps recording after unsupported chords and accepts a subsequent valid one', async () => {
  const { button, record } = startRecorder();
  for (const key of ['Unidentified', 'Process', 'BrowserBack', 'F25', 'NumpadEqual']) {
    fireEvent.keyDown(button, { key, code: key, altKey: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Use a supported shortcut key.');
    expect(button).toHaveAccessibleName('Press keys...');
  }
  expect(record).not.toHaveBeenCalled();

  await act(async () => { fireEvent.keyDown(button, { key: '7', code: 'Digit7', metaKey: true }); });
  expect(record).toHaveBeenCalledExactlyOnceWith('Super+7');
  expect(screen.queryByRole('alert')).toBeNull();
});

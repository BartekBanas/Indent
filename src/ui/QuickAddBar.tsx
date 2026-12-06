import { Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactElement } from 'react';

interface QuickAddBarProps {
  ready: boolean;
  focusTick: number;
  onAdd(text: string): string | null;
  onFocusList(): void;
  onRequestHide(): void;
}

export function QuickAddBar({ ready, focusTick, onAdd, onFocusList, onRequestHide }: QuickAddBarProps): ReactElement {
  const [text, setText] = useState('');
  const [pulse, setPulse] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (ready) inputRef.current?.focus();
  }, [ready, focusTick]);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const title = text.trim();
    if (!title || !onAdd(title)) return;
    setText('');
    setPulse(current => current + 1);
    inputRef.current?.focus();
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        onFocusList();
        break;
      case 'Escape':
        event.preventDefault();
        if (text) setText('');
        else onRequestHide();
        break;
    }
  }

  return (
    <form className="quick-add" onSubmit={submit}>
      <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
      <input ref={inputRef} aria-label="Add task" placeholder="Add task..." disabled={!ready}
        value={text} onChange={event => setText(event.target.value)} onKeyDown={handleKey} />
      {pulse > 0 && (
        <motion.span className="quick-add-pulse" key={pulse} aria-hidden="true" initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.8, 0] }} transition={{ duration: 0.26, times: [0, 0.24, 1] }} />
      )}
    </form>
  );
}

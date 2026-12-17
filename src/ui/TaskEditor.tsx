import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import type { TaskNode } from '../domain/types.ts';
import type { IndentStore } from '../state/useIndentStore.ts';

type EditorActions = Pick<IndentStore,
  'renameTask' | 'stopEditing' | 'addChildTask' | 'addSiblingTask' | 'indentTask'
  | 'outdentTask' | 'toggleCompleted' | 'deleteTask'>;

interface TaskEditorProps {
  task: TaskNode;
  actions: EditorActions;
  focusList(): void;
}

export function TaskEditor({ task, actions, focusList }: TaskEditorProps): ReactElement {
  const [draft, setDraft] = useState(task.text);
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useLayoutEffect(() => {
    const input = inputRef.current;
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(input.value.length, input.value.length);
  }, []);

  function save(): boolean {
    const text = draft.trim();
    if (!text) return false;
    actions.renameTask(task.id, text);
    return true;
  }

  function finish(): void {
    finished.current = true;
    actions.stopEditing(task.id);
    focusList();
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.nativeEvent.isComposing || event.altKey || event.metaKey) return;
    if (event.ctrlKey && event.key !== 'Enter') return;
    switch (event.key) {
      case 'Enter':
        event.preventDefault();
        if (!save()) {
          finish();
        } else if (event.ctrlKey) {
          actions.toggleCompleted(task.id);
        } else {
          const add = event.shiftKey ? actions.addChildTask : actions.addSiblingTask;
          finished.current = true;
          if (!add(task.id)) finish();
        }
        break;
      case 'Tab':
        event.preventDefault();
        save();
        (event.shiftKey ? actions.outdentTask : actions.indentTask)(task.id);
        break;
      case 'Backspace':
        if (draft && (task.text || draft.trim())) return;
        event.preventDefault();
        finished.current = true;
        actions.deleteTask(task.id);
        focusList();
        break;
      case 'Escape':
        event.preventDefault();
        finish();
        break;
    }
  }

  return (
    <input ref={inputRef} className="task-text" aria-label="Edit task" value={draft}
      placeholder={task.text ? undefined : 'Task name'}
      onChange={event => setDraft(event.target.value)} onKeyDown={handleKey}
      onClick={event => event.stopPropagation()}
      onBlur={() => {
        if (finished.current) return;
        save();
        actions.stopEditing(task.id);
      }}
    />
  );
}

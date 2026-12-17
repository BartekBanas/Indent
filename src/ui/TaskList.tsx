import { AnimatePresence, LayoutGroup } from 'motion/react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement, RefObject } from 'react';
import type { IndentStore } from '../state/useIndentStore.ts';
import { TaskRow } from './TaskRow.tsx';
import { useTaskDrag } from './useTaskDrag.ts';

interface TaskListProps {
  store: IndentStore;
  listRef: RefObject<HTMLDivElement | null>;
}

export function TaskList({ store, listRef }: TaskListProps): ReactElement {
  const { visibleRows, selectedId, editingId, openNoteId } = store;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const wasEditing = useRef(false);
  const drag = useTaskDrag(listRef, visibleRows, store.moveToTarget);
  const listId = useId();
  const selectedIndex = visibleRows.findIndex(row => row.node.id === selectedId);
  const selected = visibleRows[selectedIndex];
  const hovered = visibleRows.find(row => row.node.id === hoveredId);
  const pillId = editingId ?? openNoteId ?? hovered?.node.id ?? selectedId;
  const activeDomId = selectedId === null ? undefined : `${listId}-${selectedId}`;

  // A row removed under the pointer never gets pointerleave, so drop its hover before undo or expand can restore it.
  useLayoutEffect(() => {
    if (hoveredId !== null && !visibleRows.some(row => row.node.id === hoveredId)) setHoveredId(null);
  }, [hoveredId, visibleRows]);

  useLayoutEffect(() => {
    if (activeDomId) document.getElementById(activeDomId)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeDomId, selectedIndex, selected?.depth, openNoteId]);

  useLayoutEffect(() => {
    if (wasEditing.current && !editingId && document.activeElement === document.body) {
      listRef.current?.focus({ preventScroll: true });
    }
    wasEditing.current = editingId !== null;
  }, [editingId, listRef]);

  function focusList(): void {
    listRef.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget || event.nativeEvent.isComposing || event.metaKey) return;
    const { key, altKey, ctrlKey, shiftKey } = event;
    if (altKey || ctrlKey) {
      if (selected && altKey && !ctrlKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
        event.preventDefault();
        store.moveVertical(selected.node.id, key === 'ArrowUp' ? 'up' : 'down');
      } else if (selected && ctrlKey && !altKey && key === 'Enter') {
        event.preventDefault();
        store.toggleCompleted(selected.node.id);
      }
      return;
    }

    if (key === 'ArrowUp' || key === 'k' || key === 'ArrowDown' || key === 'j') {
      event.preventDefault();
      store.selectRelative(key === 'ArrowUp' || key === 'k' ? -1 : 1);
      return;
    }
    if (!selected) return;

    const { node, parentId, hasChildren } = selected;
    switch (key) {
      case ' ':
        store.toggleCompleted(node.id);
        break;
      case 'Enter':
      case 'F2':
        store.startEditing(node.id);
        break;
      case 'Tab':
        (shiftKey ? store.outdentTask : store.indentTask)(node.id);
        break;
      case 'ArrowLeft':
        if (hasChildren && !node.collapsed) store.toggleCollapsed(node.id, true);
        else if (parentId) store.selectTask(parentId);
        break;
      case 'ArrowRight': {
        const next = visibleRows[selectedIndex + 1];
        if (hasChildren && node.collapsed) store.toggleCollapsed(node.id, false);
        else if (next?.parentId === node.id) store.selectTask(next.node.id);
        break;
      }
      case 'o':
        store.addChildTask(node.id);
        break;
      case 'n':
        store.toggleNote(node.id);
        break;
      case 'Backspace':
      case 'Delete':
        store.deleteTask(node.id);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return (
    <div ref={listRef} role="tree" aria-label="Tasks" aria-activedescendant={activeDomId}
      className="task-list" tabIndex={0} onKeyDown={handleKey}
      onPointerMove={drag.move} onPointerUp={drag.finish}
      onPointerCancel={drag.cancel} onLostPointerCapture={drag.cancel}
      onFocus={event => {
        if (event.target === event.currentTarget && !selectedId) store.selectRelative(1);
      }}>
      <LayoutGroup id={listId}>
        <AnimatePresence initial={false} mode="popLayout">
          {visibleRows.map(row => (
            <TaskRow key={row.node.id} domId={`${listId}-${row.node.id}`} row={row} store={store}
              hasPill={pillId === row.node.id}
              focusList={focusList} onHover={setHoveredId} onGripDown={drag.start}
              dragging={drag.dragId === row.node.id}
              dropPosition={drag.target?.id === row.node.id ? drag.target.position : null} />
          ))}
        </AnimatePresence>
      </LayoutGroup>
    </div>
  );
}

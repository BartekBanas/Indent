import { useRef, useState } from 'react';
import type { PointerEvent, RefObject } from 'react';
import type { DropPosition, FlatTaskRow } from '../domain/types.ts';
import type { IndentStore } from '../state/useIndentStore.ts';

interface DropTarget {
  id: string;
  position: DropPosition;
}

interface DragSession {
  id: string;
  pointerId: number;
  x: number;
  y: number;
  started: boolean;
}

interface TaskDrag {
  dragId: string | null;
  target: DropTarget | null;
  start(id: string, event: PointerEvent<HTMLButtonElement>): void;
  move(event: PointerEvent<HTMLDivElement>): void;
  finish(event: PointerEvent<HTMLDivElement>): void;
  cancel(event: PointerEvent<HTMLDivElement>): void;
}

export function useTaskDrag(
  listRef: RefObject<HTMLDivElement | null>, rows: readonly FlatTaskRow[], moveToTarget: IndentStore['moveToTarget'],
): TaskDrag {
  const session = useRef<DragSession | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);

  function findTarget(sourceId: string, x: number, y: number): DropTarget | null {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-task-id]');
    if (!element || !listRef.current?.contains(element)) return null;
    const row = rows.find(candidate => candidate.node.id === element.dataset.taskId);
    if (!row || row.node.id === sourceId || row.ancestorIds.includes(sourceId)) return null;
    const { top, height } = element.getBoundingClientRect();
    if (!height) return null;
    const fraction = (y - top) / height;
    const position = fraction < 0.28 ? 'before' : fraction > 0.72 ? 'after' : 'inside';
    return { id: row.node.id, position };
  }

  function clear(): void {
    session.current = null;
    setDragId(null);
    setTarget(null);
  }

  return {
    dragId,
    target,
    start(id, event): void {
      if (event.button !== 0 || !event.isPrimary || session.current) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      session.current = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, started: false };
    },
    move(event): void {
      const current = session.current;
      if (!current || event.pointerId !== current.pointerId) return;
      if (!current.started) {
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return;
        current.started = true;
        setDragId(current.id);
      }
      const next = findTarget(current.id, event.clientX, event.clientY);
      setTarget(previous => previous?.id === next?.id && previous?.position === next?.position ? previous : next);
    },
    finish(event): void {
      const current = session.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const drop = current.started ? findTarget(current.id, event.clientX, event.clientY) : null;
      clear();
      if (drop) moveToTarget(current.id, drop.id, drop.position);
    },
    cancel(event): void {
      if (event.pointerId === session.current?.pointerId) clear();
    },
  };
}

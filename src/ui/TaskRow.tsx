import { ChevronRight, GripVertical, Plus, X } from 'lucide-react';
import { motion, useIsPresent } from 'motion/react';
import { useId } from 'react';
import type { PointerEvent, ReactElement, Ref } from 'react';
import type { DropPosition, FlatTaskRow } from '../domain/types.ts';
import type { IndentStore } from '../state/useIndentStore.ts';
import { AnimatedCheckbox } from './AnimatedCheckbox.tsx';
import { SPRING_LAYOUT, SPRING_PILL } from './motion.ts';
import { TaskEditor } from './TaskEditor.tsx';

const INDENT = 22;

interface TaskRowProps {
  ref?: Ref<HTMLDivElement>;
  domId: string;
  row: FlatTaskRow;
  highlightedBranch: ReadonlySet<string>;
  hasPill: boolean;
  store: IndentStore;
  dragging: boolean;
  dropPosition: DropPosition | null;
  focusList(): void;
  onHover(id: string | null): void;
  onGripDown(id: string, event: PointerEvent<HTMLButtonElement>): void;
}

export function TaskRow({
  ref, domId, row, highlightedBranch, hasPill, store, dragging, dropPosition, focusList, onHover, onGripDown,
}: TaskRowProps): ReactElement {
  const { node, depth, hasChildren, completedDescendants, totalDescendants } = row;
  const { id, text, completed, collapsed } = node;
  const selected = store.selectedId === id;
  const present = useIsPresent();
  const editing = present && store.editingId === id;
  const labelId = useId();
  const title = text || 'Untitled task';

  function select(): void {
    focusList();
    store.selectTask(id);
  }

  return (
    <motion.div ref={ref} id={domId} className="task-row" data-task-id={id} role="treeitem"
      data-dragging={dragging || undefined}
      aria-hidden={!present || undefined} inert={!present || undefined}
      aria-labelledby={editing || !text ? undefined : labelId}
      aria-label={editing || !text ? title : undefined} aria-selected={selected}
      aria-expanded={hasChildren ? !collapsed : undefined} aria-level={depth + 1}
      aria-posinset={row.siblingIndex + 1} aria-setsize={row.siblingCount}
      style={{ minWidth: depth * INDENT + 208 }} layout="position" transition={SPRING_LAYOUT}
      initial={{ opacity: 0, y: -6, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }} onClick={select}
      onPointerEnter={() => onHover(id)} onPointerLeave={() => onHover(null)}>
      {hasPill && present && (
        <motion.div aria-hidden="true" layoutId="active-row-pill" transition={SPRING_PILL}
          className={`task-row-pill${selected ? ' is-selected' : ''}`} />
      )}
      <button type="button" className="icon-button task-grip" tabIndex={-1}
        title="Drag task" aria-label={`Drag ${title}`} onPointerDown={event => onGripDown(id, event)}
        onClick={event => event.stopPropagation()}>
        <GripVertical size={13} aria-hidden="true" />
      </button>
      <motion.div className="task-indent" initial={false} animate={{ paddingLeft: depth * INDENT }}
        transition={SPRING_LAYOUT}>
        {row.ancestorIds.map((ancestor, index) => {
          const end = index === depth - 1 && row.siblingIndex + 1 === row.siblingCount
            && (collapsed || !hasChildren);
          return (
            <span key={ancestor} aria-hidden="true" style={{ left: index * INDENT + 10 }}
              className={`task-guide${highlightedBranch.has(ancestor) ? ' is-highlighted' : ''}${end ? ' is-end' : ''}`} />
          );
        })}
        {hasChildren ? (
          <button type="button" className="icon-button task-disclosure" tabIndex={-1}
            title={collapsed ? 'Expand' : 'Collapse'} aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`}
            aria-expanded={!collapsed} onClick={event => {
              event.stopPropagation();
              select();
              store.toggleCollapsed(id);
            }}>
            <motion.span initial={false} animate={{ rotate: collapsed ? 0 : 90 }} transition={SPRING_PILL}>
              <ChevronRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </motion.span>
          </button>
        ) : <span className="task-disclosure" aria-hidden="true" />}
        <AnimatedCheckbox checked={completed} label={`Complete ${title}`} onToggle={() => {
          select();
          store.toggleCompleted(id);
        }} />
        {editing ? <TaskEditor task={node} actions={store} focusList={focusList} /> : (
          <span id={labelId} className={`task-text task-label${completed ? ' is-completed' : ''}`}
            onClick={event => {
              if (!selected) return;
              event.stopPropagation();
              store.startEditing(id);
            }} onDoubleClick={event => {
              event.stopPropagation();
              store.startEditing(id);
            }}>
            <span className="task-label-text">
              {text}
              <motion.span className="task-strike" aria-hidden="true" initial={false}
                animate={{ scaleX: completed ? 1 : 0 }} transition={SPRING_LAYOUT} />
            </span>
          </span>
        )}
        {totalDescendants > 0 && (
          <span className={`task-progress count${completedDescendants === totalDescendants ? ' is-completed' : ''}`}
            aria-label={`${completedDescendants} of ${totalDescendants} subtasks complete`}>
            {completedDescendants}/{totalDescendants}
          </span>
        )}
        <div className="task-actions">
          <button type="button" className="icon-button" tabIndex={-1} title="Add subtask"
            aria-label={`Add subtask to ${title}`} onClick={event => {
              event.stopPropagation();
              store.addChildTask(id);
            }}>
            <Plus size={14} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button task-delete" tabIndex={-1} title="Delete task"
            aria-label={`Delete ${title}`} onClick={event => {
              event.stopPropagation();
              focusList();
              store.deleteTask(id);
            }}>
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </motion.div>
      {dropPosition && present && (
        <motion.div className="task-drop" data-position={dropPosition} aria-hidden="true"
          style={{ left: 18 + depth * INDENT }} layoutId="task-drop-marker"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={SPRING_PILL} />
      )}
    </motion.div>
  );
}

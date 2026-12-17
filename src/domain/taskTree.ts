import type { DropPosition, FlatTaskRow, TaskNode, TaskStats } from './types';

interface TaskOptions {
  id?: string;
  now?: number;
}

interface InsertOptions extends TaskOptions {
  position?: 'top' | 'bottom';
}

interface Location {
  node: TaskNode;
  index: number;
  siblings: readonly TaskNode[];
  parent: Location | null;
}

interface MoveResult {
  tasks: TaskNode[];
  changed: boolean;
}

interface DeleteResult {
  tasks: TaskNode[];
  removed: TaskNode | null;
  removedCount: number;
  nextFocusId: string | null;
}

function locate(tasks: readonly TaskNode[], id: string, parent: Location | null = null): Location | null {
  for (const [index, node] of tasks.entries()) {
    const location: Location = { node, index, siblings: tasks, parent };
    if (node.id === id) return location;
    const child: Location | null = locate(node.children, id, location);
    if (child) return child;
  }
  return null;
}

// Rebuild only the arrays and ancestors on the edited path.
function replace(location: Location, count: number, ...nodes: TaskNode[]): TaskNode[] {
  const siblings: TaskNode[] = location.siblings.slice();
  siblings.splice(location.index, count, ...nodes);
  const parent: Location | null = location.parent;
  return parent ? replace(parent, 1, { ...parent.node, children: siblings }) : siblings;
}

function update(tasks: readonly TaskNode[], id: string, edit: (node: TaskNode) => TaskNode): TaskNode[] {
  const location: Location | null = locate(tasks, id);
  if (!location) return tasks.slice();
  const node: TaskNode = edit(location.node);
  return node === location.node ? tasks.slice() : replace(location, 1, node);
}

export function createTask(text: string, options: TaskOptions = {}): TaskNode {
  return {
    id: options.id ?? crypto.randomUUID(),
    text,
    completed: false,
    collapsed: false,
    createdAt: options.now ?? Date.now(),
    children: [],
  };
}

export function findTask(tasks: readonly TaskNode[], id: string): TaskNode | null {
  return locate(tasks, id)?.node ?? null;
}

export function addRootTask(
  tasks: readonly TaskNode[], text: string, options: InsertOptions = {},
): { tasks: TaskNode[]; createdId: string } {
  const node: TaskNode = createTask(text, options);
  return {
    tasks: options.position === 'bottom' ? [...tasks, node] : [node, ...tasks],
    createdId: node.id,
  };
}

export function addSiblingTask(
  tasks: readonly TaskNode[], afterId: string, text: string, options: TaskOptions = {},
): { tasks: TaskNode[]; createdId: string | null } {
  const location: Location | null = locate(tasks, afterId);
  if (!location) return { tasks: tasks.slice(), createdId: null };
  const node: TaskNode = createTask(text, options);
  return { tasks: replace(location, 1, location.node, node), createdId: node.id };
}

export function addChildTask(
  tasks: readonly TaskNode[], parentId: string, text: string, options: InsertOptions = {},
): { tasks: TaskNode[]; createdId: string | null } {
  const location: Location | null = locate(tasks, parentId);
  if (!location) return { tasks: tasks.slice(), createdId: null };
  const node: TaskNode = createTask(text, options);
  const parent: TaskNode = location.node;
  const children: TaskNode[] = options.position === 'top'
    ? [node, ...parent.children]
    : [...parent.children, node];
  return {
    tasks: replace(location, 1, { ...parent, collapsed: false, children }),
    createdId: node.id,
  };
}

export function renameTask(tasks: readonly TaskNode[], id: string, text: string): TaskNode[] {
  return update(tasks, id, (node: TaskNode): TaskNode => node.text === text ? node : { ...node, text });
}

export function setTaskNote(tasks: readonly TaskNode[], id: string, note: string): TaskNode[] {
  return update(tasks, id, node => (node.note ?? '') === note ? node : { ...node, note });
}

export function toggleTaskCompleted(tasks: readonly TaskNode[], id: string): TaskNode[] {
  return update(tasks, id, (node: TaskNode): TaskNode => ({ ...node, completed: !node.completed }));
}

export function toggleTaskCollapsed(
  tasks: readonly TaskNode[], id: string, collapsed?: boolean,
): TaskNode[] {
  return update(tasks, id, (node: TaskNode): TaskNode => {
    const next: boolean = collapsed ?? !node.collapsed;
    return next === node.collapsed ? node : { ...node, collapsed: next };
  });
}

export function deleteTask(tasks: readonly TaskNode[], id: string, showCompleted = true): DeleteResult {
  const location: Location | null = locate(tasks, id);
  if (!location) return { tasks: tasks.slice(), removed: null, removedCount: 0, nextFocusId: null };

  const rows: FlatTaskRow[] = flattenVisibleTasks(tasks, showCompleted);
  const index: number = rows.findIndex((row: FlatTaskRow): boolean => row.node.id === id);
  const nextRow: FlatTaskRow | undefined = index === 0
    ? rows.find((row: FlatTaskRow, rowIndex: number): boolean => rowIndex > index && row.depth === 0)
    : rows[index - 1];
  return {
    tasks: replace(location, 1),
    removed: location.node,
    removedCount: computeTaskStats([location.node]).total,
    nextFocusId: nextRow?.node.id ?? null,
  };
}

export function indentTask(tasks: readonly TaskNode[], id: string): MoveResult {
  const location: Location | null = locate(tasks, id);
  const previous: TaskNode | undefined = location?.siblings[location.index - 1];
  return previous
    ? moveTaskToTarget(tasks, id, previous.id, 'inside')
    : { tasks: tasks.slice(), changed: false };
}

export function outdentTask(tasks: readonly TaskNode[], id: string): MoveResult {
  const parent: Location | null | undefined = locate(tasks, id)?.parent;
  return parent
    ? moveTaskToTarget(tasks, id, parent.node.id, 'after')
    : { tasks: tasks.slice(), changed: false };
}

export function moveTaskVertical(
  tasks: readonly TaskNode[], id: string, direction: 'up' | 'down',
): MoveResult {
  const location: Location | null = locate(tasks, id);
  const offset: number = direction === 'up' ? -1 : 1;
  const neighbor: TaskNode | undefined = location?.siblings[location.index + offset];
  return neighbor
    ? moveTaskToTarget(tasks, id, neighbor.id, direction === 'up' ? 'before' : 'after')
    : { tasks: tasks.slice(), changed: false };
}

export function moveTaskToTarget(
  tasks: readonly TaskNode[], dragId: string, targetId: string, position: DropPosition,
): MoveResult {
  const source: Location | null = locate(tasks, dragId);
  const target: Location | null = locate(tasks, targetId);
  if (!source || !target) return { tasks: tasks.slice(), changed: false };

  for (let ancestor: Location | null = target; ancestor; ancestor = ancestor.parent) {
    if (ancestor.node === source.node) return { tasks: tasks.slice(), changed: false };
  }

  if (source.siblings === target.siblings && (
    (position === 'before' && source.index + 1 === target.index)
    || (position === 'after' && source.index - 1 === target.index)
  )) {
    return { tasks: tasks.slice(), changed: false };
  }
  if (position === 'inside' && source.parent?.node === target.node
    && source.index === source.siblings.length - 1 && !target.node.collapsed) {
    return { tasks: tasks.slice(), changed: false };
  }

  const remaining: TaskNode[] = replace(source, 1);
  // The target path can shift when the source is removed, even within the same branch.
  const destination: Location | null = locate(remaining, targetId);
  if (!destination) return { tasks: tasks.slice(), changed: false };
  const node: TaskNode = destination.node;
  switch (position) {
    case 'before': return { tasks: replace(destination, 0, source.node), changed: true };
    case 'after': return { tasks: replace(destination, 1, node, source.node), changed: true };
    case 'inside': return {
      tasks: replace(destination, 1, { ...node, collapsed: false, children: [...node.children, source.node] }),
      changed: true,
    };
  }
}

function countTasks(tasks: readonly TaskNode[], descendants?: Map<TaskNode, TaskStats>, draftId?: string): TaskStats {
  let total: number = 0;
  let completed: number = 0;
  for (const node of tasks) {
    if (node.id === draftId) continue;
    const children: TaskStats = countTasks(node.children, descendants, draftId);
    descendants?.set(node, children);
    total += 1 + children.total;
    completed += Number(node.completed) + children.completed;
  }
  return { total, completed, remaining: total - completed };
}

export function flattenVisibleTasks(tasks: readonly TaskNode[], showCompleted: boolean, draftId?: string): FlatTaskRow[] {
  const rows: FlatTaskRow[] = [];
  const descendants: Map<TaskNode, TaskStats> = new Map();
  countTasks(tasks, descendants, draftId);

  function visit(siblings: readonly TaskNode[], ancestorIds: string[], guideColumns: boolean[]): void {
    const visible: readonly TaskNode[] = showCompleted
      ? siblings
      : siblings.filter((node: TaskNode): boolean => !node.completed);
    visible.forEach((node: TaskNode, siblingIndex: number): void => {
      const progress: TaskStats | undefined = descendants.get(node);
      rows.push({
        node,
        depth: ancestorIds.length,
        parentId: ancestorIds.at(-1) ?? null,
        siblingIndex,
        siblingCount: visible.length,
        hasChildren: node.children.length > 0,
        directChildCount: node.children.length,
        totalDescendants: progress?.total ?? 0,
        completedDescendants: progress?.completed ?? 0,
        ancestorIds,
        guideColumns,
      });
      if (!node.collapsed) {
        visit(node.children, [...ancestorIds, node.id], [...guideColumns, siblingIndex + 1 < visible.length]);
      }
    });
  }

  visit(tasks, [], []);
  return rows;
}

export function computeTaskStats(tasks: readonly TaskNode[]): TaskStats {
  return countTasks(tasks);
}

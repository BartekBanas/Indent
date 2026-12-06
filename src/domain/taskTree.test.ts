import { describe, expect, it } from 'vitest';
import {
  addChildTask, addRootTask, addSiblingTask, computeTaskStats, createTask, deleteTask, findTask,
  flattenVisibleTasks, indentTask, moveTaskToTarget, moveTaskVertical, outdentTask, renameTask,
  toggleTaskCollapsed, toggleTaskCompleted,
} from './taskTree.ts';
import type { DropPosition, FlatTaskRow, TaskNode } from './types';

function task(id: string, props: Partial<TaskNode> = {}): TaskNode {
  return { ...createTask(id, { id, now: 1 }), ...props };
}

function ids(tasks: readonly TaskNode[]): string[] {
  return tasks.map((node: TaskNode): string => node.id);
}

describe('task insertion and updates', () => {
  it('creates tasks with injectable identity and creation time', () => {
    expect(createTask('new', { id: 'key', now: 0 })).toEqual({
      id: 'key', text: 'new', createdAt: 0, collapsed: false, completed: false, children: [],
    });
    expect(createTask('').id).not.toBe(createTask('').id);
  });

  it('inserts a root at the top by default or at the bottom on request', () => {
    const root: TaskNode = task('root');
    const top = addRootTask([root], 'top', { id: 'top' });
    const bottom = addRootTask([root], 'bottom', { id: 'bottom', position: 'bottom' });
    expect(top.createdId).toBe('top');
    expect(bottom.createdId).toBe('bottom');
    expect(ids(top.tasks)).toEqual(['top', 'root']);
    expect(ids(bottom.tasks)).toEqual(['root', 'bottom']);
    expect(top.tasks[1]).toBe(root);
  });

  it('inserts siblings beside their anchor at arbitrary depth', () => {
    const leaf: TaskNode = task('leaf');
    const tree: TaskNode[] = [task('root', {
      children: [task('branch', { children: [task('twig', { children: [leaf] })] })],
    })];
    const result = addSiblingTask(tree, 'leaf', 'sibling', { id: 'sibling', now: 5 });
    expect(result.createdId).toBe('sibling');
    expect(ids(findTask(result.tasks, 'twig')?.children ?? [])).toEqual(['leaf', 'sibling']);
    expect(findTask(result.tasks, 'sibling')?.createdAt).toBe(5);
    expect(findTask(result.tasks, 'leaf')).toBe(leaf);
    expect(findTask(tree, 'sibling')).toBeNull();
  });

  it('inserts children at either end and expands the parent', () => {
    const parent: TaskNode = task('parent', { collapsed: true, children: [task('old')] });
    const first = addChildTask([parent], 'parent', 'first', { id: 'first', position: 'top' });
    const last = addChildTask(first.tasks, 'parent', 'last', { id: 'last' });
    expect(first.createdId).toBe('first');
    expect(last.createdId).toBe('last');
    expect(ids(last.tasks[0].children)).toEqual(['first', 'old', 'last']);
    expect(last.tasks[0].collapsed).toBe(false);
    expect(parent.collapsed).toBe(true);
    expect(ids(parent.children)).toEqual(['old']);
  });

  it('leaves the tree intact if the insertion anchor does not exist', () => {
    const tree: TaskNode[] = [task('root')];
    expect(addSiblingTask(tree, 'missing', '')).toEqual({ tasks: tree, createdId: null });
    expect(addChildTask(tree, 'missing', '')).toEqual({ tasks: tree, createdId: null });
  });

  it('updates individual nodes and only copies their ancestry', () => {
    const leaf: TaskNode = task('leaf');
    const sibling: TaskNode = task('sibling');
    const parent: TaskNode = task('parent', { children: [leaf, sibling] });
    const roots: TaskNode[] = [parent, task('other')];
    const renamed: TaskNode[] = renameTask(roots, 'leaf', 'renamed');
    const completed: TaskNode[] = toggleTaskCompleted(renamed, 'leaf');
    const collapsed: TaskNode[] = toggleTaskCollapsed(completed, 'parent');
    expect(findTask(collapsed, 'leaf')).toMatchObject({ text: 'renamed', completed: true });
    expect(collapsed[0].collapsed).toBe(true);
    expect(toggleTaskCollapsed(collapsed, 'parent', false)[0].collapsed).toBe(false);
    expect(roots[0]).toBe(parent);
    expect(collapsed[0].children[1]).toBe(sibling);
    expect(collapsed[1]).toBe(roots[1]);
    expect(leaf.text).toBe('leaf');
    expect(leaf.completed).toBe(false);
  });
});

describe('task movement', () => {
  it('indents a subtree as the last child of the previous sibling and expands it', () => {
    const parent: TaskNode = task('a', { collapsed: true, children: [task('existing')] });
    const moved: TaskNode = task('b', { children: [task('child')] });
    const result = indentTask([parent, moved], 'b');
    expect(result.changed).toBe(true);
    expect(ids(result.tasks)).toEqual(['a']);
    expect(ids(result.tasks[0].children)).toEqual(['existing', 'b']);
    expect(result.tasks[0].collapsed).toBe(false);
    expect(findTask(result.tasks, 'b')).toBe(moved);
  });

  it('outdents immediately after the parent in its own sibling list', () => {
    const moved: TaskNode = task('moved', { children: [task('child')] });
    const tree: TaskNode[] = [task('root', {
      children: [task('parent', { children: [task('first'), moved] }), task('last')],
    })];
    const result = outdentTask(tree, 'moved');
    expect(result.changed).toBe(true);
    expect(ids(result.tasks[0].children)).toEqual(['parent', 'moved', 'last']);
    expect(ids(result.tasks[0].children[0].children)).toEqual(['first']);
    expect(result.tasks[0].children[1]).toBe(moved);
  });

  it('rejects indenting the first sibling or outdenting a root', () => {
    const tree: TaskNode[] = [task('root', { children: [task('first')] })];
    expect(indentTask(tree, 'first')).toEqual({ tasks: tree, changed: false });
    expect(outdentTask(tree, 'root')).toEqual({ tasks: tree, changed: false });
    expect(outdentTask(tree, 'missing')).toEqual({ tasks: tree, changed: false });
  });

  it('swaps vertically with one sibling while retaining the whole subtree', () => {
    const a: TaskNode = task('a');
    const b: TaskNode = task('b', { collapsed: true, children: [task('child')] });
    const tree: TaskNode[] = [task('parent', { children: [a, b, task('c')] })];
    const up = moveTaskVertical(tree, 'b', 'up');
    expect(up.changed).toBe(true);
    expect(ids(up.tasks[0].children)).toEqual(['b', 'a', 'c']);
    expect(up.tasks[0].children[0]).toBe(b);
    expect(moveTaskVertical(up.tasks, 'b', 'up').changed).toBe(false);
    expect(moveTaskVertical(up.tasks, 'b', 'down').tasks).toEqual(tree);
    expect(moveTaskVertical(tree, 'c', 'down').changed).toBe(false);
  });

  it('drops before and after within a sibling list without shifting the destination', () => {
    const tree: TaskNode[] = [task('a'), task('b'), task('c')];
    expect(ids(moveTaskToTarget(tree, 'a', 'c', 'before').tasks)).toEqual(['b', 'a', 'c']);
    expect(ids(moveTaskToTarget(tree, 'a', 'c', 'after').tasks)).toEqual(['b', 'c', 'a']);
    expect(ids(moveTaskToTarget(tree, 'c', 'a', 'before').tasks)).toEqual(['c', 'a', 'b']);
    expect(moveTaskToTarget(tree, 'b', 'a', 'after').changed).toBe(false);
  });

  it('moves across branches and expands an inside drop target', () => {
    const moved: TaskNode = task('moved', { children: [task('child')] });
    const tree: TaskNode[] = [
      task('a', { children: [moved] }),
      task('b', { collapsed: true, children: [task('existing')] }),
    ];
    const nested = moveTaskToTarget(tree, 'moved', 'b', 'inside');
    expect(nested.changed).toBe(true);
    expect(nested.tasks[0].children).toEqual([]);
    expect(nested.tasks[1].collapsed).toBe(false);
    expect(ids(nested.tasks[1].children)).toEqual(['existing', 'moved']);
    expect(nested.tasks[1].children[1]).toBe(moved);
    expect(moveTaskToTarget(nested.tasks, 'moved', 'b', 'inside').changed).toBe(false);
    expect(ids(moveTaskToTarget(tree, 'moved', 'existing', 'before').tasks[1].children))
      .toEqual(['moved', 'existing']);
  });

  it.each<DropPosition>(['before', 'after', 'inside'])('rejects cycles and self drops for %s', (position) => {
    const tree: TaskNode[] = [task('a', { children: [task('b', { children: [task('c')] })] })];
    expect(moveTaskToTarget(tree, 'a', 'c', position)).toEqual({ tasks: tree, changed: false });
    expect(moveTaskToTarget(tree, 'a', 'a', position)).toEqual({ tasks: tree, changed: false });
    expect(moveTaskToTarget(tree, 'b', 'missing', position).changed).toBe(false);
  });
});

describe('task visibility and deletion', () => {
  it('prefers the previous visible row when deleting a subtree', () => {
    const removed: TaskNode = task('branch', {
      children: [task('child', { children: [task('grandchild')] })],
    });
    const tree: TaskNode[] = [task('root', { children: [task('previous'), removed, task('next')] })];
    const result = deleteTask(tree, 'branch');
    expect(result.removed).toBe(removed);
    expect(result.removedCount).toBe(3);
    expect(result.nextFocusId).toBe('previous');
    expect(ids(result.tasks[0].children)).toEqual(['previous', 'next']);
  });

  it('skips removed descendants and filtered rows when choosing the next visible row', () => {
    const root: TaskNode = task('root', { children: [task('removed')] });
    const tree: TaskNode[] = [root, task('completed', { completed: true }), task('next')];
    expect(deleteTask(tree, 'root', false).nextFocusId).toBe('next');
    expect(deleteTask([root], 'root').nextFocusId).toBeNull();
    expect(deleteTask(tree, 'missing')).toEqual({
      tasks: tree, removed: null, removedCount: 0, nextFocusId: null,
    });
  });

  it('does not assign focus when deleting a hidden node', () => {
    const tree: TaskNode[] = [task('root', { collapsed: true, children: [task('hidden')] }), task('other')];
    expect(deleteTask(tree, 'hidden')).toMatchObject({ nextFocusId: null, removedCount: 1 });
  });

  it('flattens in visible order with ancestry, guides, and accurate descendant counts', () => {
    const tree: TaskNode[] = [
      task('a', { children: [
        task('b', { children: [task('c'), task('d', { completed: true })] }),
        task('e', { collapsed: true, children: [task('f', { completed: true })] }),
      ] }),
      task('g', { completed: true, children: [task('h')] }),
    ];
    const rows: FlatTaskRow[] = flattenVisibleTasks(tree, true);
    expect(rows.map((row) => row.node.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'g', 'h']);
    expect(rows[0]).toMatchObject({
      depth: 0, parentId: null, siblingIndex: 0, siblingCount: 2, hasChildren: true,
      directChildCount: 2, totalDescendants: 5, completedDescendants: 2,
    });
    expect(rows[2]).toMatchObject({
      depth: 2, parentId: 'b', ancestorIds: ['a', 'b'], guideColumns: [true, true],
      hasChildren: false, directChildCount: 0, totalDescendants: 0, completedDescendants: 0,
    });
    expect(rows[4]).toMatchObject({ totalDescendants: 1, completedDescendants: 1 });
    const filtered: FlatTaskRow[] = flattenVisibleTasks(tree, false);
    expect(filtered.map((row) => row.node.id)).toEqual(['a', 'b', 'c', 'e']);
    expect(filtered[2]).toMatchObject({ siblingCount: 1, guideColumns: [false, true] });
    expect(filtered[0]).toMatchObject({ completedDescendants: 2 });
    expect(computeTaskStats(tree)).toEqual({ total: 8, completed: 3, remaining: 5 });
    expect(computeTaskStats([])).toEqual({ total: 0, completed: 0, remaining: 0 });
  });
});

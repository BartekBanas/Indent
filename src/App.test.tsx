import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { createMemoryAdapter } from './bridge/memoryAdapter.ts';
import { createTask } from './domain/taskTree.ts';
import type { TaskNode } from './domain/types.ts';

async function mountApp(tasks: TaskNode[] = []) {
  const bridge = createMemoryAdapter();
  await bridge.saveTasks(tasks);
  const user = userEvent.setup();
  render(<App hostBridge={bridge} />);
  const add = screen.getByRole('textbox', { name: 'Add task' });
  await waitFor(() => expect(add).toHaveFocus());
  const tree = screen.getByRole('tree', { name: 'Tasks' });
  return { add, bridge, tree, user };
}

function taskRow(name: string): HTMLElement {
  return screen.getByRole('treeitem', { name });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Indent', () => {
  it('captures root tasks and navigates, indents, collapses, and completes them with the keyboard', async () => {
    const { add, tree, user } = await mountApp();
    await user.type(add, '  Child  {Enter}Parent{Enter}');
    expect(add).toHaveValue('');
    expect(add).toHaveFocus();
    expect(taskRow('Child')).toHaveAttribute('aria-level', '1');

    await user.keyboard('{ArrowDown}{ArrowDown}{Tab}');
    expect(tree).toHaveFocus();
    expect(tree).toHaveAttribute('aria-activedescendant', taskRow('Child').id);
    expect(taskRow('Child')).toHaveAttribute('aria-level', '2');
    expect(taskRow('Parent')).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(taskRow('Parent')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('treeitem', { name: 'Child' })).toBeNull();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(taskRow('Parent')).toHaveAttribute('aria-expanded', 'true');
    expect(taskRow('Child')).toHaveAttribute('aria-selected', 'true');

    await user.keyboard(' ');
    const check = within(taskRow('Child')).getByRole('checkbox');
    expect(check).toBeChecked();
    expect(within(taskRow('Parent')).getByText('1/1')).toBeInTheDocument();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(taskRow('Child')).toHaveAttribute('aria-level', '1');
    expect(taskRow('Parent')).not.toHaveAttribute('aria-expanded');

    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(check).not.toBeChecked();
    await user.keyboard('/');
    expect(add).toHaveFocus();
    expect(add).toHaveValue('');
  });

  it('creates and edits subtasks inline and transfers focus after an empty row is deleted', async () => {
    const { tree, user } = await mountApp([createTask('Outline')]);
    await user.keyboard('{ArrowDown}{F2}');
    const editor = screen.getByRole('textbox', { name: 'Edit task' });
    expect(editor).toHaveFocus();
    await user.type(editor, ' plan{Shift>}{Enter}{/Shift}');

    const childEditor = screen.getByRole('textbox', { name: 'Edit task' });
    expect(childEditor).toHaveFocus();
    expect(childEditor).toHaveValue('');
    expect(taskRow('Outline plan')).toHaveAttribute('aria-expanded', 'true');
    await user.type(childEditor, 'Review{Enter}');
    expect(taskRow('Review')).toHaveAttribute('aria-level', '2');
    expect(screen.getByRole('textbox', { name: 'Edit task' })).toHaveValue('');

    await user.keyboard('{Backspace}');
    expect(tree).toHaveFocus();
    expect(taskRow('Review')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('treeitem', { name: 'Untitled task' })).toBeNull();
  });

  it('restores a deleted subtree through the undo toast and supports keyboard redo', async () => {
    const parent = { ...createTask('Draft'), children: [createTask('Review')] };
    const { user, tree } = await mountApp([parent]);
    await user.keyboard('{ArrowDown}{Delete}');
    expect(screen.getByRole('status')).toHaveTextContent('2 tasks deleted');
    expect(screen.queryByRole('treeitem', { name: 'Draft' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(tree).toHaveFocus();
    expect(taskRow('Draft')).toBeInTheDocument();
    expect(taskRow('Review')).toHaveAttribute('aria-level', '2');

    await user.keyboard('{Control>}{Shift>}{z}{/Shift}{/Control}');
    expect(screen.queryByRole('treeitem', { name: 'Draft' })).toBeNull();
    await user.keyboard('{Control>}z{/Control}');
    expect(taskRow('Review')).toHaveAttribute('aria-level', '2');
  });

  it('applies opacity, theme, and completed visibility from Settings', async () => {
    const { add, user } = await mountApp([{ ...createTask('Filed'), completed: true }]);
    const button = screen.getByRole('button', { name: 'Settings' });
    await user.click(button);
    const settings = within(screen.getByRole('dialog', { name: 'Settings' }));
    const slider = settings.getByRole('slider', { name: 'Opacity' });
    expect(slider).toHaveFocus();
    fireEvent.change(slider, { target: { value: '0.56' } });
    expect(slider).toHaveAttribute('aria-valuetext', '56%');
    const frame = screen.getByRole('main');
    expect(frame.style.getPropertyValue('--surface-opacity')).toBe('0.56');

    await user.click(settings.getByRole('button', { name: 'Light' }));
    expect(frame).toHaveAttribute('data-theme', 'light');
    expect(settings.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(settings.getByRole('switch', { name: 'Completed' }));
    expect(settings.getByRole('switch', { name: 'Completed' })).not.toBeChecked();
    expect(screen.queryByRole('treeitem', { name: 'Filed' })).toBeNull();

    await user.keyboard('{Escape}');
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    await user.click(add);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(add).toHaveFocus();
  });

  it('records shortcut chords, handles OS rejection, and cancels recording before closing Settings', async () => {
    const { bridge, user } = await mountApp();
    const update = vi.spyOn(bridge, 'updateSettings').mockRejectedValueOnce('Shortcut already in use');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = within(screen.getByRole('dialog', { name: 'Settings' }));
    await user.click(settings.getByRole('button', { name: /Change shortcut/ }));
    expect(settings.getByRole('button', { name: 'Press keys...' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(settings.getByRole('button', { name: /Change shortcut/ })).toHaveFocus();

    await user.click(settings.getByRole('button', { name: /Change shortcut/ }));
    await user.keyboard('{Control>}{Shift>}{ArrowUp}{/Shift}{/Control}');
    expect(await settings.findByRole('alert')).toHaveTextContent('Shortcut already in use');
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ shortcut: 'Ctrl+Shift+Up' }));

    await user.click(settings.getByRole('button', { name: /Change shortcut/ }));
    await user.keyboard('{Control>}k{/Control}');
    expect(await settings.findByRole('button', { name: 'Change shortcut, Ctrl+K' })).toBeInTheDocument();
    expect(settings.queryByRole('alert')).toBeNull();
  });

  it('refocuses Quick Add when summoned and clears its draft before hiding', async () => {
    const { add, bridge, tree, user } = await mountApp([createTask('Today')]);
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    await user.keyboard('{ArrowDown}');
    expect(tree).toHaveFocus();
    act(() => bridge.emitWindowShown());
    expect(add).toHaveFocus();

    await user.type(add, 'Draft{Escape}');
    expect(add).toHaveValue('');
    expect(hide).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(hide).toHaveBeenCalledTimes(1));
  });

  it('starts a pointer move at five pixels and ignores descendant drop targets', async () => {
    const branch = { ...createTask('Branch'), children: [createTask('Leaf')] };
    const { tree } = await mountApp([branch, createTask('Target')]);
    const grip = within(taskRow('Branch')).getByRole('button', { name: 'Drag Branch' });
    const destination = taskRow('Target');
    const rect = new DOMRect(0, 40, 260, 40);
    vi.spyOn(destination, 'getBoundingClientRect').mockReturnValue(rect);
    const hit = vi.fn<() => HTMLElement>().mockReturnValue(destination);
    const previousHit = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    Object.defineProperty(document, 'elementFromPoint', { value: hit, configurable: true });
    Object.defineProperty(grip, 'setPointerCapture', { value: vi.fn(), configurable: true });
    const pointer = { pointerId: 1, isPrimary: true, clientX: 10 };

    try {
      fireEvent.pointerDown(grip, { ...pointer, clientY: 10 });
      fireEvent.pointerMove(grip, { ...pointer, clientY: 14 });
      expect(hit).not.toHaveBeenCalled();

      hit.mockReturnValue(taskRow('Leaf'));
      fireEvent.pointerMove(grip, { ...pointer, clientY: 15 });
      expect(taskRow('Branch')).toHaveAttribute('data-dragging', 'true');
      expect(tree.querySelector('.task-drop')).toBeNull();

      hit.mockReturnValue(destination);
      fireEvent.pointerMove(grip, { ...pointer, clientY: 43 });
      expect(destination.querySelector('.task-drop')).toHaveAttribute('data-position', 'before');
      fireEvent.pointerMove(grip, { ...pointer, clientY: 76 });
      expect(destination.querySelector('.task-drop')).toHaveAttribute('data-position', 'after');
      fireEvent.pointerMove(grip, { ...pointer, clientY: 60 });
      expect(destination.querySelector('.task-drop')).toHaveAttribute('data-position', 'inside');
      fireEvent.pointerUp(grip, { ...pointer, clientY: 60 });

      expect(taskRow('Branch')).toHaveAttribute('aria-level', '2');
      expect(taskRow('Leaf')).toHaveAttribute('aria-level', '3');
      expect(tree.querySelector('.task-drop')).toBeNull();
    } finally {
      if (previousHit) Object.defineProperty(document, 'elementFromPoint', previousHit);
      else Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });
});

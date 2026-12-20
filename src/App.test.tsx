import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { createMemoryAdapter } from './bridge/memoryAdapter.ts';
import { createTask } from './domain/taskTree.ts';
import { DEFAULT_SETTINGS } from './domain/types.ts';
import type { TaskNode } from './domain/types.ts';

async function mountApp(tasks: TaskNode[] = [], bridge = createMemoryAdapter()) {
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

    expect(fireEvent.keyDown(tree, { key: ' ', cancelable: true })).toBe(false);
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

  it('animates blank drafts away on blur without adding an undo entry or stealing focus', async () => {
    const { add, user } = await mountApp([createTask('Outline')]);
    await user.click(screen.getByRole('button', { name: 'Add subtask to Outline' }));
    const draft = taskRow('Untitled task');
    await user.keyboard('   ');
    await user.click(add);
    expect(add).toHaveFocus();
    expect(draft).toHaveAttribute('aria-hidden', 'true');
    expect(draft).toHaveAttribute('inert');
    await waitFor(() => expect(draft).not.toBeInTheDocument());
    expect(taskRow('Outline')).not.toHaveAttribute('aria-expanded');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each(['{Escape}', '{Enter}', '{Shift>}{Enter}{/Shift}', '{Control>}{Enter}{/Control}', '{Backspace}'])(
    'dismisses a whitespace-only sibling on %s and restores the original selection', async keys => {
      const { tree, user } = await mountApp([createTask('Outline')]);
      await user.keyboard('{ArrowDown}{F2}{Enter}   ');
      expect(screen.getByRole('textbox', { name: 'Edit task' })).toHaveFocus();
      await user.keyboard(keys);
      expect(tree).toHaveFocus();
      expect(taskRow('Outline')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getAllByRole('treeitem')).toHaveLength(1);
      expect(screen.queryByRole('status')).toBeNull();
    },
  );

  it('preserves an existing task and its note when the edited name is blank', async () => {
    const { user } = await mountApp([{ ...createTask('Outline'), note: 'Keep me' }]);
    await user.keyboard('{ArrowDown}{F2}');
    await user.clear(screen.getByRole('textbox', { name: 'Edit task' }));
    await user.keyboard('  {Enter}n');
    expect(screen.getByRole('textbox', { name: 'Note for Outline' })).toHaveValue('Keep me');
  });

  it('keeps focus through inline indentation and cancels unsaved text on Escape', async () => {
    const { add, tree, user } = await mountApp([createTask('Parent'), createTask('Child')]);
    await user.type(add, 'Quick Add draft{ArrowDown}{ArrowDown}{F2}');
    const editor = screen.getByRole('textbox', { name: 'Edit task' });

    await user.type(editor, ' task');
    expect(fireEvent.keyDown(editor, { key: 'Tab', cancelable: true })).toBe(false);
    expect(taskRow('Child task')).toHaveAttribute('aria-level', '2');
    expect(editor).toHaveFocus();
    expect(fireEvent.keyDown(editor, { key: 'Tab', shiftKey: true, cancelable: true })).toBe(false);
    expect(taskRow('Child task')).toHaveAttribute('aria-level', '1');
    expect(editor).toHaveFocus();

    await user.type(editor, ' discarded{Escape}');
    expect(tree).toHaveFocus();
    expect(taskRow('Child task')).toBeInTheDocument();
    expect(add).toHaveValue('Quick Add draft');
    await user.keyboard('{Escape}');
    expect(add).toHaveValue('');
    expect(tree).toHaveFocus();
  });

  it('autosaves separate multiline notes for tasks and subtasks, even when hidden mid-edit', async () => {
    const parent = { ...createTask('Outline'), children: [createTask('Review')] };
    const { user, tree, bridge } = await mountApp([parent]);
    await user.click(screen.getByRole('button', { name: 'Add note for Outline' }));
    expect(screen.getByRole('textbox', { name: 'Note for Outline' })).toHaveFocus();
    await user.keyboard('Plan{Enter}  Details{Control>}{Enter}{/Control}');
    expect(tree).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Edit note for Outline' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(taskRow('Outline')).getByRole('checkbox')).not.toBeChecked();

    await user.keyboard('{ArrowDown}n');
    const childNote = screen.getByRole('textbox', { name: 'Note for Review' });
    expect(childNote).toHaveFocus();
    expect(childNote).toHaveValue('');
    await user.keyboard('Check dates');
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    act(() => bridge.emitWindowHideRequested());
    await waitFor(() => expect(hide).toHaveBeenCalledOnce());
    expect((await bridge.loadState()).tasks).toEqual([{
      ...parent, note: 'Plan\n  Details', children: [{ ...parent.children[0], note: 'Check dates' }],
    }]);

    cleanup();
    render(<App hostBridge={bridge} />);
    await user.click(await screen.findByRole('button', { name: 'Edit note for Review' }));
    expect(screen.getByRole('textbox', { name: 'Note for Review' })).toHaveValue('Check dates');
    await user.click(screen.getByRole('button', { name: 'Edit note for Outline' }));
    expect(screen.queryByRole('textbox', { name: 'Note for Review' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Note for Outline' })).toHaveValue('Plan\n  Details');
  });

  it('keeps native text undo inside notes and groups note changes for task undo and redo', async () => {
    const { tree, user } = await mountApp([createTask('Draft')]);
    await user.keyboard('{ArrowDown}nFirst draft');
    const note = screen.getByRole('textbox', { name: 'Note for Draft' });
    expect(fireEvent.keyDown(note, { key: 'z', ctrlKey: true, cancelable: true })).toBe(true);
    await user.keyboard('{Escape}');
    expect(tree).toHaveFocus();
    await user.keyboard('{Control>}z{/Control}');
    expect(screen.getByRole('button', { name: 'Add note for Draft' })).toBeInTheDocument();
    await user.keyboard('{Control>}y{/Control}n');
    const restored = screen.getByRole('textbox', { name: 'Note for Draft' });
    expect(restored).toHaveValue('First draft');
    await user.clear(restored);
    await user.click(screen.getByRole('button', { name: 'Close note for Draft' }));
    expect(screen.getByRole('button', { name: 'Add note for Draft' })).toBeInTheDocument();
    await user.keyboard('{Control>}z{/Control}n');
    expect(screen.getByRole('textbox', { name: 'Note for Draft' })).toHaveValue('First draft');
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

  it('does not keep a row hovered after its hovered task is removed and restored', async () => {
    const { user } = await mountApp([createTask('Draft'), createTask('Other')]);
    await user.hover(taskRow('Draft'));
    expect(taskRow('Draft').querySelector('.task-row-pill')).not.toBeNull();
    await user.keyboard('{ArrowDown}{Delete}');
    expect(screen.queryByRole('treeitem', { name: 'Draft' })).toBeNull();

    await user.keyboard('{Control>}z{/Control}');
    expect(taskRow('Draft')).toBeInTheDocument();
    expect(taskRow('Draft').querySelector('.task-row-pill')).toBeNull();
  });

  it('shows the full name on hover only when the task label is clipped', async () => {
    const longName = 'A task name that is far too long for the outliner width';
    const { user } = await mountApp([createTask(longName), createTask('Short')]);
    const longLabel = taskRow(longName).querySelector<HTMLElement>('.task-label');
    const shortLabel = taskRow('Short').querySelector<HTMLElement>('.task-label');
    if (!longLabel || !shortLabel) throw new Error('Task labels not rendered');
    Object.defineProperty(longLabel, 'scrollWidth', { configurable: true, value: 400 });
    Object.defineProperty(longLabel, 'clientWidth', { configurable: true, value: 200 });

    const popup = () => document.querySelector<HTMLElement>('.task-name-popup');

    await user.hover(shortLabel);
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(popup()).toBeNull();

    await user.hover(longLabel);
    await waitFor(() => expect(popup()).toHaveTextContent(longName));
    expect(longLabel).not.toHaveAttribute('title');

    await user.unhover(longLabel);
    await waitFor(() => expect(popup()).toBeNull());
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

  it('zooms from Settings and resets when the percentage is clicked', async () => {
    const { bridge, user } = await mountApp();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const slider = screen.getByRole('slider', { name: 'Zoom' });
    const frame = screen.getByRole('main');
    expect(slider).toHaveAttribute('aria-valuetext', '100%');
    expect(frame.style.zoom).toBe('1');

    fireEvent.change(slider, { target: { value: '1.15' } });
    expect(slider).toHaveAttribute('aria-valuetext', '115%');
    expect(frame.style.zoom).toBe('1.15');
    await waitFor(async () => expect((await bridge.loadState()).settings.zoom).toBe(1.15));

    await user.click(screen.getByTitle('Reset zoom'));
    expect(slider).toHaveAttribute('aria-valuetext', '100%');
    expect(frame.style.zoom).toBe('1');
    await waitFor(async () => expect((await bridge.loadState()).settings.zoom).toBe(1));
  });

  it.each([
    { increase: { key: '=' }, decrease: { key: '-' }, reset: { key: '0' } },
    { increase: { key: '+', shiftKey: true }, decrease: { key: '_', shiftKey: true }, reset: { key: '0' } },
    { increase: { code: 'NumpadAdd' }, decrease: { code: 'NumpadSubtract' }, reset: { code: 'Numpad0' } },
  ])('handles zoom keys $increase and $decrease and prevents browser zoom', async ({ increase, decrease, reset }) => {
    const { add } = await mountApp();
    const frame = screen.getByRole('main');
    const chord = { ctrlKey: true, cancelable: true };

    expect(fireEvent.keyDown(add, { ...chord, ...increase })).toBe(false);
    expect(frame.style.zoom).toBe('1.1');
    expect(fireEvent.keyDown(add, { ...chord, ...increase })).toBe(false);
    expect(frame.style.zoom).toBe('1.2');
    expect(fireEvent.keyDown(add, { ...chord, ...decrease })).toBe(false);
    expect(frame.style.zoom).toBe('1.1');
    expect(fireEvent.keyDown(add, { ...chord, ...reset })).toBe(false);
    expect(frame.style.zoom).toBe('1');
  });

  it('changes zoom by five percentage points on Ctrl+wheel and leaves ordinary wheel events alone', async () => {
    const { tree } = await mountApp();
    const frame = screen.getByRole('main');

    expect(fireEvent.wheel(tree, { deltaY: -120, cancelable: true })).toBe(true);
    expect(frame.style.zoom).toBe('1');
    expect(fireEvent.wheel(tree, { ctrlKey: true, deltaY: -120, cancelable: true })).toBe(false);
    expect(frame.style.zoom).toBe('1.05');
    expect(fireEvent.wheel(tree, { ctrlKey: true, deltaY: 120, cancelable: true })).toBe(false);
    expect(frame.style.zoom).toBe('1');
  });

  it('shows saved native zoom without applying CSS zoom', async () => {
    const bridge = { ...createMemoryAdapter(), isNative: true };
    await bridge.updateSettings({ ...DEFAULT_SETTINGS, zoom: 1.25 });
    const { user } = await mountApp([], bridge);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const slider = screen.getByRole('slider', { name: 'Zoom' });
    expect(slider).toHaveAttribute('aria-valuetext', '125%');

    fireEvent.change(slider, { target: { value: '1.35' } });
    expect(slider).toHaveAttribute('aria-valuetext', '135%');
    expect(screen.getByRole('main').style.zoom).toBe('');
    await waitFor(async () => expect((await bridge.loadState()).settings.zoom).toBe(1.35));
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
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ shortcut: 'Ctrl+Shift+ArrowUp' }));

    await user.click(settings.getByRole('button', { name: /Change shortcut/ }));
    await user.keyboard('{Control>}k{/Control}');
    expect(await settings.findByRole('button', { name: 'Change shortcut, Ctrl+K' })).toBeInTheDocument();
    expect(settings.queryByRole('alert')).toBeNull();
  });

  it('replays the reveal after hiding and focuses the same Quick Add input immediately', async () => {
    const { add, bridge, tree, user } = await mountApp([createTask('Today')]);
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    const frame = screen.getByRole('main');
    await waitFor(() => expect(frame.style.opacity).toBe('1'));

    await user.type(add, 'Draft{ArrowDown}');
    expect(tree).toHaveFocus();
    act(() => bridge.emitWindowHideRequested());
    await waitFor(() => expect(hide).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(frame.style.opacity).toBe('0'));

    act(() => bridge.emitWindowShown());
    expect(add).toHaveFocus();
    expect(add).toHaveValue('Draft');
    expect(frame.style.opacity).toBe('0');
    await waitFor(() => {
      expect(frame.style.opacity).toBe('1');
      expect(frame.style.transform).toBe('none');
    });
  });

  it('closes Settings before clearing a Quick Add draft and hides only after both are clear', async () => {
    const { add, bridge, user } = await mountApp([createTask('Today')]);
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    await user.type(add, 'Draft');
    const settings = screen.getByRole('button', { name: 'Settings' });
    await user.click(settings);
    await user.keyboard('{Escape}');
    expect(settings).toHaveFocus();
    expect(settings).toHaveAttribute('aria-expanded', 'false');
    expect(add).toHaveValue('Draft');

    await user.keyboard('{Escape}');
    expect(add).toHaveValue('');
    expect(hide).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(hide).toHaveBeenCalledTimes(1));
  });

  it('leaves completed rows settled on load and bursts only after a new check', async () => {
    const { tree, user } = await mountApp([{ ...createTask('Done'), completed: true }, createTask('Open')]);
    expect(tree.querySelector('.check-particle')).toBeNull();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown} ');
    expect(taskRow('Open').querySelectorAll('.check-particle')).toHaveLength(6);
  });

  it('routes resize handles and titlebar dragging to their own native commands', async () => {
    const { bridge, user } = await mountApp();
    const resize = vi.spyOn(bridge, 'startResizeDragging');
    const move = vi.spyOn(bridge, 'startDragging');
    const frame = screen.getByRole('main');
    const handles = frame.querySelectorAll<HTMLElement>('.resize-handle');
    expect(handles).toHaveLength(8);
    for (const handle of handles) {
      fireEvent.pointerDown(handle, { button: 2 });
      expect(resize).not.toHaveBeenCalled();
      fireEvent.pointerDown(handle, { button: 0 });
      expect(resize).toHaveBeenCalledExactlyOnceWith(handle.dataset.side);
      resize.mockClear();
    }

    const settings = screen.getByRole('button', { name: 'Settings' });
    await user.click(settings);
    expect(settings).toHaveAttribute('aria-expanded', 'true');
    expect(move).not.toHaveBeenCalled();
    const header = frame.querySelector('header');
    expect(header).not.toBeNull();
    if (header) fireEvent.pointerDown(header, { button: 0 });
    expect(move).toHaveBeenCalledTimes(1);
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
    const release = vi.fn();
    Object.defineProperties(grip, {
      setPointerCapture: { value: vi.fn() },
      hasPointerCapture: { value: () => true },
      releasePointerCapture: { value: release },
    });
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

      for (const cancel of [
        () => fireEvent.pointerCancel(grip, pointer),
        () => fireEvent.blur(window),
        () => fireEvent.lostPointerCapture(grip, pointer),
      ]) {
        cancel();
        expect(taskRow('Branch')).not.toHaveAttribute('data-dragging');
        expect(tree.querySelector('.task-drop')).toBeNull();
        fireEvent.pointerUp(grip, { ...pointer, clientY: 60 });
        expect(taskRow('Branch')).toHaveAttribute('aria-level', '1');
        fireEvent.pointerDown(grip, { ...pointer, clientY: 10 });
        fireEvent.pointerMove(grip, { ...pointer, clientY: 60 });
        expect(taskRow('Branch')).toHaveAttribute('data-dragging', 'true');
      }

      fireEvent.pointerUp(grip, { ...pointer, clientY: 60 });

      expect(release).toHaveBeenCalledTimes(4);
      expect(taskRow('Branch')).toHaveAttribute('aria-level', '2');
      expect(taskRow('Leaf')).toHaveAttribute('aria-level', '3');
      expect(tree.querySelector('.task-drop')).toBeNull();
    } finally {
      if (previousHit) Object.defineProperty(document, 'elementFromPoint', previousHit);
      else Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });
});

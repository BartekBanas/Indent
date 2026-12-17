import { act, cleanup, renderHook } from '@testing-library/react';
import type { RenderHookResult } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../bridge/memoryAdapter.ts';
import type { MemoryAdapter } from '../bridge/memoryAdapter.ts';
import { createTask } from '../domain/taskTree.ts';
import { DEFAULT_SETTINGS } from '../domain/types.ts';
import type { AppData, TaskNode } from '../domain/types.ts';
import { useIndentStore } from './useIndentStore.ts';
import type { IndentStore } from './useIndentStore.ts';
import { useWindowMotion } from './useWindowMotion.ts';

interface Gate {
  promise: Promise<void>;
  open(): void;
}

function gate(): Gate {
  let open: () => void = (): void => {};
  const promise: Promise<void> = new Promise((resolve) => { open = resolve; });
  return { promise, open };
}

function task(id: string, props: Partial<TaskNode> = {}): TaskNode {
  return { ...createTask(id, { id, now: 1 }), ...props };
}

async function mountStore(bridge: MemoryAdapter): Promise<RenderHookResult<IndentStore, void>> {
  const hook = renderHook<IndentStore, void>(() => useIndentStore(bridge));
  await act(async () => {});
  expect(hook.result.current.loaded).toBe(true);
  return hook;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  cleanup();
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('useIndentStore', () => {
  it('hydrates tasks and settings and derives rows and stats without saving', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const done: TaskNode = task('done', { completed: true });
    const root: TaskNode = task('root', { children: [done] });
    await bridge.saveTasks([root]);
    await bridge.updateSettings({ ...DEFAULT_SETTINGS, theme: 'light', showCompleted: false });
    const save = vi.spyOn(bridge, 'saveTasks');
    const { result } = renderHook(() => useIndentStore(bridge));
    expect(result.current.loaded).toBe(false);
    await act(async () => {});

    expect(result.current.loaded).toBe(true);
    expect(result.current.tasks).toEqual([root]);
    expect(result.current.stats).toEqual({ total: 2, completed: 1, remaining: 1 });
    expect(result.current.visibleRows.map((row) => row.node.id)).toEqual(['root']);
    expect(result.current.settings).toMatchObject({ theme: 'light', showCompleted: false });
    expect(result.current.canUndo).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it('retains the tray settings event when hydration finishes with an older snapshot', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const load: Gate = gate();
    const snapshot: AppData = await bridge.loadState();
    vi.spyOn(bridge, 'loadState').mockImplementation(async (): Promise<AppData> => {
      await load.promise;
      return snapshot;
    });
    const { result } = renderHook(() => useIndentStore(bridge));
    await act(async () => {});
    await act(async () => {
      bridge.emitSettingsChanged({ ...DEFAULT_SETTINGS, alwaysOnTop: true });
      load.open();
    });
    expect(result.current.loaded).toBe(true);
    expect(result.current.settings.alwaysOnTop).toBe(true);
  });

  it('inserts, indents, outdents, and restores a deleted subtree through the undo toast', async () => {
    const { result } = await mountStore(createMemoryAdapter());
    act(() => {
      const store: IndentStore = result.current;
      const parent: string | null = store.addRootTask('parent');
      if (!parent) throw new Error('Parent was not added');
      const child: string | null = store.addSiblingTask(parent, 'child');
      if (!child) throw new Error('Sibling was not added');
      store.indentTask(child);
    });
    const parent: TaskNode = result.current.tasks[0];
    const child: TaskNode = parent.children[0];
    expect(result.current.tasks).toHaveLength(1);
    expect(child.text).toBe('child');
    expect(result.current.selectedId).toBe(child.id);

    act(() => result.current.outdentTask(child.id));
    expect(result.current.tasks.map((node) => node.id)).toEqual([parent.id, child.id]);
    act(() => {
      result.current.indentTask(child.id);
      result.current.deleteTask(parent.id);
    });
    expect(result.current.tasks).toEqual([]);
    expect(result.current.selectedId).toBeNull();
    expect(result.current.undoToast).toEqual({ id: 1, message: '2 tasks deleted' });
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.tasks).toEqual([parent]);
    expect(result.current.undoToast).toBeNull();
    expect(result.current.canRedo).toBe(true);
    act(() => result.current.redo());
    expect(result.current.tasks).toEqual([]);
  });

  it('opens blank children for editing and navigates only visible rows', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    await bridge.saveTasks([task('root', { collapsed: true }), task('next')]);
    const { result } = await mountStore(bridge);
    act(() => { result.current.addChildTask('root'); });
    const child: TaskNode = result.current.visibleRows[1].node;
    expect(result.current.editingId).toBe(child.id);
    expect(result.current.selectedId).toBe(child.id);
    expect(result.current.tasks[0].children).toEqual([]);
    expect(result.current.visibleRows[0].totalDescendants).toBe(0);

    act(() => {
      result.current.renameTask(child.id, 'edited');
      result.current.stopEditing(child.id);
      result.current.selectRelative(1);
    });
    expect(result.current.selectedId).toBe('next');
    expect(result.current.editingId).toBeNull();
    expect(result.current.tasks[0].children[0].text).toBe('edited');

    act(() => result.current.toggleCollapsed('root', true));
    act(() => result.current.selectRelative(-1));
    expect(result.current.selectedId).toBe('root');
    act(() => result.current.startEditing(child.id));
    expect(result.current.editingId).toBeNull();
  });

  it('keeps empty names and abandoned drafts out of counts, history and storage', async () => {
    const bridge = createMemoryAdapter();
    const root = task('root', { collapsed: true, children: [task('existing')] });
    await bridge.saveTasks([root]);
    const save = vi.spyOn(bridge, 'saveTasks');
    const { result } = await mountStore(bridge);
    act(() => {
      expect(result.current.addRootTask('  ')).toBeNull();
      expect(result.current.addChildTask('root', '')).toBeNull();
      expect(result.current.addSiblingTask('root', '  ')).toBeNull();
      result.current.renameTask('root', ' ');
      result.current.addChildTask('root');
    });
    expect(result.current.stats.total).toBe(2);
    expect(result.current.visibleRows[0].totalDescendants).toBe(1);
    const id = result.current.visibleRows[2].node.id;
    act(() => result.current.outdentTask(id));
    expect(result.current.visibleRows[2].depth).toBe(0);
    await result.current.flushPendingSaves();
    act(() => result.current.stopEditing(id));
    expect(result.current.tasks).toEqual([root]);
    expect(result.current.visibleRows).toHaveLength(1);
    expect(result.current.selectedId).toBe('root');
    expect(result.current.canUndo).toBe(false);
    expect(result.current.undoToast).toBeNull();
    await vi.runOnlyPendingTimersAsync();
    expect(save).not.toHaveBeenCalled();
  });

  it('commits a positioned draft with its name in one undo step', async () => {
    const bridge = createMemoryAdapter();
    await bridge.saveTasks([task('root')]);
    const { result } = await mountStore(bridge);
    act(() => {
      const id = result.current.addSiblingTask('root')!;
      result.current.indentTask(id);
      result.current.renameTask(id, '  Review  ');
      result.current.stopEditing(id);
    });
    expect(result.current.tasks[0].children[0].text).toBe('Review');
    act(() => result.current.undo());
    expect(result.current.tasks).toEqual([task('root')]);
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.redo());
    expect(result.current.tasks[0].children[0].text).toBe('Review');
  });

  it('ignores a stop from an editor that has already been replaced', async () => {
    const bridge = createMemoryAdapter();
    await bridge.saveTasks([task('first'), task('second')]);
    const { result } = await mountStore(bridge);
    act(() => {
      result.current.startEditing('first');
      result.current.startEditing('second');
      result.current.stopEditing('first');
    });
    expect(result.current.editingId).toBe('second');
  });

  it('debounces task writes to the newest tree and flushes before the next timer', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const save = vi.spyOn(bridge, 'saveTasks');
    const { result } = await mountStore(bridge);

    act(() => { result.current.addRootTask('first'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    act(() => { result.current.addRootTask('second'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(save).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(save).toHaveBeenCalledExactlyOnceWith(result.current.tasks);

    await act(async () => {
      result.current.addRootTask('flush now');
      await result.current.flushPendingSaves();
    });
    const data: AppData = await bridge.loadState();
    expect(data.tasks.map((node) => node.text)).toEqual(['flush now', 'second', 'first']);
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('flushes new tasks after the in-flight write so an older tree cannot win', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const originalSave: MemoryAdapter['saveTasks'] = bridge.saveTasks;
    const firstWrite: Gate = gate();
    const save = vi.spyOn(bridge, 'saveTasks').mockImplementationOnce(async (tasks: TaskNode[]) => {
      await firstWrite.promise;
      await originalSave(tasks);
    });
    const { result } = await mountStore(bridge);

    act(() => { result.current.addRootTask('first'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(save).toHaveBeenCalledTimes(1);

    act(() => { result.current.addRootTask('newest'); });
    const flush: Promise<void> = result.current.flushPendingSaves();
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => {
      firstWrite.open();
      await flush;
    });
    expect(save).toHaveBeenCalledTimes(2);
    expect((await bridge.loadState()).tasks).toEqual(result.current.tasks);
  });

  it('keeps unsaved task edits available for a retry when a flush fails', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    vi.spyOn(bridge, 'saveTasks').mockRejectedValueOnce('Disk unavailable');
    const { result } = await mountStore(bridge);

    act(() => { result.current.addRootTask('retry'); });
    await expect(result.current.flushPendingSaves()).rejects.toBe('Disk unavailable');
    expect((await bridge.loadState()).tasks).toEqual([]);
    await result.current.flushPendingSaves();
    expect((await bridge.loadState()).tasks).toEqual(result.current.tasks);
  });

  it('applies opacity immediately and debounces the latest value for 80 ms', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const update = vi.spyOn(bridge, 'updateSettings');
    const { result } = await mountStore(bridge);

    act(() => result.current.setOpacity(0.7));
    expect(result.current.settings.opacity).toBe(0.7);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    act(() => result.current.setOpacity(0.6));
    expect(result.current.settings.opacity).toBe(0.6);
    await act(async () => { await vi.advanceTimersByTimeAsync(79); });
    expect(update).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(update).toHaveBeenCalledExactlyOnceWith({ ...DEFAULT_SETTINGS, opacity: 0.6 });

    await act(async () => {
      result.current.setOpacity(0.5);
      await result.current.flushPendingSaves();
    });
    expect((await bridge.loadState()).settings.opacity).toBe(0.5);
  });

  it('applies zoom immediately and saves the latest zoom and opacity together', async () => {
    const bridge = createMemoryAdapter({ persistToStorage: true });
    const update = vi.spyOn(bridge, 'updateSettings');
    const { result } = await mountStore(bridge);

    act(() => result.current.setZoom(1.234));
    expect(result.current.settings.zoom).toBe(1.23);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    act(() => {
      result.current.setOpacity(0.65);
      result.current.setZoom(1.1 + 0.15);
    });
    expect(result.current.settings).toMatchObject({ opacity: 0.65, zoom: 1.25 });
    await act(async () => { await vi.advanceTimersByTimeAsync(79); });
    expect(update).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(update).toHaveBeenCalledExactlyOnceWith({ ...DEFAULT_SETTINGS, opacity: 0.65, zoom: 1.25 });

    const restored = await mountStore(createMemoryAdapter({ persistToStorage: true }));
    expect(restored.result.current.settings.zoom).toBe(1.25);
  });

  it('clamps zoom steps and uses the default for a non-finite value', async () => {
    const { result } = await mountStore(createMemoryAdapter());
    act(() => result.current.setZoom(0.25));
    expect(result.current.settings.zoom).toBe(0.75);
    act(() => result.current.stepZoom(-0.1));
    expect(result.current.settings.zoom).toBe(0.75);
    act(() => result.current.stepZoom(0.1));
    expect(result.current.settings.zoom).toBe(0.85);
    act(() => result.current.setZoom(2));
    expect(result.current.settings.zoom).toBe(1.5);
    act(() => result.current.setZoom(Number.NaN));
    expect(result.current.settings.zoom).toBe(1);
  });

  it('restores saved zoom after a rejected save and allows another change', async () => {
    const bridge = createMemoryAdapter();
    vi.spyOn(bridge, 'updateSettings').mockRejectedValueOnce('Disk unavailable');
    const { result } = await mountStore(bridge);

    await act(async () => {
      result.current.setZoom(1.1);
      await expect(result.current.flushPendingSaves()).rejects.toBe('Disk unavailable');
    });
    expect(result.current.settings.zoom).toBe(1);

    await act(async () => {
      result.current.setZoom(1.15);
      await result.current.flushPendingSaves();
    });
    expect((await bridge.loadState()).settings.zoom).toBe(1.15);
  });

  it('syncs a tray pin change while opacity and zoom are pending', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const { result } = await mountStore(bridge);
    act(() => {
      result.current.setOpacity(0.55);
      result.current.setZoom(1.45);
    });
    act(() => bridge.emitSettingsChanged({ ...DEFAULT_SETTINGS, alwaysOnTop: true }));
    expect(result.current.settings).toMatchObject({ opacity: 0.55, zoom: 1.45, alwaysOnTop: true });

    await act(async () => { await result.current.flushPendingSaves(); });
    expect((await bridge.loadState()).settings).toMatchObject({ opacity: 0.55, zoom: 1.45, alwaysOnTop: true });
    await act(async () => { await result.current.toggleAlwaysOnTop(); });
    expect(result.current.settings).toMatchObject({ opacity: 0.55, zoom: 1.45, alwaysOnTop: false });
  });

  it('updates the theme and the completed filter without creating task undo entries', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    await bridge.saveTasks([task('done', { completed: true })]);
    const { result } = await mountStore(bridge);
    await act(async () => {
      result.current.setTheme('system');
      result.current.setShowCompleted(false);
      await result.current.flushPendingSaves();
    });
    expect(result.current.settings).toMatchObject({ theme: 'system', showCompleted: false });
    expect(result.current.visibleRows).toEqual([]);
    expect(result.current.stats).toEqual({ total: 1, completed: 1, remaining: 0 });
    expect(result.current.canUndo).toBe(false);
    expect((await bridge.loadState()).settings).toEqual(result.current.settings);
  });

  it('saves the launch at startup mode', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const { result } = await mountStore(bridge);
    await act(async () => {
      result.current.setStartup('minimized');
      await result.current.flushPendingSaves();
    });
    expect(result.current.settings.startup).toBe('minimized');
    expect((await bridge.loadState()).settings.startup).toBe('minimized');
  });

  it('preserves the working shortcut after rejection and clears the error after a retry', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    vi.spyOn(bridge, 'updateSettings').mockRejectedValueOnce('Shortcut already in use');
    const { result } = await mountStore(bridge);

    await act(async () => {
      expect(await result.current.setShortcut('Ctrl+X')).toEqual({
        ok: false, error: 'Shortcut already in use',
      });
    });
    expect(result.current.shortcutError).toBe('Shortcut already in use');
    expect(result.current.settings.shortcut).toBe(DEFAULT_SETTINGS.shortcut);

    await act(async () => {
      expect(await result.current.setShortcut('Ctrl+Shift+K')).toEqual({ ok: true });
    });
    expect(result.current.shortcutError).toBeNull();
    expect(result.current.settings.shortcut).toBe('Ctrl+Shift+K');
  });
});

describe('memory bridge', () => {
  it('defaults zoom when older browser storage lacks the field', async () => {
    window.localStorage.setItem('indent:state', JSON.stringify({ version: 1, tasks: [], settings: { opacity: 0.55 } }));
    const { result } = await mountStore(createMemoryAdapter({ persistToStorage: true }));
    expect(result.current.settings).toMatchObject({ zoom: 1, opacity: 0.55 });
  });

  it('round-trips an isolated snapshot through optional browser storage', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter({ persistToStorage: true });
    const root: TaskNode = task('stored', { children: [task('child')] });
    await bridge.saveTasks([root]);
    root.children.length = 0;
    await bridge.toggleAlwaysOnTop();

    const restored: AppData = await createMemoryAdapter({ persistToStorage: true }).loadState();
    expect(restored.tasks[0].children).toHaveLength(1);
    expect(restored.settings.alwaysOnTop).toBe(true);
    expect((await createMemoryAdapter().loadState()).tasks).toEqual([]);
  });
});

describe('useWindowMotion', () => {
  it('reveals on show and hides once after both the animation and save complete', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    const save: Gate = gate();
    const beforeHide = vi.fn((): Promise<void> => save.promise);
    const { result } = renderHook(() => useWindowMotion(bridge, beforeHide));

    expect(result.current.phase).toBe('visible');
    act(() => bridge.emitWindowShown());
    expect(result.current).toMatchObject({ phase: 'visible', quickAddFocusTick: 1 });

    act(() => {
      bridge.emitWindowHideRequested();
      result.current.requestHide();
    });
    expect(result.current.phase).toBe('hiding');
    await act(async () => { await vi.advanceTimersByTimeAsync(115); });
    expect(beforeHide).toHaveBeenCalledTimes(1);
    expect(hide).not.toHaveBeenCalled();
    await act(async () => { save.open(); });
    expect(hide).toHaveBeenCalledTimes(1);

    act(() => bridge.emitWindowHideRequested());
    await act(async () => { await vi.advanceTimersByTimeAsync(115); });
    expect(hide).toHaveBeenCalledTimes(1);
    act(() => bridge.emitWindowShown());
    expect(result.current).toMatchObject({ phase: 'visible', quickAddFocusTick: 2 });
  });

  it('starts a new reveal when shown during an exit and discards the old hide', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    const { result } = renderHook(() => useWindowMotion(bridge, async (): Promise<void> => {}));

    act(() => result.current.requestHide());
    await act(async () => { await vi.advanceTimersByTimeAsync(114); });
    expect(hide).not.toHaveBeenCalled();
    act(() => bridge.emitWindowShown());
    await act(async () => { await vi.advanceTimersByTimeAsync(115); });
    expect(hide).not.toHaveBeenCalled();
    expect(result.current.phase).toBe('visible');

    act(() => result.current.requestHide());
    await act(async () => { await vi.advanceTimersByTimeAsync(114); });
    expect(hide).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('keeps the window visible after save failure and allows a second hide request', async () => {
    const bridge: MemoryAdapter = createMemoryAdapter();
    const hide = vi.spyOn(bridge, 'hideWindowNow');
    const report = vi.spyOn(console, 'error').mockImplementation((): void => {});
    const beforeHide = vi.fn<() => Promise<void>>()
      .mockRejectedValueOnce('Save failed').mockResolvedValue(undefined);
    const { result } = renderHook(() => useWindowMotion(bridge, beforeHide));
    await act(async () => {
      result.current.requestHide();
      await vi.advanceTimersByTimeAsync(115);
    });
    expect(report).toHaveBeenCalledWith('Save failed');
    expect(hide).not.toHaveBeenCalled();
    expect(result.current.phase).toBe('visible');

    await act(async () => {
      result.current.requestHide();
      await vi.advanceTimersByTimeAsync(115);
    });
    expect(hide).toHaveBeenCalledTimes(1);
  });
});

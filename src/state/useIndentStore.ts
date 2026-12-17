import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createHostBridge } from '../bridge/hostBridge.ts';
import type { HostBridge } from '../bridge/hostBridge.ts';
import {
  canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory,
} from '../domain/history.ts';
import type { HistoryState } from '../domain/history.ts';
import * as tree from '../domain/taskTree.ts';
import { DEFAULT_SETTINGS } from '../domain/types.ts';
import type {
  AppData, AppSettings, DropPosition, FlatTaskRow, StartupMode, TaskNode, TaskStats, ThemeMode,
} from '../domain/types.ts';
import { normalizeZoom, ZOOM_STEP } from '../domain/zoom.ts';
import { createSettingsSaves, createTaskSaves } from './persistence.ts';

interface UndoToast {
  message: string;
  id: number;
}

interface StoreState {
  loaded: boolean;
  tasks: TaskNode[];
  draft: { id: string; anchorId: string; preview: TaskNode[] } | null;
  visibleRows: FlatTaskRow[];
  stats: TaskStats;
  settings: AppSettings;
  selectedId: string | null;
  editingId: string | null;
  openNoteId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoToast: UndoToast | null;
  shortcutError: string | null;
}

interface ShortcutResult {
  ok: boolean;
  error?: string;
}

interface StoreActions {
  addRootTask(text: string): string | null;
  addSiblingTask(afterId: string, text?: string): string | null;
  addChildTask(parentId: string, text?: string): string | null;
  renameTask(id: string, text: string): void;
  toggleNote(id: string): void;
  updateNote(id: string, note: string): void;
  toggleCompleted(id: string): void;
  toggleCollapsed(id: string, collapsed?: boolean): void;
  deleteTask(id: string): void;
  indentTask(id: string): void;
  outdentTask(id: string): void;
  moveVertical(id: string, direction: 'up' | 'down'): void;
  moveToTarget(dragId: string, targetId: string, position: DropPosition): void;
  undo(): void;
  redo(): void;
  dismissUndoToast(): void;
  selectTask(id: string | null): void;
  selectRelative(delta: number): void;
  startEditing(id: string): void;
  stopEditing(id: string): void;
  setOpacity(opacity: number): void;
  setZoom(zoom: number): void;
  stepZoom(delta: number): void;
  setTheme(theme: ThemeMode): void;
  setShowCompleted(show: boolean): void;
  setStartup(startup: StartupMode): void;
  setShortcut(shortcut: string): Promise<ShortcutResult>;
  toggleAlwaysOnTop(): Promise<boolean>;
  flushPendingSaves(): Promise<void>;
}

export type IndentStore = StoreState & StoreActions;

interface Store {
  actions: StoreActions;
  snapshot(): StoreState;
  subscribe(listener: () => void): () => void;
  connect(): () => void;
}

function createStore(bridge: HostBridge): Store {
  let history: HistoryState<TaskNode[]> = createHistory([]);
  let noteBase: HistoryState<TaskNode[]> | null = null;
  let state: StoreState = {
    loaded: false,
    tasks: history.present,
    draft: null,
    visibleRows: [],
    stats: { total: 0, completed: 0, remaining: 0 },
    settings: DEFAULT_SETTINGS,
    selectedId: null,
    editingId: null,
    openNoteId: null,
    canUndo: false,
    canRedo: false,
    undoToast: null,
    shortcutError: null,
  };
  let toastId: number = 0;
  let shortcutRequest: number = 0;
  const listeners: Set<() => void> = new Set();
  const taskSaves = createTaskSaves(bridge);
  const settingsSaves = createSettingsSaves(bridge, (settings: AppSettings): void => {
    setState({ settings });
  });

  function setState(patch: Partial<StoreState>): void {
    const next: StoreState = { ...state, ...patch };
    // Only the outliner sees the draft. History, counts and saves use the committed tree.
    const draft = next.draft;
    if (draft && (next.tasks !== state.tasks || next.editingId !== draft.id || next.selectedId !== draft.id)) {
      next.draft = null;
      if (next.tasks === state.tasks && next.selectedId === draft.id) next.selectedId = draft.anchorId;
    }
    if (next.tasks !== state.tasks) next.stats = tree.computeTaskStats(next.tasks);
    const showCompleted = next.settings.showCompleted;
    if (next.tasks !== state.tasks || next.draft !== state.draft || showCompleted !== state.settings.showCompleted) {
      next.visibleRows = tree.flattenVisibleTasks(next.draft?.preview ?? next.tasks, showCompleted, next.draft?.id);
      if (next.draft && !isVisible(next.visibleRows, next.draft.id)) {
        next.draft = null;
        next.visibleRows = tree.flattenVisibleTasks(next.tasks, showCompleted);
      }
    }
    if (next.selectedId !== null && !isVisible(next.visibleRows, next.selectedId)) next.selectedId = null;
    if (next.editingId !== next.selectedId) next.editingId = null;
    if (next.openNoteId !== next.selectedId || next.editingId !== null) next.openNoteId = null;
    if (next.openNoteId !== state.openNoteId) noteBase = null;
    state = next;
    for (const listener of listeners) listener();
  }

  function applyHistory(next: HistoryState<TaskNode[]>, patch: Partial<StoreState> = {}): void {
    if (next === history) return;
    noteBase = null;
    history = next;
    taskSaves.schedule(next.present);
    setState({
      tasks: next.present,
      canUndo: canUndo(next),
      canRedo: canRedo(next),
      undoToast: null,
      ...patch,
    });
  }

  function edit(tasks: TaskNode[]): void {
    // Domain operations accept readonly input and return a mutable array even for no-ops.
    if (tasks.length === state.tasks.length && tasks.every((node, index) => node === state.tasks[index])) {
      return;
    }
    applyHistory(pushHistory(history, tasks));
  }

  function add(result: { tasks: TaskNode[]; createdId: string | null }): string | null {
    const { createdId: id, tasks } = result;
    if (id !== null) applyHistory(pushHistory(history, tasks), { selectedId: id, editingId: null });
    return id;
  }

  function insertRelative(insert: typeof tree.addChildTask, anchorId: string, text?: string): string | null {
    if (text !== undefined) return text.trim() ? add(insert(state.tasks, anchorId, text.trim())) : null;
    const { createdId: id, tasks: preview } = insert(state.tasks, anchorId, '');
    if (id !== null) setState({ draft: { id, anchorId, preview }, selectedId: id, editingId: id });
    return id;
  }

  function changeIndent(id: string, move: typeof tree.indentTask): void {
    const { draft, tasks } = state;
    if (draft?.id === id) {
      const result = move(draft.preview, id);
      if (result.changed) setState({ draft: { ...draft, preview: result.tasks } });
    } else {
      edit(move(tasks, id).tasks);
    }
  }

  async function flushPendingSaves(): Promise<void> {
    const results: PromiseSettledResult<void>[] = await Promise.allSettled([
      taskSaves.flush(), settingsSaves.flush(),
    ]);
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  }

  function setZoom(zoom: number): void {
    const next = normalizeZoom(zoom);
    if (state.loaded && next !== state.settings.zoom) settingsSaves.schedule({ zoom: next });
  }

  const actions: StoreActions = {
    addRootTask: (text: string): string | null =>
      state.loaded && text.trim() ? add(tree.addRootTask(state.tasks, text.trim())) : null,
    addSiblingTask: (afterId, text) => insertRelative(tree.addSiblingTask, afterId, text),
    addChildTask: (parentId, text) => insertRelative(tree.addChildTask, parentId, text),
    renameTask(id, text) {
      const tasks = state.draft?.id === id ? state.draft.preview : state.tasks;
      if (text.trim()) edit(tree.renameTask(tasks, id, text.trim()));
    },
    toggleNote(id: string): void {
      setState({ selectedId: id, editingId: null, openNoteId: state.openNoteId === id ? null : id });
    },
    updateNote(id: string, note: string): void {
      if (state.openNoteId !== id) return;
      // Autosave each change, but keep the whole editing session as one undo step.
      const base = noteBase ?? history;
      const original = tree.findTask(base.present, id);
      if (!original) return;
      const next = (original.note ?? '') === note
        ? base
        : pushHistory(base, tree.setTaskNote(base.present, id, note));
      applyHistory(next);
      noteBase = base;
    },
    toggleCompleted: (id: string): void => edit(tree.toggleTaskCompleted(state.tasks, id)),
    toggleCollapsed: (id: string, collapsed?: boolean): void =>
      edit(tree.toggleTaskCollapsed(state.tasks, id, collapsed)),
    deleteTask(id: string): void {
      if (state.draft?.id === id) {
        actions.stopEditing(id);
        return;
      }
      const result = tree.deleteTask(state.tasks, id, state.settings.showCompleted);
      if (!result.removed) return;
      const message: string = result.removedCount === 1 ? 'Task deleted' : `${result.removedCount} tasks deleted`;
      applyHistory(pushHistory(history, result.tasks), {
        selectedId: result.nextFocusId,
        editingId: null,
        undoToast: { message, id: ++toastId },
      });
    },
    indentTask: (id: string): void => changeIndent(id, tree.indentTask),
    outdentTask: (id: string): void => changeIndent(id, tree.outdentTask),
    moveVertical: (id: string, direction: 'up' | 'down'): void =>
      edit(tree.moveTaskVertical(state.tasks, id, direction).tasks),
    moveToTarget: (dragId: string, targetId: string, position: DropPosition): void =>
      edit(tree.moveTaskToTarget(state.tasks, dragId, targetId, position).tasks),
    undo(): void {
      if (state.draft) actions.stopEditing(state.draft.id);
      else applyHistory(undoHistory(history), { editingId: null });
    },
    redo(): void {
      if (!state.draft) applyHistory(redoHistory(history), { editingId: null });
    },
    dismissUndoToast: (): void => setState({ undoToast: null }),
    selectTask(id: string | null): void {
      setState({ selectedId: id });
    },
    selectRelative(delta: number): void {
      const rows: FlatTaskRow[] = state.visibleRows;
      const current: number = rows.findIndex((row: FlatTaskRow): boolean => row.node.id === state.selectedId);
      const start: number = current >= 0 ? current : (delta < 0 ? rows.length : -1);
      const index: number = Math.max(0, Math.min(rows.length - 1, start + delta));
      setState({ selectedId: rows[index]?.node.id ?? null });
    },
    startEditing: (id: string): void => setState({ selectedId: id, editingId: id }),
    stopEditing(id: string): void {
      if (state.editingId === id) setState({ editingId: null });
    },
    setOpacity(opacity: number): void {
      if (state.loaded && Number.isFinite(opacity)) {
        settingsSaves.schedule({ opacity: Math.min(1, Math.max(0.35, opacity)) });
      }
    },
    setZoom,
    stepZoom(delta: number): void {
      setZoom(Math.round((state.settings.zoom + delta) / ZOOM_STEP) * ZOOM_STEP);
    },
    setTheme(theme: ThemeMode): void {
      if (state.loaded) void settingsSaves.update({ theme }).catch(console.error);
    },
    setShowCompleted(show: boolean): void {
      if (state.loaded) void settingsSaves.update({ showCompleted: show }).catch(console.error);
    },
    setStartup(startup: StartupMode): void {
      if (state.loaded) void settingsSaves.update({ startup }).catch(console.error);
    },
    async setShortcut(shortcut: string): Promise<ShortcutResult> {
      if (!state.loaded) return { ok: false, error: 'Settings are still loading' };
      const request: number = ++shortcutRequest;
      setState({ shortcutError: null });
      try {
        await settingsSaves.setShortcut(shortcut);
        return { ok: true };
      } catch (error) {
        const message: string = typeof error === 'string'
          ? error
          : error instanceof Error ? error.message : 'Could not save shortcut';
        if (request === shortcutRequest) setState({ shortcutError: message });
        return { ok: false, error: message };
      }
    },
    toggleAlwaysOnTop: (): Promise<boolean> => state.loaded
      ? settingsSaves.toggleAlwaysOnTop()
      : Promise.resolve(state.settings.alwaysOnTop),
    flushPendingSaves,
  };

  return {
    actions,
    snapshot: (): StoreState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => { listeners.delete(listener); };
    },
    connect(): () => void {
      let active: boolean = true;
      let receivedSettings: boolean = false;
      const subscription: Promise<() => void> = bridge.subscribe({
        onSettingsChanged(settings: AppSettings): void {
          if (!active) return;
          receivedSettings = true;
          settingsSaves.receive(settings);
        },
      });

      void subscription.catch(console.error).then(async (): Promise<void> => {
        if (!active) return;
        const data: AppData = await bridge.loadState();
        if (!active) return;
        history = createHistory(data.tasks);
        if (!receivedSettings) settingsSaves.receive(data.settings);
        setState({ loaded: true, tasks: data.tasks });
      }).catch(console.error);

      return (): void => {
        active = false;
        void subscription.then((unlisten: () => void): void => unlisten(), (): void => {});
        void flushPendingSaves().catch(console.error);
      };
    },
  };
}

function isVisible(rows: readonly FlatTaskRow[], id: string): boolean {
  return rows.some((row: FlatTaskRow): boolean => row.node.id === id);
}

export function useIndentStore(bridge?: HostBridge): IndentStore {
  const store: Store = useMemo((): Store => createStore(bridge ?? createHostBridge()), [bridge]);
  const state: StoreState = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useEffect(store.connect, [store]);
  return { ...state, ...store.actions };
}

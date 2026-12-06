import { DEFAULT_SETTINGS } from '../domain/types.ts';
import type { AppSettings, TaskNode } from '../domain/types.ts';
import type { HostBridge } from '../bridge/hostBridge.ts';

const TASK_SAVE_DELAY = 150;
const OPACITY_SAVE_DELAY = 80;

interface TaskSaves {
  schedule(tasks: TaskNode[]): void;
  flush(): Promise<void>;
}

export function createTaskSaves(bridge: HostBridge): TaskSaves {
  let pending: TaskNode[] | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tail: Promise<void> = Promise.resolve();

  function flush(): Promise<void> {
    clearTimeout(timer);
    tail = tail.catch((): void => {}).then(async (): Promise<void> => {
      const tasks: TaskNode[] | null = pending;
      if (!tasks) return;
      pending = null;
      try {
        await bridge.saveTasks(tasks);
      } catch (error) {
        pending ??= tasks;
        throw error;
      }
    });
    return tail;
  }

  return {
    schedule(tasks: TaskNode[]): void {
      pending = tasks;
      clearTimeout(timer);
      timer = setTimeout((): void => { void flush().catch(console.error); }, TASK_SAVE_DELAY);
    },
    flush,
  };
}

interface SettingsSaves {
  receive(settings: AppSettings): void;
  setOpacity(opacity: number): void;
  update(patch: Partial<AppSettings>): Promise<void>;
  setShortcut(shortcut: string): Promise<void>;
  toggleAlwaysOnTop(): Promise<boolean>;
  flush(): Promise<void>;
}

export function createSettingsSaves(
  bridge: HostBridge, onChange: (settings: AppSettings) => void,
): SettingsSaves {
  let saved: AppSettings = DEFAULT_SETTINGS;
  let hostRevision: number = 0;
  let tail: Promise<void> = Promise.resolve();
  let pendingOpacity: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const optimistic: Set<Partial<AppSettings>> = new Set();

  function publish(): void {
    const settings: AppSettings = Object.assign({}, saved, ...optimistic);
    if (pendingOpacity !== null) settings.opacity = pendingOpacity;
    onChange(settings);
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next: Promise<T> = tail.then(operation);
    tail = next.then((): void => {}, (): void => {});
    return next;
  }

  function update(patch: Partial<AppSettings>, showImmediately: boolean): Promise<void> {
    if (showImmediately) {
      optimistic.add(patch);
      publish();
    }

    return enqueue(async (): Promise<void> => {
      const revision: number = hostRevision;
      try {
        const settings: AppSettings = await bridge.updateSettings({ ...saved, ...patch });
        // A settings event received during the command carries the latest host snapshot.
        if (revision === hostRevision) saved = settings;
      } finally {
        optimistic.delete(patch);
        publish();
      }
    });
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    if (pendingOpacity === null) return tail;
    const opacity: number = pendingOpacity;
    pendingOpacity = null;
    return update({ opacity }, true);
  }

  return {
    receive(settings: AppSettings): void {
      saved = settings;
      hostRevision++;
      publish();
    },
    setOpacity(opacity: number): void {
      pendingOpacity = Math.min(1, Math.max(0.35, opacity));
      publish();
      clearTimeout(timer);
      timer = setTimeout((): void => { void flush().catch(console.error); }, OPACITY_SAVE_DELAY);
    },
    update: (patch: Partial<AppSettings>): Promise<void> => update(patch, true),
    setShortcut: (shortcut: string): Promise<void> => update({ shortcut }, false),
    toggleAlwaysOnTop(): Promise<boolean> {
      return enqueue(async (): Promise<boolean> => {
        const revision: number = hostRevision;
        const alwaysOnTop: boolean = await bridge.toggleAlwaysOnTop();
        if (revision === hostRevision) saved = { ...saved, alwaysOnTop };
        publish();
        return saved.alwaysOnTop;
      });
    },
    flush,
  };
}

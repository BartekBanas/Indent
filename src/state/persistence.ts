import { DEFAULT_SETTINGS } from '../domain/types.ts';
import type { AppSettings, TaskNode } from '../domain/types.ts';
import type { HostBridge } from '../bridge/hostBridge.ts';

const TASK_SAVE_DELAY = 150;
const SETTINGS_SAVE_DELAY = 80;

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

type SliderSettings = Partial<Pick<AppSettings, 'opacity' | 'zoom'>>;

interface SettingsSaves {
  receive(settings: AppSettings): void;
  schedule(patch: SliderSettings): void;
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
  let pending: SliderSettings | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const optimistic: Set<Partial<AppSettings>> = new Set();

  function publish(): void {
    onChange(Object.assign({}, saved, ...optimistic, pending));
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
    if (pending === null) return tail;
    const patch = pending;
    pending = null;
    return update(patch, true);
  }

  return {
    receive(settings: AppSettings): void {
      saved = settings;
      hostRevision++;
      publish();
    },
    schedule(patch: SliderSettings): void {
      pending = { ...pending, ...patch };
      publish();
      clearTimeout(timer);
      timer = setTimeout((): void => { void flush().catch(console.error); }, SETTINGS_SAVE_DELAY);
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

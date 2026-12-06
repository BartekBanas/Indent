import { DEFAULT_APP_DATA, DEFAULT_SETTINGS } from '../domain/types.ts';
import type { AppData, AppSettings, TaskNode } from '../domain/types.ts';
import { normalizeZoom } from '../domain/zoom.ts';
import type { HostBridge, HostEventHandlers } from './hostBridge.ts';

const STORAGE_KEY = 'indent:state';

interface MemoryOptions {
  persistToStorage?: boolean;
}

export interface MemoryAdapter extends HostBridge {
  emitWindowShown(): void;
  emitWindowHideRequested(): void;
  emitSettingsChanged(settings: AppSettings): void;
}

function readData(storage: Storage | undefined): AppData {
  try {
    const raw: string | null | undefined = storage?.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw) as Partial<AppData> | null;
      if (data?.version === DEFAULT_APP_DATA.version && Array.isArray(data.tasks)) {
        return {
          version: data.version,
          tasks: data.tasks,
          settings: {
            ...DEFAULT_SETTINGS, ...data.settings,
            zoom: normalizeZoom(data.settings?.zoom ?? DEFAULT_SETTINGS.zoom),
          },
          windowBounds: data.windowBounds ?? null,
        };
      }
    }
  } catch {
    // A malformed or unavailable browser store starts with the app defaults.
  }
  return structuredClone(DEFAULT_APP_DATA);
}

export function createMemoryAdapter({ persistToStorage = false }: MemoryOptions = {}): MemoryAdapter {
  let storage: Storage | undefined;
  try {
    if (persistToStorage && typeof window !== 'undefined') storage = window.localStorage;
  } catch {
    // Some browser contexts deny access to local storage.
  }
  let data: AppData = readData(storage);
  const subscribers: Set<HostEventHandlers> = new Set();

  function save(next: AppData): void {
    storage?.setItem(STORAGE_KEY, JSON.stringify(next));
    data = structuredClone(next);
  }

  function emitSettingsChanged(settings: AppSettings): void {
    save({ ...data, settings });
    for (const handlers of subscribers) handlers.onSettingsChanged?.({ ...data.settings });
  }

  const noNativeWindow = async (): Promise<void> => {};

  return {
    isNative: false,
    loadState: async (): Promise<AppData> => structuredClone(data),
    saveTasks: async (tasks: TaskNode[]): Promise<void> => save({ ...data, tasks }),
    updateSettings: async (settings: AppSettings): Promise<AppSettings> => {
      emitSettingsChanged({
        ...settings,
        opacity: Math.min(1, Math.max(0.35, settings.opacity)),
        zoom: normalizeZoom(settings.zoom),
      });
      return { ...data.settings };
    },
    hideWindowNow: noNativeWindow,
    toggleAlwaysOnTop: async (): Promise<boolean> => {
      emitSettingsChanged({ ...data.settings, alwaysOnTop: !data.settings.alwaysOnTop });
      return data.settings.alwaysOnTop;
    },
    quitApp: noNativeWindow,
    startDragging: noNativeWindow,
    startResizeDragging: noNativeWindow,
    subscribe: async (handlers: HostEventHandlers): Promise<() => void> => {
      subscribers.add(handlers);
      return (): void => { subscribers.delete(handlers); };
    },
    emitWindowShown: (): void => {
      for (const handlers of subscribers) handlers.onWindowShown?.();
    },
    emitWindowHideRequested: (): void => {
      for (const handlers of subscribers) handlers.onWindowHideRequested?.();
    },
    emitSettingsChanged,
  };
}

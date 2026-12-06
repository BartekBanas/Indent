import { createMemoryAdapter } from './memoryAdapter.ts';
import { createTauriAdapter } from './tauriAdapter.ts';
import type { AppData, AppSettings, ResizeDirection, TaskNode } from '../domain/types.ts';

export interface HostEventHandlers {
  onWindowShown?: () => void;
  onWindowHideRequested?: () => void;
  onSettingsChanged?: (settings: AppSettings) => void;
}

export interface HostBridge {
  isNative: boolean;
  loadState(): Promise<AppData>;
  saveTasks(tasks: TaskNode[]): Promise<void>;
  updateSettings(settings: AppSettings): Promise<AppSettings>;
  hideWindowNow(): Promise<void>;
  toggleAlwaysOnTop(): Promise<boolean>;
  quitApp(): Promise<void>;
  startDragging(): Promise<void>;
  startResizeDragging(direction: ResizeDirection): Promise<void>;
  subscribe(handlers: HostEventHandlers): Promise<() => void>;
}

export function createHostBridge(): HostBridge {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
    ? createTauriAdapter()
    : createMemoryAdapter({ persistToStorage: true });
}

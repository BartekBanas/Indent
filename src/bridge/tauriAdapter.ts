import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Event, UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { AppData, AppSettings, ResizeDirection, TaskNode } from '../domain/types.ts';
import type { HostBridge, HostEventHandlers } from './hostBridge.ts';

export function createTauriAdapter(): HostBridge {
  return {
    isNative: true,
    loadState: (): Promise<AppData> => invoke<AppData>('load_state'),
    saveTasks: (tasks: TaskNode[]): Promise<void> => invoke<void>('save_tasks', { tasks }),
    updateSettings: (settings: AppSettings): Promise<AppSettings> =>
      invoke<AppSettings>('update_settings', { settings }),
    hideWindowNow: (): Promise<void> => invoke<void>('hide_window_now'),
    toggleAlwaysOnTop: (): Promise<boolean> => invoke<boolean>('toggle_always_on_top'),
    quitApp: (): Promise<void> => invoke<void>('quit_app'),
    startDragging: (): Promise<void> => getCurrentWindow().startDragging(),
    startResizeDragging: (direction: ResizeDirection): Promise<void> =>
      getCurrentWindow().startResizeDragging(direction),
    subscribe: async ({
      onWindowShown, onWindowHideRequested, onSettingsChanged,
    }: HostEventHandlers): Promise<UnlistenFn> => {
      const registrations: Promise<UnlistenFn>[] = [];
      if (onWindowShown) {
        registrations.push(listen<void>('indent://window-shown', onWindowShown));
      }
      if (onWindowHideRequested) {
        registrations.push(listen<void>('indent://window-hide-requested', onWindowHideRequested));
      }
      if (onSettingsChanged) {
        registrations.push(listen<AppSettings>('indent://settings-changed', (event: Event<AppSettings>): void =>
          onSettingsChanged(event.payload)));
      }

      const results: PromiseSettledResult<UnlistenFn>[] = await Promise.allSettled(registrations);
      const unlisten: UnlistenFn = (): void => {
        for (const result of results) {
          if (result.status === 'fulfilled') result.value();
        }
      };
      for (const result of results) {
        if (result.status === 'rejected') {
          unlisten();
          throw result.reason;
        }
      }
      return unlisten;
    },
  };
}

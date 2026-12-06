import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export const hostBridge = {
  hideWindowNow: () => invoke<void>('hide_window_now'),
  onWindowHideRequested: (handler: () => void) =>
    isTauri() ? listen('indent://window-hide-requested', handler) : Promise.resolve(() => {}),
};

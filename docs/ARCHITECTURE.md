# Indent architecture

Indent is a keyboard-first desktop task tree. React owns editing and rendering. The Tauri host owns the JSON file, native window, system tray, and global shortcut.

## Development paths

Use a checkout path without `#` for `pnpm tauri dev`. Vite can treat `#` in a path as a URL fragment when loading modules, including under `C:\Programming\C#\Indent`. Vitest uses Node's loader if the config path contains `#`. Use explicit file extensions in imports that the tests load.

## Module map

| Module | Responsibility |
| --- | --- |
| `src/` | React entry point and placeholder. Later frontend stages add the task tree, Quick Add, and settings. |
| `src/domain/` | Task tree operations, visible rows, task counts, and undo history. |
| `src/bridge/` | Typed IPC and event subscriptions. Browser development and tests use an in-memory adapter. |
| `src/state/` | React state, debounced saves, and window motion. |
| `src-tauri/src/models.rs` | Shared JSON and IPC data model. |
| `src-tauri/src/commands.rs` | IPC commands and coordination of native settings changes. |
| `src-tauri/src/storage.rs` | In-memory state and atomic JSON persistence. |
| `src-tauri/src/window_manager.rs` | Monitor geometry, window visibility, focus, and bounds persistence. |
| `src-tauri/src/shortcut.rs` | Shortcut validation, registration, and rebinding. |
| `src-tauri/src/tray.rs` | Tray icon, menu, and checked state for Always on Top. |
| `src-tauri/src/lib.rs` | Tauri setup and window event routing. |

## Shared data

IPC payloads and on-disk fields use camelCase. An empty install starts with schema version `1`, an empty task list, and `windowBounds: null`.

| Type | Fields |
| --- | --- |
| `AppData` | `version` (integer), `tasks` (`TaskNode[]`), `settings` (`AppSettings`), `windowBounds` (`WindowBounds` or `null`) |
| `TaskNode` | `id` and `text` (strings), `completed` and `collapsed` (booleans), `createdAt` (Unix milliseconds), `children` (`TaskNode[]`) |
| `AppSettings` | `opacity` (`0.35` through `1.0`, default `0.90`), `theme` (`system`, `dark`, or `light`, default `dark`), `shortcut` (default `Ctrl+Shift+Space`), `alwaysOnTop` (default `false`), `showCompleted` (default `true`) |
| `WindowBounds` | `x`, `y`, `width`, and `height` in physical pixels. Positions are signed so monitors to the left of or above the primary display work. |

## Host interface

| Command | Arguments | Result |
| --- | --- | --- |
| `load_state` | None | `AppData` |
| `save_tasks` | `{ tasks }` | None |
| `update_settings` | `{ settings }` | Saved `AppSettings` |
| `hide_window_now` | None | None |
| `toggle_always_on_top` | None | Saved `alwaysOnTop` boolean |
| `quit_app` | None | Exits the app |

`indent://window-shown` tells the frontend to animate the window in and focus Quick Add. `indent://window-hide-requested` starts a 115 ms exit animation. The frontend flushes pending saves during the animation and calls `hide_window_now` after both finish. These two events carry an empty payload.

The frontend loads state on mount. After a successful settings save, the host emits `indent://settings-changed` with the saved `AppSettings`. The event also covers Always on Top changes from the system tray.

The host serializes changes to tasks, settings, and bounds through one mutex. The store syncs a temporary file before renaming it over `state.json` in the Tauri app data directory. On invalid JSON or an invalid payload, the store moves the original to `state.json.corrupt` and loads defaults.

The window manager selects the monitor with the largest overlap with the saved window. If none overlap, it uses the nearest monitor. It fits the window inside that monitor's work area and skips geometry from hidden and minimized windows.

The host owns the global shortcut. A rebind validates the new chord, releases the old one, and restores the old binding if registration fails. At startup, a failed custom binding falls back to the default shortcut when available. The tray stays available when both shortcuts are unavailable.

## Keyboard shortcuts

| Scope | Shortcut | Action |
| --- | --- | --- |
| Global | `Ctrl+Shift+Space` | Show or focus Indent. If the window is focused, request a hide. |
| Planned frontend | `Enter` in Quick Add | Add a task. |
| Planned frontend | `Tab` or `Shift+Tab` on a task | Indent or outdent the task. |
| Planned frontend | `Up` or `Down` on a task | Move focus between visible tasks. |
| Planned frontend | `Space` on a task | Toggle completion. |
| Planned frontend | `Esc` | Close the current editor or panel, or hide the window. |

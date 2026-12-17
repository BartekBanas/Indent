# Indent architecture

Indent is a keyboard-first desktop task tree. React owns editing and rendering. The Tauri host owns the JSON file, native window, system tray, and global shortcut.

## Development paths

Use a checkout path without `#` for `pnpm tauri dev`. Vite can interpret `#` as a URL fragment when it loads modules. On Windows, run Vitest through a temporary junction if the checkout path contains `#`. Vite resolves the real path and the Vitest configuration uses Node's loader for that path. Use explicit file extensions in imports that the tests load.

## Module map

| Module | Responsibility |
| --- | --- |
| `src/main.tsx` and `src/App.tsx` | React entry point, window composition, theme selection, and shortcuts that apply across the window. |
| `src/ui/` | Window chrome, Quick Add, task outliner and inline editor, pointer drag and drop, settings and shortcut recording, and the undo toast. |
| `src/styles/` | Theme tokens, window chrome and resize handles, outliner, and overlays. |
| `src/domain/` | Task tree operations, visible rows, task counts, undo history, and zoom limits. |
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
| `TaskNode` | `id` and `text` (strings), `note` (optional multiline string), `completed` and `collapsed` (booleans), `createdAt` (Unix milliseconds), `children` (`TaskNode[]`) |
| `AppSettings` | `opacity` (`0.35` through `1.0`, default `0.90`), `zoom` (`0.75` through `1.50`, default `1.0`), `theme` (`system`, `dark`, or `light`, default `dark`), `shortcut` (default `Ctrl+Shift+Space`), `alwaysOnTop` (default `false`), `showCompleted` (default `true`), `startup` (`off`, `on`, or `minimized`, default `off`) |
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

`indent://window-shown` focuses Quick Add and restarts the entrance spring. `indent://window-hide-requested` starts the exit animation. The frontend flushes pending saves and calls `hide_window_now` once the flush and the 115 ms exit delay both finish. Both events carry an empty payload.

The frontend loads state on mount. After a successful settings save, the host emits `indent://settings-changed` with the saved `AppSettings`. The event also covers Always on Top changes from the system tray.

Launch at startup uses `tauri-plugin-autostart`. Any mode other than `off` registers one login entry that passes `--autostart`. When Indent starts with that flag and `startup` is `minimized`, the window stays hidden in the tray until the shortcut or tray icon opens it.

Zoom and opacity share an 80 ms save delay. The host applies the saved zoom to the webview before showing the window and restores the previous zoom if a save fails. In browser development, the window frame uses CSS `zoom`. The **Zoom** slider is below **Opacity**, and clicking the zoom percentage resets it to 100%.

The host serializes changes to tasks, settings, and bounds through one mutex. The store syncs a temporary file before renaming it over `state.json` in the Tauri app data directory. On invalid JSON or an invalid payload, the store moves the original to `state.json.corrupt` and loads defaults.

The window manager selects the monitor with the largest overlap with the saved window. If none overlap, it uses the nearest monitor. It fits the window inside that monitor's work area and skips geometry from hidden and minimized windows.

The host owns the global shortcut. A rebind validates the new chord, releases the old one, and restores the old binding if registration fails. At startup, a failed custom binding falls back to the default shortcut when available. The tray stays available when both shortcuts are unavailable.

## Keyboard and mouse shortcuts

| Scope | Shortcut | Action |
| --- | --- | --- |
| Global | `Ctrl+Shift+Space` | Show or focus Indent. If the window is focused, request a hide. |
| Window | `Escape` | Close Settings, cancel the inline edit, clear the Quick Add draft, or hide to the tray, in that order. While recording a shortcut, Escape cancels the recording first. |
| Window | `Ctrl+Z`, `Ctrl+Y` or `Ctrl+Shift+Z` | Undo or redo a task change. |
| Window | `Ctrl+=`, `Ctrl++`, or `Ctrl+NumpadAdd` | Increase zoom by 10 percentage points. |
| Window | `Ctrl+-`, `Ctrl+_`, or `Ctrl+NumpadSubtract` | Decrease zoom by 10 percentage points. |
| Window | `Ctrl+0` or `Ctrl+Numpad0` | Reset zoom to 100%. |
| Window | `Ctrl+Mouse Wheel` | Scroll up to increase zoom by 5 percentage points or down to decrease it by 5. |
| Outside text fields | `/` or `Ctrl+K` | Focus Quick Add. |
| Quick Add | `Enter` | Add a task at the top level. |
| Quick Add | `Down` | Focus the task list and select its first visible task. |
| Task list | `Up` or `K`, `Down` or `J` | Select the previous or next visible task. |
| Task list | `Left`, `Right` | Collapse the selected branch or select its parent. Expand the branch or select its first visible child. |
| Task list | `Alt+Up` or `Alt+Down` | Reorder the task among its siblings. |
| Task list | `Tab` or `Shift+Tab` | Indent or outdent the selected task. |
| Task list | `Space` or `Ctrl+Enter` | Toggle completion. |
| Task list | `Enter` or `F2` | Edit the selected task. |
| Task list | `O` | Add a child and edit its text. |
| Task list | `N` | Toggle the selected task's note. Hover over a task to see its actions. A blue note icon indicates a saved or open note. |
| Note editor | `Enter` | Insert a line break. Notes autosave as you type. |
| Note editor | `Escape` or `Ctrl+Enter` | Close the note and focus the list. Clear the text to remove a note. |
| Note editor | `Ctrl+Z` or `Ctrl+Y` | Undo or redo text edits. After closing, undo in the list restores the previous note in one step. |
| Task list | `Backspace` or `Delete` | Delete the selected task and its descendants. |
| Inline editor | `Enter` or `Shift+Enter` | Save the text and open a sibling or child draft. Blank drafts fade away when dismissed and never enter storage or undo history. A blank rename keeps the original title. |
| Inline editor | `Tab` or `Shift+Tab` | Save the text and indent or outdent while staying in the editor. |
| Inline editor | `Ctrl+Enter` | Save the text and toggle completion. |
| Inline editor | `Backspace` with an empty field | Delete the task and its descendants. |

Shortcut recording requires at least one of Ctrl, Alt, Shift, or Super. The recorder accepts letters, digits, function keys, arrows, and supported punctuation, navigation, media, and numpad keys. The host checks whether the operating system can register the chord.

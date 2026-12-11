use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use crate::{
    models::{AppData, AppSettings, StartupMode, TaskNode, normalize_zoom},
    shortcut, startup,
    storage::AppState,
    tray, window_manager,
};

#[tauri::command]
pub fn load_state(state: State<'_, AppState>) -> Result<AppData, String> {
    state.load()
}

#[tauri::command]
pub fn save_tasks(tasks: Vec<TaskNode>, state: State<'_, AppState>) -> Result<(), String> {
    state.update(|data| data.tasks = tasks).map(|_| ())
}

#[tauri::command]
pub fn update_settings(settings: AppSettings, app: AppHandle) -> Result<AppSettings, String> {
    let current = app.state::<AppState>().settings()?;
    save_settings(&app, current, settings)
}

#[tauri::command]
pub fn hide_window_now(app: AppHandle) -> Result<(), String> {
    window_manager::hide_window_now(&window_manager::main_window(&app)?)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn toggle_always_on_top(app: AppHandle) -> Result<bool, String> {
    let current = app.state::<AppState>().settings()?;
    let next = AppSettings {
        always_on_top: !current.always_on_top,
        ..current.clone()
    };
    save_settings(&app, current, next).map(|settings| settings.always_on_top)
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

// Settings commands and tray menu actions run on the Tauri event loop. Keep native calls
// outside the data mutex so window callbacks can also persist geometry.
fn save_settings(
    app: &AppHandle,
    current: AppSettings,
    mut next: AppSettings,
) -> Result<AppSettings, String> {
    let window = window_manager::main_window(app)?;
    next.opacity = next.opacity.clamp(0.35, 1.0);
    next.zoom = normalize_zoom(next.zoom);

    let shortcut_changed = next.shortcut != current.shortcut;
    let previous_binding = if shortcut_changed {
        let previous = shortcut::active_binding(app, &current.shortcut);
        next.shortcut = shortcut::rebind_shortcut(app, &current.shortcut, &next.shortcut)?;
        previous
    } else {
        None
    };
    let top_changed = next.always_on_top != current.always_on_top;
    let zoom_changed = (next.zoom - current.zoom).abs() > f64::EPSILON;
    // On and Minimized share one login entry, so only crossing Off touches the OS.
    let startup_changed =
        (next.startup == StartupMode::Off) != (current.startup == StartupMode::Off);
    let save = || -> Result<AppSettings, String> {
        if startup_changed {
            startup::apply(app, next.startup)?;
        }
        if top_changed {
            set_always_on_top(app, &window, next.always_on_top)?;
        }
        if zoom_changed {
            window
                .set_zoom(next.zoom)
                .map_err(|error| error.to_string())?;
        }
        Ok(app
            .state::<AppState>()
            .update(|data| data.settings = next.clone())?
            .settings)
    };
    let saved = save().map_err(|mut error| {
        if zoom_changed && let Err(restore_error) = window.set_zoom(current.zoom) {
            error.push_str(&format!(". Could not restore zoom: {restore_error}"));
        }
        if top_changed
            && let Err(restore_error) = set_always_on_top(app, &window, current.always_on_top)
        {
            error.push_str(&format!(
                ". Could not restore Always on Top: {restore_error}"
            ));
        }
        if shortcut_changed {
            let active = shortcut::active_binding(app, &next.shortcut);
            if let Err(restore_error) = shortcut::replace_binding(app, active, previous_binding) {
                error.push_str(&format!(". Could not restore shortcut: {restore_error}"));
            }
        }
        if startup_changed && let Err(restore_error) = startup::apply(app, current.startup) {
            error.push_str(&format!(". {restore_error}"));
        }
        error
    })?;
    let _ = app.emit("indent://settings-changed", &saved);
    Ok(saved)
}

fn set_always_on_top(app: &AppHandle, window: &WebviewWindow, value: bool) -> Result<(), String> {
    let update = || -> tauri::Result<()> {
        window.set_always_on_top(value)?;
        tray::sync_always_on_top(app, value)
    };
    update().map_err(|error| error.to_string())
}

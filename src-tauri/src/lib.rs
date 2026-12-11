mod commands;
mod models;
mod shortcut;
mod startup;
mod storage;
mod tray;
mod window_manager;

use tauri::{Manager, WindowEvent};

use storage::AppState;

pub fn run() {
    tauri::Builder::default()
        .plugin(shortcut::plugin())
        .plugin(startup::plugin())
        .invoke_handler(tauri::generate_handler![
            commands::load_state,
            commands::save_tasks,
            commands::update_settings,
            commands::hide_window_now,
            commands::toggle_always_on_top,
            commands::quit_app,
        ])
        .setup(|app| {
            let handle = app.handle();
            let window = window_manager::main_window(handle)?;
            let state = AppState::new(handle.path().app_data_dir()?.join("state.json"));
            let data = state.load()?;
            app.manage(state);

            if let Some(bounds) = data.window_bounds {
                report(
                    window_manager::restore_window_bounds(handle, &window, bounds)
                        .map_err(|error| error.to_string()),
                );
            }
            tray::setup(handle, data.settings.always_on_top)?;
            shortcut::register_initial_shortcut(handle, &data.settings.shortcut);
            report(startup::apply(handle, data.settings.startup));
            window.set_zoom(data.settings.zoom)?;
            if !startup::starts_hidden(data.settings.startup, startup::launched_at_login()) {
                window_manager::show_window(&window)?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    report(window.hide().map_err(|error| error.to_string()));
                }
                WindowEvent::Resized(_) | WindowEvent::Moved(_) => {
                    let app = window.app_handle();
                    if let Some(state) = app.try_state::<AppState>() {
                        report(window_manager::main_window(app).and_then(|window| {
                            window_manager::capture_and_save_bounds(&window, &state)
                        }));
                    }
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("could not run Indent");
}

fn report(result: Result<(), String>) {
    if let Err(error) = result {
        eprintln!("Indent: {error}");
    }
}

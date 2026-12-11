use tauri::{AppHandle, Runtime, plugin::TauriPlugin};
use tauri_plugin_autostart::ManagerExt;

use crate::models::StartupMode;

// The login entry always passes this flag. The saved StartupMode decides what it means,
// so switching between On and Minimized never has to rewrite the OS entry.
const AUTOSTART_ARG: &str = "--autostart";

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri_plugin_autostart::Builder::new()
        .arg(AUTOSTART_ARG)
        .build()
}

pub fn launched_at_login() -> bool {
    std::env::args().any(|arg| arg == AUTOSTART_ARG)
}

pub fn starts_hidden(mode: StartupMode, launched_at_login: bool) -> bool {
    launched_at_login && mode == StartupMode::Minimized
}

/// Registers or removes the login entry. Enabling again also refreshes the executable path.
pub fn apply(app: &AppHandle, mode: StartupMode) -> Result<(), String> {
    let autolaunch = app.autolaunch();
    let result = match mode {
        StartupMode::Off => autolaunch.disable(),
        StartupMode::On | StartupMode::Minimized => autolaunch.enable(),
    };
    result.map_err(|error| format!("Could not update launch at startup: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_minimized_login_launch_starts_hidden() {
        assert!(starts_hidden(StartupMode::Minimized, true));
        assert!(!starts_hidden(StartupMode::Minimized, false));
        assert!(!starts_hidden(StartupMode::On, true));
        assert!(!starts_hidden(StartupMode::Off, true));
    }
}

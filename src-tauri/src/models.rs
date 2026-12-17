use serde::{Deserialize, Serialize};

pub const DEFAULT_SHORTCUT: &str = "Ctrl+Shift+Space";
const DEFAULT_ZOOM: f64 = 1.0;

pub fn normalize_zoom(zoom: f64) -> f64 {
    if zoom.is_finite() {
        (zoom.clamp(0.75, 1.50) * 100.0).round() / 100.0
    } else {
        DEFAULT_ZOOM
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskNode {
    pub id: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub note: String,
    pub completed: bool,
    pub collapsed: bool,
    pub created_at: i64,
    pub children: Vec<TaskNode>,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    System,
    Dark,
    Light,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum StartupMode {
    #[default]
    Off,
    On,
    Minimized,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub opacity: f64,
    pub zoom: f64,
    pub theme: ThemeMode,
    pub shortcut: String,
    pub always_on_top: bool,
    pub show_completed: bool,
    pub startup: StartupMode,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            opacity: 0.90,
            zoom: DEFAULT_ZOOM,
            theme: ThemeMode::Dark,
            shortcut: DEFAULT_SHORTCUT.into(),
            always_on_top: false,
            show_completed: true,
            startup: StartupMode::Off,
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppData {
    pub version: u32,
    pub tasks: Vec<TaskNode>,
    pub settings: AppSettings,
    pub window_bounds: Option<WindowBounds>,
}

impl Default for AppData {
    fn default() -> Self {
        Self {
            version: 1,
            tasks: Vec::new(),
            settings: AppSettings::default(),
            window_bounds: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zoom_defaults_to_one() {
        assert_eq!(AppSettings::default().zoom, 1.0);
    }

    #[test]
    fn settings_json_without_zoom_uses_the_default() {
        let settings: AppSettings = serde_json::from_str(r#"{"opacity":0.55}"#).unwrap();
        assert_eq!(settings.opacity, 0.55);
        assert_eq!(settings.zoom, 1.0);
        assert_eq!(settings.startup, StartupMode::Off);
    }

    #[test]
    fn startup_mode_uses_lowercase_json() {
        let settings: AppSettings = serde_json::from_str(r#"{"startup":"minimized"}"#).unwrap();
        assert_eq!(settings.startup, StartupMode::Minimized);
        assert_eq!(
            serde_json::to_value(StartupMode::On).unwrap(),
            serde_json::json!("on")
        );
    }

    #[test]
    fn zoom_is_clamped_and_rounded_to_two_decimals() {
        assert_eq!(normalize_zoom(0.5), 0.75);
        assert_eq!(normalize_zoom(2.0), 1.5);
        assert_eq!(normalize_zoom(1.2499999999999998), 1.25);
        assert_eq!(normalize_zoom(1.234), 1.23);
    }

    #[test]
    fn non_finite_zoom_uses_the_default() {
        for zoom in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_eq!(normalize_zoom(zoom), 1.0);
        }
    }
}

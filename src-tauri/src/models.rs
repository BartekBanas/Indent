use serde::{Deserialize, Serialize};

pub const DEFAULT_SHORTCUT: &str = "Ctrl+Shift+Space";

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskNode {
    pub id: String,
    pub text: String,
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

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub opacity: f64,
    pub theme: ThemeMode,
    pub shortcut: String,
    pub always_on_top: bool,
    pub show_completed: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            opacity: 0.90,
            theme: ThemeMode::Dark,
            shortcut: DEFAULT_SHORTCUT.into(),
            always_on_top: false,
            show_completed: true,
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

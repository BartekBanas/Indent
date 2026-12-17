use std::{
    ffi::OsString,
    fs::{self, File},
    io::{self, BufWriter, Write},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};

use crate::models::{AppData, AppSettings, normalize_zoom};

pub struct AppState {
    data: Mutex<AppData>,
    store: JsonStore,
}

impl AppState {
    pub fn new(path: PathBuf) -> Self {
        let store = JsonStore { path };
        let mut data = store.load();
        data.settings.zoom = normalize_zoom(data.settings.zoom);
        Self {
            data: Mutex::new(data),
            store,
        }
    }

    pub fn load(&self) -> Result<AppData, String> {
        Ok(lock(&self.data)?.clone())
    }

    pub fn settings(&self) -> Result<AppSettings, String> {
        Ok(lock(&self.data)?.settings.clone())
    }

    pub fn update(&self, edit: impl FnOnce(&mut AppData)) -> Result<AppData, String> {
        self.store.update(&self.data, edit)
    }
}

struct JsonStore {
    path: PathBuf,
}

impl JsonStore {
    fn load(&self) -> AppData {
        match fs::read(&self.path) {
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(data) => data,
                Err(error) => {
                    eprintln!("Indent: invalid state at {}: {error}", self.path.display());
                    if let Err(error) = fs::rename(&self.path, self.with_suffix(".corrupt")) {
                        eprintln!("Indent: could not back up invalid state: {error}");
                    }
                    AppData::default()
                }
            },
            Err(error) if error.kind() == io::ErrorKind::NotFound => AppData::default(),
            Err(error) => {
                eprintln!("Indent: could not read {}: {error}", self.path.display());
                AppData::default()
            }
        }
    }

    fn save(&self, data: &AppData) -> Result<(), String> {
        let temp_path = self.with_suffix(".tmp");
        let result = self.write_temp(&temp_path, data).and_then(|()| {
            // std::fs::rename also replaces an existing file on Windows.
            fs::rename(&temp_path, &self.path).map_err(|error| error.to_string())
        });
        result.map_err(|error| {
            let _ = fs::remove_file(&temp_path);
            format!("Could not save {}: {error}", self.path.display())
        })
    }

    fn write_temp(&self, temp_path: &Path, data: &AppData) -> Result<(), String> {
        let write = || -> Result<(), Box<dyn std::error::Error>> {
            if let Some(parent) = self.path.parent() {
                fs::create_dir_all(parent)?;
            }
            let mut writer = BufWriter::new(File::create(temp_path)?);
            serde_json::to_writer(&mut writer, data)?;
            writer.flush()?;
            writer.get_ref().sync_all()?;
            Ok(())
        };
        write().map_err(|error| error.to_string())
    }

    fn update(
        &self,
        data: &Mutex<AppData>,
        edit: impl FnOnce(&mut AppData),
    ) -> Result<AppData, String> {
        let mut current = lock(data)?;
        let mut next = current.clone();
        edit(&mut next);
        if next != *current {
            self.save(&next)?;
            *current = next.clone();
        }
        Ok(next)
    }

    fn with_suffix(&self, suffix: &str) -> PathBuf {
        let mut path = OsString::from(&self.path);
        path.push(suffix);
        path.into()
    }
}

fn lock(data: &Mutex<AppData>) -> Result<MutexGuard<'_, AppData>, String> {
    data.lock().map_err(|_| "State lock is unavailable".into())
}

#[cfg(test)]
mod tests {
    use std::{sync::Barrier, thread};

    use tempfile::tempdir;

    use super::*;
    use crate::models::{TaskNode, ThemeMode, WindowBounds};

    fn task(id: &str) -> TaskNode {
        TaskNode {
            id: id.into(),
            text: format!("Task {id}"),
            note: String::new(),
            completed: false,
            collapsed: false,
            created_at: 1_764_000_000_000,
            children: Vec::new(),
        }
    }

    #[test]
    fn missing_file_loads_empty_version_one_defaults() {
        let dir = tempdir().unwrap();
        let state = AppState::new(dir.path().join("state.json"));
        let data = state.load().unwrap();
        assert_eq!(data.version, 1);
        assert!(data.tasks.is_empty());
        assert!(data.window_bounds.is_none());
        assert_eq!(data.settings, AppSettings::default());
    }

    #[test]
    fn saved_zoom_is_clamped_when_state_loads() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("state.json");
        let data = AppData {
            settings: AppSettings {
                zoom: 2.0,
                ..AppSettings::default()
            },
            ..AppData::default()
        };
        fs::write(&path, serde_json::to_vec(&data).unwrap()).unwrap();

        assert_eq!(AppState::new(path).settings().unwrap().zoom, 1.5);
    }

    #[test]
    fn nested_state_round_trips_with_camel_case_fields() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("indent").join("state.json");
        let state = AppState::new(path.clone());
        let saved = state
            .update(|data| {
                let mut parent = task("parent");
                parent.collapsed = true;
                let mut child = task("child");
                child.note = "First line\nSecond line".into();
                parent.children.push(child);
                data.tasks.push(parent);
                data.settings.theme = ThemeMode::Light;
                data.window_bounds = Some(WindowBounds {
                    x: -880,
                    y: 120,
                    width: 440,
                    height: 620,
                });
            })
            .unwrap();

        let json: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert!(json["tasks"][0].get("note").is_none());
        assert_eq!(
            json["tasks"][0]["children"][0]["note"],
            "First line\nSecond line"
        );
        assert_eq!(
            json["tasks"][0]["children"][0]["createdAt"],
            1_764_000_000_000_i64
        );
        assert_eq!(json["settings"]["theme"], "light");
        assert_eq!(json["settings"]["alwaysOnTop"], false);
        assert_eq!(json["windowBounds"]["x"], -880);
        assert_eq!(AppState::new(path).load().unwrap(), saved);
    }

    #[test]
    fn save_atomically_overwrites_existing_file() {
        let dir = tempdir().unwrap();
        let store = JsonStore {
            path: dir.path().join("state.json"),
        };
        let mut data = AppData {
            tasks: vec![task("original")],
            ..AppData::default()
        };
        store.save(&data).unwrap();
        data.tasks.clear();
        store.save(&data).unwrap();
        assert_eq!(store.load(), data);
        assert!(!store.with_suffix(".tmp").exists());
    }

    #[test]
    fn corrupt_state_is_backed_up_before_recovery() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("state.json");
        let bad_json = b"{ invalid JSON";
        fs::write(&path, bad_json).unwrap();

        let state = AppState::new(path.clone());
        assert_eq!(state.load().unwrap(), AppData::default());
        assert_eq!(
            fs::read(dir.path().join("state.json.corrupt")).unwrap(),
            bad_json
        );
        assert!(!path.exists());
        state.update(|data| data.tasks.push(task("new"))).unwrap();
        assert_eq!(AppState::new(path).load().unwrap().tasks, vec![task("new")]);
    }

    #[test]
    fn failed_save_preserves_previous_state_and_allows_retry() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("state.json");
        let state = AppState::new(path.clone());
        let original = state
            .update(|data| data.tasks.push(task("original")))
            .unwrap();
        let blocked = dir.path().join("state.json.tmp");
        fs::create_dir(&blocked).unwrap();
        assert!(state.update(|data| data.tasks.clear()).is_err());
        assert_eq!(state.load().unwrap(), original);
        assert_eq!(AppState::new(path.clone()).load().unwrap(), original);
        fs::remove_dir(&blocked).unwrap();
        state.update(|data| data.tasks.clear()).unwrap();
        assert!(AppState::new(path).load().unwrap().tasks.is_empty());
    }

    #[test]
    fn concurrent_updates_keep_tasks_settings_and_bounds() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("state.json");
        let state = AppState::new(path.clone());
        let start = Barrier::new(8);
        let bounds = WindowBounds {
            x: 30,
            y: 20,
            width: 440,
            height: 620,
        };
        thread::scope(|scope| {
            for worker in 0..8 {
                let (state, start) = (&state, &start);
                scope.spawn(move || {
                    start.wait();
                    for sequence in 0..5 {
                        state
                            .update(|data| {
                                data.tasks.push(task(&format!("{worker}-{sequence}")));
                                if worker == 0 {
                                    data.window_bounds = Some(bounds);
                                }
                                if worker == 1 {
                                    data.settings.always_on_top = true;
                                }
                            })
                            .unwrap();
                    }
                });
            }
        });
        let saved = AppState::new(path).load().unwrap();
        assert_eq!(saved.tasks.len(), 40);
        assert_eq!(saved.window_bounds, Some(bounds));
        assert!(saved.settings.always_on_top);
        assert_eq!(saved, state.load().unwrap());
    }
}

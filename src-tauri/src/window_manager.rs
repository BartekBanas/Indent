use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow,
};

use crate::{models::WindowBounds, storage::AppState};

const MIN_WIDTH: u32 = 320;
const MIN_HEIGHT: u32 = 360;
const WINDOW_SHOWN: &str = "indent://window-shown";
const WINDOW_HIDE_REQUESTED: &str = "indent://window-hide-requested";

#[derive(Clone, Copy)]
pub struct MonitorRect {
    pub work_area: WindowBounds,
    pub scale_factor: f64,
}

pub fn clamp_bounds_to_monitors(
    bounds: WindowBounds,
    monitors: &[MonitorRect],
    min_w: u32,
    min_h: u32,
) -> WindowBounds {
    let monitor = monitors
        .iter()
        .filter(|monitor| monitor.work_area.width > 0 && monitor.work_area.height > 0)
        .min_by_key(|monitor| monitor_score(bounds, monitor.work_area));
    let Some(monitor) = monitor else {
        return WindowBounds {
            width: bounds.width.max(min_w),
            height: bounds.height.max(min_h),
            ..bounds
        };
    };

    // Tauri configures window minimums in logical pixels and reports bounds in physical pixels.
    let minimum = LogicalSize::new(min_w, min_h).to_physical::<u32>(monitor.scale_factor);
    let area = monitor.work_area;
    let width = bounds
        .width
        .clamp(minimum.width.min(area.width), area.width);
    let height = bounds
        .height
        .clamp(minimum.height.min(area.height), area.height);
    WindowBounds {
        x: clamp_position(bounds.x, area.x, area.width - width),
        y: clamp_position(bounds.y, area.y, area.height - height),
        width,
        height,
    }
}

fn monitor_score(bounds: WindowBounds, area: WindowBounds) -> (std::cmp::Reverse<u64>, i128) {
    let (left, top, right, bottom) = edges(bounds);
    let (area_left, area_top, area_right, area_bottom) = edges(area);
    let overlap_x = right.min(area_right) - left.max(area_left);
    let overlap_y = bottom.min(area_bottom) - top.max(area_top);
    let overlap = overlap_x.max(0) as u64 * overlap_y.max(0) as u64;
    let gap_x = i128::from((-overlap_x).max(0));
    let gap_y = i128::from((-overlap_y).max(0));
    (std::cmp::Reverse(overlap), gap_x * gap_x + gap_y * gap_y)
}

fn edges(bounds: WindowBounds) -> (i64, i64, i64, i64) {
    let x = i64::from(bounds.x);
    let y = i64::from(bounds.y);
    (
        x,
        y,
        x + i64::from(bounds.width),
        y + i64::from(bounds.height),
    )
}

fn clamp_position(position: i32, origin: i32, slack: u32) -> i32 {
    let origin = i64::from(origin);
    i64::from(position).clamp(origin, origin + i64::from(slack)) as i32
}

pub fn restore_window_bounds(
    app: &AppHandle,
    window: &WebviewWindow,
    bounds: WindowBounds,
) -> tauri::Result<()> {
    let monitors = app
        .available_monitors()?
        .into_iter()
        .map(|monitor| {
            let work_area = monitor.work_area();
            MonitorRect {
                work_area: WindowBounds {
                    x: work_area.position.x,
                    y: work_area.position.y,
                    width: work_area.size.width,
                    height: work_area.size.height,
                },
                scale_factor: monitor.scale_factor(),
            }
        })
        .collect::<Vec<_>>();
    if monitors.is_empty() {
        return Ok(());
    }

    let bounds = clamp_bounds_to_monitors(bounds, &monitors, MIN_WIDTH, MIN_HEIGHT);
    window.set_position(PhysicalPosition::new(bounds.x, bounds.y))?;
    window.set_size(PhysicalSize::new(bounds.width, bounds.height))
}

pub fn capture_and_save_bounds(window: &WebviewWindow, state: &AppState) -> Result<(), String> {
    let capture = || -> tauri::Result<Option<WindowBounds>> {
        if !window.is_visible()? || window.is_minimized()? {
            return Ok(None);
        }
        let position = window.outer_position()?;
        let size = window.outer_size()?;
        if position.x == -32000 || position.y == -32000 || size.width == 0 || size.height == 0 {
            return Ok(None);
        }
        Ok(Some(WindowBounds {
            x: position.x,
            y: position.y,
            width: size.width,
            height: size.height,
        }))
    };
    if let Some(bounds) = capture().map_err(|error| error.to_string())? {
        state.update(|data| data.window_bounds = Some(bounds))?;
    }
    Ok(())
}

pub fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window("main")
        .ok_or_else(|| "Indent window is unavailable".into())
}

pub fn show_window(window: &WebviewWindow) -> Result<(), String> {
    let settings = window.state::<AppState>().settings()?;
    let show = || -> tauri::Result<()> {
        window.set_always_on_top(settings.always_on_top)?;
        if window.is_minimized()? {
            window.unminimize()?;
        }
        window.show()?;
        window.set_focus()?;
        window.emit(WINDOW_SHOWN, ())
    };
    show().map_err(|error| error.to_string())
}

pub fn request_hide_window(window: &WebviewWindow) -> tauri::Result<()> {
    window.emit(WINDOW_HIDE_REQUESTED, ())
}

pub fn hide_window_now(window: &WebviewWindow) -> tauri::Result<()> {
    window.hide()
}

pub fn toggle_window(window: &WebviewWindow) -> Result<(), String> {
    let can_hide = || -> tauri::Result<bool> {
        Ok(window.is_visible()? && !window.is_minimized()? && window.is_focused()?)
    };
    if can_hide().map_err(|error| error.to_string())? {
        request_hide_window(window).map_err(|error| error.to_string())
    } else {
        show_window(window)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PRIMARY: MonitorRect = MonitorRect {
        work_area: bounds(0, 0, 1920, 1040),
        scale_factor: 1.0,
    };

    const fn bounds(x: i32, y: i32, width: u32, height: u32) -> WindowBounds {
        WindowBounds {
            x,
            y,
            width,
            height,
        }
    }

    fn clamp(saved: WindowBounds, monitors: &[MonitorRect]) -> WindowBounds {
        clamp_bounds_to_monitors(saved, monitors, MIN_WIDTH, MIN_HEIGHT)
    }

    #[test]
    fn clamps_to_a_single_monitor_work_area() {
        assert_eq!(
            clamp(bounds(1700, 800, 440, 620), &[PRIMARY]),
            bounds(1480, 420, 440, 620)
        );
    }

    #[test]
    fn brings_unplugged_secondary_monitor_bounds_back_onscreen() {
        assert_eq!(
            clamp(bounds(2240, -50, 440, 620), &[PRIMARY]),
            bounds(1480, 0, 440, 620)
        );
    }

    #[test]
    fn preserves_negative_coordinates_on_a_connected_left_monitor() {
        let left = MonitorRect {
            work_area: bounds(-1600, 80, 1600, 900),
            scale_factor: 1.0,
        };
        let saved = bounds(-1100, 200, 440, 620);
        assert_eq!(clamp(saved, &[PRIMARY, left]), saved);
    }

    #[test]
    fn chooses_the_monitor_with_the_most_overlap() {
        let right = MonitorRect {
            work_area: bounds(1920, 0, 1280, 984),
            scale_factor: 1.0,
        };
        assert_eq!(
            clamp(bounds(1800, 200, 440, 620), &[PRIMARY, right]),
            bounds(1920, 200, 440, 620)
        );
    }

    #[test]
    fn fits_oversized_windows_inside_the_work_area() {
        assert_eq!(
            clamp(bounds(-300, -240, 2600, 2100), &[PRIMARY]),
            PRIMARY.work_area
        );
    }

    #[test]
    fn expands_undersized_windows_using_the_target_monitor_dpi() {
        let scaled = MonitorRect {
            scale_factor: 1.5,
            ..PRIMARY
        };
        assert_eq!(
            clamp(bounds(1800, 900, 100, 100), &[scaled]),
            bounds(1440, 500, 480, 540)
        );
    }

    #[test]
    fn small_work_areas_take_priority_over_the_minimum() {
        let small = MonitorRect {
            work_area: bounds(0, 0, 200, 300),
            scale_factor: 1.0,
        };
        assert_eq!(clamp(bounds(20, 20, 440, 620), &[small]), small.work_area);
    }
}

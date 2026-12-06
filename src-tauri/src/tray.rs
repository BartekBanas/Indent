use tauri::{
    AppHandle, Manager,
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

use crate::{commands, report, window_manager};

const TOGGLE: &str = "toggle";
const ALWAYS_ON_TOP: &str = "always-on-top";
const QUIT: &str = "quit";

struct AlwaysOnTopItem(CheckMenuItem<tauri::Wry>);

pub fn setup(app: &AppHandle, always_on_top: bool) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, TOGGLE, "Show / Hide", true, None::<&str>)?;
    let pinned = CheckMenuItem::with_id(
        app,
        ALWAYS_ON_TOP,
        "Always on Top",
        true,
        always_on_top,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, QUIT, "Quit Indent", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &pinned, &separator, &quit])?;

    TrayIconBuilder::with_id("indent")
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("Indent")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            TOGGLE => toggle_window(app),
            ALWAYS_ON_TOP => report(commands::toggle_always_on_top(app.clone()).map(|_| ())),
            QUIT => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_window(tray.app_handle());
            }
        })
        .build(app)?;

    app.manage(AlwaysOnTopItem(pinned));
    Ok(())
}

pub fn sync_always_on_top(app: &AppHandle, always_on_top: bool) -> tauri::Result<()> {
    app.state::<AlwaysOnTopItem>().0.set_checked(always_on_top)
}

fn toggle_window(app: &AppHandle) {
    report(
        window_manager::main_window(app).and_then(|window| window_manager::toggle_window(&window)),
    );
}

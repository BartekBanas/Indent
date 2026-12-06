use tauri::{AppHandle, plugin::TauriPlugin};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::{models::DEFAULT_SHORTCUT, report, window_manager};

pub fn plugin() -> TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _, event| {
            if event.state == ShortcutState::Pressed {
                report(
                    window_manager::main_window(app)
                        .and_then(|window| window_manager::toggle_window(&window)),
                );
            }
        })
        .build()
}

pub fn validate_shortcut_string(input: &str) -> Result<String, String> {
    let shortcut = parse_shortcut(input)?;
    let mut parts = Vec::new();
    for (modifier, label) in [
        (Modifiers::CONTROL, "Ctrl"),
        (Modifiers::ALT, "Alt"),
        (Modifiers::SHIFT, "Shift"),
        (Modifiers::SUPER, "Super"),
    ] {
        if shortcut.mods.contains(modifier) {
            parts.push(label);
        }
    }
    let code = shortcut.key.to_string();
    let label = code
        .strip_prefix("Key")
        .or_else(|| code.strip_prefix("Digit"))
        .unwrap_or(&code);
    parts.push(label);
    Ok(parts.join("+"))
}

fn parse_shortcut(input: &str) -> Result<Shortcut, String> {
    let input = input
        .split('+')
        .map(|part| {
            let part = part.trim();
            if part.eq_ignore_ascii_case("win") || part.eq_ignore_ascii_case("meta") {
                "Super"
            } else {
                part
            }
        })
        .collect::<Vec<_>>()
        .join("+");
    let shortcut = input
        .parse::<Shortcut>()
        .map_err(|error| format!("Invalid shortcut: {error}"))?;
    if shortcut.mods.is_empty() {
        return Err("A global shortcut needs at least one modifier and a key".into());
    }
    Ok(shortcut)
}

pub fn register_initial_shortcut(app: &AppHandle, saved: &str) {
    let result = parse_shortcut(saved).and_then(|shortcut| register(app, shortcut));
    if let Err(error) = result {
        eprintln!("Indent: {error}");
        if parse_shortcut(saved).ok() != parse_shortcut(DEFAULT_SHORTCUT).ok() {
            report(parse_shortcut(DEFAULT_SHORTCUT).and_then(|shortcut| register(app, shortcut)));
        }
    }
}

pub fn rebind_shortcut(app: &AppHandle, current: &str, next: &str) -> Result<String, String> {
    let normalized = validate_shortcut_string(next)?;
    replace_binding(
        app,
        active_binding(app, current),
        Some(parse_shortcut(&normalized)?),
    )?;
    Ok(normalized)
}

pub fn active_binding(app: &AppHandle, saved: &str) -> Option<Shortcut> {
    [saved, DEFAULT_SHORTCUT]
        .into_iter()
        .filter_map(|input| parse_shortcut(input).ok())
        .find(|shortcut| app.global_shortcut().is_registered(*shortcut))
}

pub fn replace_binding(
    app: &AppHandle,
    current: Option<Shortcut>,
    next: Option<Shortcut>,
) -> Result<(), String> {
    if current == next {
        return Ok(());
    }
    if let Some(current) = current {
        app.global_shortcut()
            .unregister(current)
            .map_err(|error| format!("Could not release global shortcut {current}: {error}"))?;
    }
    if let Some(next) = next
        && let Err(error) = register(app, next)
    {
        if let Some(current) = current
            && let Err(restore_error) = register(app, current)
        {
            return Err(format!(
                "{error}. Previous shortcut could not be restored: {restore_error}"
            ));
        }
        return Err(error);
    }
    Ok(())
}

fn register(app: &AppHandle, shortcut: Shortcut) -> Result<(), String> {
    app.global_shortcut()
        .register(shortcut)
        .map_err(|error| format!("Could not register global shortcut {shortcut}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_case_spacing_modifier_order_and_key_aliases() {
        assert_eq!(
            validate_shortcut_string(" shift + CONTROL + space ").unwrap(),
            DEFAULT_SHORTCUT
        );
        assert_eq!(
            validate_shortcut_string("alt+Ctrl+keyk").unwrap(),
            "Ctrl+Alt+K"
        );
        assert_eq!(validate_shortcut_string("META+digit7").unwrap(), "Super+7");
        assert_eq!(
            validate_shortcut_string("ctrl+option+F12").unwrap(),
            "Ctrl+Alt+F12"
        );
        assert_eq!(
            validate_shortcut_string("Ctrl+Escape").unwrap(),
            "Ctrl+Escape"
        );
    }

    #[test]
    fn recorder_chords_round_trip_through_the_plugin_parser() {
        let keys = ('A'..='Z')
            .chain('0'..='9')
            .map(|key| key.to_string())
            .chain((1..=24).map(|key| format!("F{key}")))
            .chain((0..=9).map(|key| format!("Numpad{key}")))
            .chain(
                [
                    "Space",
                    "Backspace",
                    "Tab",
                    "Enter",
                    "Escape",
                    "CapsLock",
                    "NumLock",
                    "ScrollLock",
                    "PageUp",
                    "PageDown",
                    "End",
                    "Home",
                    "Insert",
                    "Delete",
                    "PrintScreen",
                    "Pause",
                    "ArrowUp",
                    "ArrowDown",
                    "ArrowLeft",
                    "ArrowRight",
                    "AudioVolumeUp",
                    "AudioVolumeDown",
                    "AudioVolumeMute",
                    "MediaPlay",
                    "MediaPause",
                    "MediaPlayPause",
                    "MediaStop",
                    "MediaTrackNext",
                    "MediaTrackPrevious",
                    "Backquote",
                    "Backslash",
                    "BracketLeft",
                    "BracketRight",
                    "Comma",
                    "Equal",
                    "Minus",
                    "Period",
                    "Quote",
                    "Semicolon",
                    "Slash",
                    "NumpadAdd",
                    "NumpadDecimal",
                    "NumpadDivide",
                    "NumpadEnter",
                    "NumpadMultiply",
                    "NumpadSubtract",
                ]
                .map(str::to_owned),
            );
        for key in keys {
            let chord = format!("Ctrl+Alt+Shift+Super+{key}");
            let normalized = validate_shortcut_string(&chord).unwrap();
            assert_eq!(normalized, chord);
            assert_eq!(
                parse_shortcut(&normalized).unwrap(),
                chord.parse::<Shortcut>().unwrap()
            );
        }
    }

    #[test]
    fn rejects_missing_modifiers_or_key() {
        for invalid in ["", "K", "Space", "Ctrl", "Ctrl+Shift", "Ctrl+"] {
            assert!(
                validate_shortcut_string(invalid).is_err(),
                "accepted {invalid:?}"
            );
        }
    }

    #[test]
    fn rejects_unknown_keys_and_malformed_chords() {
        for invalid in [
            "Ctrl+Banana",
            "Ctrl++A",
            "Ctrl+A+B",
            "A+Ctrl",
            "Ctrl+A+Shift",
        ] {
            assert!(
                validate_shortcut_string(invalid).is_err(),
                "accepted {invalid:?}"
            );
        }
    }
}

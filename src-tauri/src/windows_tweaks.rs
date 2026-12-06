//! Safe, reversible per-user Windows shell tweaks.
//!
//! Everything here writes to HKCU only, so it never needs elevation and is
//! removed by signing out or by reverting the values. The UI reads the current
//! state first, so the controls always reflect the real system.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE,
};
use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE};
use winreg::RegKey;

const PERSONALIZE: &str = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
const ADVANCED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced";
const STUCK_RECTS: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3";
const SEARCH: &str = r"Software\Microsoft\Windows\CurrentVersion\Search";
const WINDOW_METRICS: &str = r"Control Panel\Desktop\WindowMetrics";

/// The `Settings` value's byte at index 8 holds the taskbar auto-hide flag.
const AUTO_HIDE_BIT: u8 = 0x08;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsCustomization {
    pub taskbar_alignment: String,
    pub taskbar_auto_hide: bool,
    pub taskbar_search: String,
    pub taskbar_widgets: bool,
    pub taskbar_chat: bool,
    pub taskbar_task_view: bool,
    pub start_recommendations: bool,
    pub start_recent_apps: bool,
    pub transparency: bool,
    pub animations: bool,
    pub dark_mode: bool,
}

/// Result of an apply request. Some values (notably `TaskbarDa` on recent
/// Windows 11 builds) are protected by the OS, so individual writes can fail
/// without blocking the rest. `errors` reports those cases to the UI.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyOutcome {
    pub settings: WindowsCustomization,
    pub errors: Vec<String>,
}

fn get_dword(path: &str, name: &str) -> Option<u32> {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(path)
        .ok()
        .and_then(|key| key.get_value::<u32, _>(name).ok())
}

fn get_string(path: &str, name: &str) -> Option<String> {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(path)
        .ok()
        .and_then(|key| key.get_value::<String, _>(name).ok())
}

fn set_dword(path: &str, name: &str, value: u32) -> Result<(), String> {
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(path)
        .map_err(|error| format!("Could not open {path}: {error}"))?;
    key.set_value(name, &value)
        .map_err(|error| format!("Could not write {name}: {error}"))
}

fn set_string(path: &str, name: &str, value: &str) -> Result<(), String> {
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(path)
        .map_err(|error| format!("Could not open {path}: {error}"))?;
    key.set_value(name, &value.to_string())
        .map_err(|error| format!("Could not write {name}: {error}"))
}

fn read_auto_hide() -> bool {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(STUCK_RECTS)
        .ok()
        .and_then(|key| key.get_raw_value("Settings").ok())
        .and_then(|value| value.bytes.get(8).map(|byte| byte & AUTO_HIDE_BIT != 0))
        .unwrap_or(false)
}

fn write_auto_hide(enabled: bool) -> Result<(), String> {
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(STUCK_RECTS, KEY_READ | KEY_SET_VALUE)
        .map_err(|error| format!("Could not open taskbar settings: {error}"))?;
    let mut value = key
        .get_raw_value("Settings")
        .map_err(|error| format!("Could not read taskbar settings: {error}"))?;
    if value.bytes.len() <= 8 {
        return Err("The taskbar settings value is not in the expected format.".into());
    }
    if enabled {
        value.bytes[8] |= AUTO_HIDE_BIT;
    } else {
        value.bytes[8] &= !AUTO_HIDE_BIT;
    }
    key.set_raw_value("Settings", &value)
        .map_err(|error| format!("Could not write taskbar settings: {error}"))
}

fn broadcast_setting(name: &str) {
    let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
    let mut result = 0usize;
    unsafe {
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(wide.as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            Some(&mut result),
        );
    }
}

pub fn read() -> WindowsCustomization {
    let alignment = match get_dword(ADVANCED, "TaskbarAl") {
        Some(0) => "left",
        _ => "center",
    };
    let search = match get_dword(SEARCH, "SearchboxTaskbarMode") {
        Some(0) => "hidden",
        Some(1) => "icon",
        _ => "box",
    };
    let animations = get_string(WINDOW_METRICS, "MinAnimate")
        .map(|value| value != "0")
        .unwrap_or(true);

    WindowsCustomization {
        taskbar_alignment: alignment.into(),
        taskbar_auto_hide: read_auto_hide(),
        taskbar_search: search.into(),
        taskbar_widgets: get_dword(ADVANCED, "TaskbarDa").unwrap_or(1) != 0,
        taskbar_chat: get_dword(ADVANCED, "TaskbarMn").unwrap_or(0) != 0,
        taskbar_task_view: get_dword(ADVANCED, "ShowTaskViewButton").unwrap_or(1) != 0,
        start_recommendations: get_dword(ADVANCED, "Start_IrisRecommendations").unwrap_or(1) != 0,
        start_recent_apps: get_dword(ADVANCED, "Start_TrackProgs").unwrap_or(1) != 0,
        transparency: get_dword(PERSONALIZE, "EnableTransparency").unwrap_or(1) != 0,
        animations,
        dark_mode: get_dword(PERSONALIZE, "AppsUseLightTheme").unwrap_or(1) == 0,
    }
}

pub fn apply(value: &WindowsCustomization) -> ApplyOutcome {
    let current = read();
    let mut errors: Vec<String> = Vec::new();
    let mut changed = 0usize;

    // Only write values that actually differ. Besides avoiding needless
    // registry churn, this keeps protected-but-unchanged values quiet.
    macro_rules! apply_if {
        ($different:expr, $label:literal, $result:expr) => {
            if $different {
                match $result {
                    Ok(()) => changed += 1,
                    Err(error) => errors.push(format!("{}: {error}", $label)),
                }
            }
        };
    }

    apply_if!(
        value.taskbar_alignment != current.taskbar_alignment,
        "Taskbar alignment",
        set_dword(
            ADVANCED,
            "TaskbarAl",
            if value.taskbar_alignment == "left" {
                0
            } else {
                1
            },
        )
    );
    apply_if!(
        value.taskbar_auto_hide != current.taskbar_auto_hide,
        "Taskbar auto-hide",
        write_auto_hide(value.taskbar_auto_hide)
    );
    apply_if!(
        value.taskbar_search != current.taskbar_search,
        "Search box",
        set_dword(
            SEARCH,
            "SearchboxTaskbarMode",
            match value.taskbar_search.as_str() {
                "hidden" => 0,
                "icon" => 1,
                _ => 2,
            },
        )
    );
    apply_if!(
        value.taskbar_widgets != current.taskbar_widgets,
        "Widgets button",
        set_dword(ADVANCED, "TaskbarDa", value.taskbar_widgets as u32)
    );
    apply_if!(
        value.taskbar_chat != current.taskbar_chat,
        "Chat button",
        set_dword(ADVANCED, "TaskbarMn", value.taskbar_chat as u32)
    );
    apply_if!(
        value.taskbar_task_view != current.taskbar_task_view,
        "Task view button",
        set_dword(
            ADVANCED,
            "ShowTaskViewButton",
            value.taskbar_task_view as u32
        )
    );
    apply_if!(
        value.start_recommendations != current.start_recommendations,
        "Start recommendations",
        set_dword(
            ADVANCED,
            "Start_IrisRecommendations",
            value.start_recommendations as u32,
        )
    );
    apply_if!(
        value.start_recent_apps != current.start_recent_apps,
        "Recently added apps",
        set_dword(ADVANCED, "Start_TrackProgs", value.start_recent_apps as u32)
    );
    apply_if!(
        value.transparency != current.transparency,
        "Transparency",
        set_dword(PERSONALIZE, "EnableTransparency", value.transparency as u32)
    );

    if value.animations != current.animations {
        let mut ok = true;
        if let Err(error) = set_dword(ADVANCED, "TaskbarAnimations", value.animations as u32) {
            errors.push(format!("Animations: {error}"));
            ok = false;
        }
        if let Err(error) = set_string(
            WINDOW_METRICS,
            "MinAnimate",
            if value.animations { "1" } else { "0" },
        ) {
            errors.push(format!("Animations: {error}"));
            ok = false;
        }
        if ok {
            changed += 1;
        }
    }

    if value.dark_mode != current.dark_mode {
        let light = if value.dark_mode { 0 } else { 1 };
        let mut ok = true;
        for name in ["AppsUseLightTheme", "SystemUsesLightTheme"] {
            if let Err(error) = set_dword(PERSONALIZE, name, light) {
                errors.push(format!("Dark mode: {error}"));
                ok = false;
            }
        }
        if ok {
            changed += 1;
        }
    }

    if changed > 0 {
        broadcast_setting("ImmersiveColorSet");
        broadcast_setting("TraySettings");
    }
    ApplyOutcome {
        settings: read(),
        errors,
    }
}

/// Restart Explorer so taskbar changes that Windows only reads at startup take
/// effect, then rebuild Lucent's desktop-attached windows because the shell
/// restart destroys their host windows.
pub fn restart_explorer(app: AppHandle) -> Result<(), String> {
    std::thread::spawn(move || {
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/IM", "explorer.exe"])
            .status();
        std::thread::sleep(Duration::from_millis(1200));
        let _ = std::process::Command::new("explorer.exe").spawn();
        std::thread::sleep(Duration::from_millis(1600));
        let _ = crate::sync_widget_windows(&app, None, true);
        let _ = crate::sync_dock_window(&app);
        let _ = crate::wallpaper::sync(&app);
    });
    Ok(())
}

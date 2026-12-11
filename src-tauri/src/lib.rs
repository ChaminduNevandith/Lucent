//! Lucent application runtime and Tauri command surface.

use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};
use windows::core::BOOL;
use windows::Win32::Devices::Display::{
    DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
    GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
};
use windows::Win32::Foundation::{LPARAM, RECT, RPC_E_CHANGED_MODE};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE};
use winreg::RegKey;
use wmi::WMIConnection;
mod apps;
mod config;
mod diag;
mod fonts;
mod media;
mod models;
mod monitor;
mod plugins;
mod wallpaper;
mod windows_tweaks;

use apps::AppsService;
use media::MediaService;
use models::*;
use monitor::MetricsService;
use plugins::types::{
    InstallResult, NativePreflightReport, PluginCategory, PluginRuntimeData, PluginSnapshotState,
    PluginType, ValidationReport,
};
use plugins::PluginService;

#[derive(Default)]
struct WeatherCache {
    reports: HashMap<String, WeatherReport>,
}

pub struct AppState {
    config: Mutex<AppConfig>,
    metrics: Arc<MetricsService>,
    media: Arc<MediaService>,
    apps: AppsService,
    weather: Mutex<WeatherCache>,
    plugins: Arc<LazyLock<PluginService, Box<dyn FnOnce() -> PluginService + Send + Sync>>>,
    explicit_quit: std::sync::atomic::AtomicBool,
}

fn main_window(app: &AppHandle, show: bool) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        if show {
            window.show().map_err(|e| e.to_string())?;
            window.set_focus().map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    let visible = show;
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Lucent")
        .inner_size(1180.0, 760.0)
        .min_inner_size(980.0, 620.0)
        .decorations(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .resizable(true)
        .visible(visible)
        .build()
        .map_err(|e| format!("Could not create control center: {e}"))?;
    if visible {
        window.set_focus().ok();
    }
    Ok(())
}

fn widget_label(id: &str) -> String {
    let safe: String = id
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' {
                ch
            } else {
                '-'
            }
        })
        .collect();
    format!("widget-{}", safe.trim_matches('-'))
}

const DOCK_WINDOW_WIDTH: u32 = 720;
const DOCK_WINDOW_HEIGHT: u32 = 140;

fn sync_dock_window(app: &AppHandle) -> Result<(), String> {
    let enabled = app
        .state::<AppState>()
        .config
        .lock()
        .unwrap()
        .settings
        .dock_enabled;
    if !enabled {
        if let Some(window) = app.get_webview_window("dock") {
            window
                .close()
                .map_err(|error| format!("Could not close the desktop dock: {error}"))?;
        }
        return Ok(());
    }

    let monitors = get_monitors();
    let monitor = monitors
        .iter()
        .find(|monitor| monitor.is_primary)
        .or_else(|| monitors.first())
        .ok_or_else(|| "Windows did not report any displays for the dock.".to_string())?;
    let width = DOCK_WINDOW_WIDTH.min(monitor.width);
    let x = monitor.x + ((monitor.width - width) / 2) as i32;
    let y = monitor.y + (monitor.height as i32 - DOCK_WINDOW_HEIGHT as i32 - 20).max(0);

    let window = if let Some(window) = app.get_webview_window("dock") {
        window
            .set_size(tauri::Size::Logical(tauri::LogicalSize {
                width: width as f64,
                height: DOCK_WINDOW_HEIGHT as f64,
            }))
            .map_err(|error| format!("Could not size the desktop dock: {error}"))?;
        window
            .set_position(tauri::Position::Logical(tauri::LogicalPosition {
                x: x as f64,
                y: y as f64,
            }))
            .map_err(|error| format!("Could not position the desktop dock: {error}"))?;
        window
    } else {
        WebviewWindowBuilder::new(
            app,
            "dock",
            WebviewUrl::App("index.html?window=dock".into()),
        )
        .title("Lucent Dock")
        .inner_size(width as f64, DOCK_WINDOW_HEIGHT as f64)
        .position(x as f64, y as f64)
        .decorations(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .resizable(false)
        .focusable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible(false)
        .build()
        .map_err(|error| format!("Could not create the desktop dock: {error}"))?
    };

    window
        .show()
        .map_err(|error| format!("Could not show the desktop dock: {error}"))
}

fn widget_geometry_changed(widget: &WidgetInstance, previous: Option<&AppConfig>) -> bool {
    let Some(previous) = previous else {
        return true;
    };
    let Some(old) = previous.widgets.iter().find(|old| old.id == widget.id) else {
        return true;
    };
    old.monitor != widget.monitor
        || old.x != widget.x
        || old.y != widget.y
        || old.width != widget.width
        || old.height != widget.height
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn theme_changes_do_not_trigger_widget_geometry_sync() {
        let previous = AppConfig::new_default();
        let mut next = previous.clone();
        next.theme.accent = "#123456".into();

        assert!(next
            .widgets
            .iter()
            .all(|widget| !widget_geometry_changed(widget, Some(&previous))));

        next.widgets[0].width += 1;
        assert!(widget_geometry_changed(&next.widgets[0], Some(&previous)));
    }
}

fn sync_widget_windows(
    app: &AppHandle,
    previous: Option<&AppConfig>,
    force_geometry: bool,
) -> Result<(), String> {
    let config = app.state::<AppState>().config.lock().unwrap().clone();
    // Use one display snapshot for all widgets in this pass.
    let mut monitors = None;
    let mut failures = Vec::new();
    let widget_labels: HashSet<_> = config
        .widgets
        .iter()
        .map(|widget| widget_label(&widget.id))
        .collect();
    for (label, window) in app.webview_windows() {
        if label.starts_with("widget-") && !widget_labels.contains(&label) {
            if let Err(error) = window.close() {
                crate::diag::log(
                    app,
                    &format!("Could not close removed widget {label}: {error}"),
                );
            }
        }
    }
    for widget in &config.widgets {
        let label = widget_label(&widget.id);
        if let Some(window) = app.get_webview_window(&label) {
            if widget.enabled {
                if force_geometry || widget_geometry_changed(widget, previous) {
                    let monitors = monitors.get_or_insert_with(get_monitors);
                    let monitor = monitors.get(widget.monitor).or_else(|| monitors.first());
                    let (origin_x, origin_y) = monitor.map(|m| (m.x, m.y)).unwrap_or((0, 0));
                    let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize {
                        width: widget.width as f64,
                        height: widget.height as f64,
                    }));
                    let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition {
                        x: (origin_x + widget.x) as f64,
                        y: (origin_y + widget.y) as f64,
                    }));
                }
                let _ = window.set_resizable(true);
                let _ = window.set_always_on_top(widget.always_on_top);
                let _ = window.set_always_on_bottom(widget.desktop_level);
                let _ = window.set_ignore_cursor_events(widget.click_through);
                let _ = window.set_title(&widget.name);
                if let Err(error) = window.show() {
                    failures.push(format!("Could not show {}: {error}", widget.name));
                }
            } else {
                let _ = window.close();
            }
            continue;
        }
        if !widget.enabled {
            continue;
        }
        let monitors = monitors.get_or_insert_with(get_monitors);
        let monitor = monitors.get(widget.monitor).or_else(|| monitors.first());
        let (origin_x, origin_y) = monitor.map(|m| (m.x, m.y)).unwrap_or((0, 0));
        let url = format!("index.html?window=widget&id={}", widget.id);
        let window = match WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url.into()))
            .title(&widget.name)
            .inner_size(widget.width as f64, widget.height as f64)
            .position((origin_x + widget.x) as f64, (origin_y + widget.y) as f64)
            .decorations(false)
            .transparent(true)
            .background_color(tauri::window::Color(0, 0, 0, 0))
            .shadow(false)
            .resizable(true)
            .always_on_top(widget.always_on_top)
            .always_on_bottom(widget.desktop_level)
            .skip_taskbar(true)
            .visible(false)
            .build()
        {
            Ok(window) => window,
            Err(error) => {
                failures.push(format!("{}: {}", widget.name, error));
                continue;
            }
        };
        window.set_ignore_cursor_events(widget.click_through).ok();
        let _ = window.set_min_size(Some(tauri::Size::Logical(tauri::LogicalSize {
            width: 220.0,
            height: 120.0,
        })));
        if let Err(error) = window.show() {
            failures.push(format!("Could not show {}: {error}", widget.name));
        }
    }
    for failure in &failures {
        crate::diag::log(app, &format!("widget window sync failed: {failure}"));
    }
    if failures.is_empty() {
        return Ok(());
    }
    Err(format!(
        "Widget window synchronization failed: {}",
        failures.join("; ")
    ))
}

fn refresh_runtime(app: &AppHandle) {
    let (mode, battery, media_enabled, interval) = {
        let state = app.state::<AppState>();
        let config = state.config.lock().unwrap();
        (
            config.settings.performance_mode,
            config.settings.battery_friendly,
            config
                .widgets
                .iter()
                .any(|w| w.enabled && w.kind == WidgetKind::Media),
            monitor::interval_for(&config),
        )
    };
    let state = app.state::<AppState>();
    state.metrics.set_interval(interval);
    state.media.set_enabled(media_enabled);
    let _ = mode;
    let _ = battery;
}

fn save_config_inner(app: &AppHandle, mut config: AppConfig) -> Result<AppConfig, String> {
    let previous = app.state::<AppState>().config.lock().unwrap().clone();
    let wallpaper_changed = previous.wallpaper.video_path != config.wallpaper.video_path
        || previous.wallpaper.enabled != config.wallpaper.enabled;
    config::sanitize(&mut config);
    config::save(app, &config).map_err(|e| e.to_string())?;
    *app.state::<AppState>().config.lock().unwrap() = config.clone();
    refresh_runtime(app);
    sync_widget_windows(app, Some(&previous), false)?;
    let dock_sync = sync_dock_window(app);
    let wallpaper_sync = if wallpaper_changed {
        wallpaper::sync(app)
    } else {
        Ok(())
    };
    let _ = app.emit("config-changed", &config);
    dock_sync?;
    wallpaper_sync?;
    Ok(config)
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> AppConfig {
    state.config.lock().unwrap().clone()
}

#[tauri::command]
async fn save_config(
    app: AppHandle,
    state: State<'_, AppState>,
    config: AppConfig,
) -> Result<AppConfig, String> {
    drop(state.config.lock());
    save_config_inner(&app, config)
}

#[tauri::command]
async fn reset_config(app: AppHandle) -> Result<AppConfig, String> {
    let previous = app.state::<AppState>().config.lock().unwrap().clone();
    let mut config = AppConfig::new_default();
    config::sanitize(&mut config);
    config::save(&app, &config)?;
    *app.state::<AppState>().config.lock().unwrap() = config.clone();
    if !cfg!(debug_assertions) {
        if let Err(error) = write_startup_entry(config.settings.start_with_windows) {
            crate::diag::log(&app, &format!("startup registration failed: {error}"));
        }
    }
    refresh_runtime(&app);
    sync_widget_windows(&app, Some(&previous), true)?;
    sync_dock_window(&app)?;
    wallpaper::sync(&app)?;
    let _ = app.emit("config-changed", &config);
    Ok(config)
}

#[tauri::command]
async fn open_main_window(app: AppHandle) -> Result<(), String> {
    main_window(&app, true)
}

#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let run_in_background = app
            .state::<AppState>()
            .config
            .lock()
            .unwrap()
            .settings
            .run_in_background;
        if run_in_background {
            window.close().map_err(|e| e.to_string())?;
        } else {
            window.hide().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.state::<AppState>()
        .explicit_quit
        .store(true, std::sync::atomic::Ordering::SeqCst);
    app.exit(0);
}

#[tauri::command]
fn get_monitors() -> Vec<MonitorInfo> {
    monitors_native()
}

#[tauri::command]
fn get_metrics(state: State<'_, AppState>) -> Metrics {
    state.metrics.current()
}

#[tauri::command]
fn subscribe_metrics(state: State<'_, AppState>, enabled: bool, label: Option<String>) {
    let label = label.unwrap_or_else(|| "main".into());
    if enabled {
        state.metrics.subscribe(label.clone());
        state.metrics.start();
    } else {
        state.metrics.unsubscribe(&label);
    }
}

#[tauri::command]
fn get_media(state: State<'_, AppState>) -> MediaInfo {
    state.media.current()
}

#[tauri::command]
fn media_action(state: State<'_, AppState>, action: String) -> Result<MediaInfo, String> {
    state.media.action(&action)
}

#[tauri::command]
async fn list_apps(app: AppHandle, refresh: bool) -> Vec<AppEntry> {
    tauri::async_runtime::spawn_blocking(move || app.state::<AppState>().apps.list(refresh))
        .await
        .unwrap_or_default()
}

#[tauri::command]
fn launch_app(path: String) -> Result<(), String> {
    apps::launch(&path)
}

fn write_startup_entry(enabled: bool) -> Result<(), String> {
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            KEY_READ | KEY_SET_VALUE,
        )
        .map_err(|e| format!("Could not open startup registry: {e}"))?;
    if enabled {
        let exe =
            std::env::current_exe().map_err(|e| format!("Could not resolve executable: {e}"))?;
        let command = format!("\"{}\" --background", exe.to_string_lossy());
        if key.get_value::<String, _>("Lucent").ok().as_deref() != Some(command.as_str()) {
            key.set_value("Lucent", &command)
                .map_err(|e| format!("Could not set startup entry: {e}"))?;
        }
    } else {
        if key.get_value::<String, _>("Lucent").is_ok() {
            let _ = key.delete_value("Lucent");
        }
    }
    Ok(())
}

#[tauri::command]
fn set_start_with_windows(app: AppHandle, enabled: bool) -> Result<bool, String> {
    // Debug builds never touch the HKCU Run key, so the dev executable is not
    // registered for login. Release builds keep the registry in sync.
    if !cfg!(debug_assertions) {
        write_startup_entry(enabled)?;
    }
    let state = app.state::<AppState>();
    let mut config = state.config.lock().unwrap();
    config.settings.start_with_windows = enabled;
    config::save(&app, &config)?;
    Ok(enabled)
}

#[tauri::command]
fn get_start_with_windows(app: AppHandle) -> bool {
    if cfg!(debug_assertions) {
        return app
            .state::<AppState>()
            .config
            .lock()
            .unwrap()
            .settings
            .start_with_windows;
    }
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
        .and_then(|key| key.get_value::<String, _>("Lucent"))
        .is_ok()
}

#[tauri::command]
fn get_windows_customization() -> windows_tweaks::WindowsCustomization {
    windows_tweaks::read()
}

#[tauri::command]
fn apply_windows_customization(
    settings: windows_tweaks::WindowsCustomization,
) -> windows_tweaks::ApplyOutcome {
    windows_tweaks::apply(&settings)
}

#[tauri::command]
fn restart_explorer(app: AppHandle) -> Result<(), String> {
    windows_tweaks::restart_explorer(app)
}

#[tauri::command]
fn persist_widget_bounds(app: AppHandle, label: String) -> Result<(), String> {
    let Some(window) = app.get_webview_window(&label) else {
        return Ok(());
    };
    let state = app.state::<AppState>();
    let mut config = state.config.lock().unwrap();
    let Some(index) = config
        .widgets
        .iter()
        .position(|widget| widget_label(&widget.id) == label)
    else {
        return Ok(());
    };
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let widget = &mut config.widgets[index];
    let monitors = monitors_native();
    let monitor_index = monitor_containing(pos.x, pos.y, &monitors).unwrap_or(widget.monitor);
    let monitor = monitors.get(monitor_index);
    let origin = monitor.map(|m| (m.x, m.y)).unwrap_or((0, 0));
    widget.monitor = monitor_index;
    let snap = widget.settings.get("snapToGrid").and_then(|value| value.as_bool()) == Some(true);
    let x = pos.x - origin.0;
    let y = pos.y - origin.1;
    widget.x = if snap { (x as f64 / 8.0).round() as i32 * 8 } else { x };
    widget.y = if snap { (y as f64 / 8.0).round() as i32 * 8 } else { y };
    widget.width = size.width.max(220);
    widget.height = size.height.max(120);
    if snap && (widget.x != x || widget.y != y) {
        let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
            x: origin.0 + widget.x,
            y: origin.1 + widget.y,
        }));
    }
    drop(config);
    let saved = app.state::<AppState>().config.lock().unwrap().clone();
    config::save(&app, &saved)?;
    let _ = app.emit("config-changed", &saved);
    Ok(())
}

#[tauri::command]
async fn open_widget_settings(app: AppHandle, id: String) -> Result<(), String> {
    let _ = app.emit(
        "navigate",
        NavigatePayload {
            page: Some("widgets".into()),
            widget_id: Some(id),
        },
    );
    open_main_window(app).await
}

#[tauri::command]
async fn browse_directory(
    app: AppHandle,
    path: Option<String>,
) -> Result<FileBrowserDirectory, String> {
    let requested = match path
        .map(|path| path.trim().to_string())
        .filter(|path| !path.is_empty())
    {
        Some(path) => PathBuf::from(path),
        None => match std::env::var_os("USERPROFILE") {
            Some(home) => PathBuf::from(home),
            None => std::env::current_dir()
                .map_err(|error| format!("Could not locate your home folder: {error}"))?,
        },
    };
    let directory = fs::canonicalize(&requested)
        .map_err(|error| format!("Could not open folder {}: {error}", requested.display()))?;
    if !directory.is_dir() {
        return Err(format!("{} is not a folder.", directory.display()));
    }

    let path = directory.to_string_lossy().into_owned();
    let background = app
        .state::<AppState>()
        .config
        .lock()
        .unwrap()
        .folder_backgrounds
        .get(&path)
        .cloned();
    if let Some(background) = background.filter(|background| Path::new(background).is_file()) {
        app.asset_protocol_scope()
            .allow_file(&background)
            .map_err(|error| format!("Could not authorize the folder background: {error}"))?;
    }

    let mut entries = Vec::new();
    for entry in fs::read_dir(&directory)
        .map_err(|error| format!("Could not list folder {}: {error}", directory.display()))?
    {
        let entry = entry.map_err(|error| format!("Could not read a folder entry: {error}"))?;
        let entry_path = entry.path();
        let metadata = entry
            .metadata()
            .map_err(|error| format!("Could not inspect {}: {error}", entry_path.display()))?;
        entries.push(FileBrowserEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            path: entry_path.to_string_lossy().into_owned(),
            is_directory: metadata.is_dir(),
            size: metadata.is_file().then_some(metadata.len()),
        });
    }
    entries.sort_by(|left, right| {
        right
            .is_directory
            .cmp(&left.is_directory)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });

    Ok(FileBrowserDirectory {
        parent_path: directory
            .parent()
            .map(|parent| parent.to_string_lossy().into_owned()),
        path,
        entries,
    })
}

#[tauri::command]
async fn set_folder_background(
    app: AppHandle,
    path: String,
    background_path: Option<String>,
) -> Result<AppConfig, String> {
    let directory = fs::canonicalize(&path)
        .map_err(|error| format!("Could not open folder {}: {error}", path))?;
    if !directory.is_dir() {
        return Err(format!("{} is not a folder.", directory.display()));
    }
    let directory = directory.to_string_lossy().into_owned();
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();

    if let Some(background_path) = background_path {
        let selected = fs::canonicalize(&background_path).map_err(|error| {
            format!(
                "Could not open background image {}: {error}",
                background_path
            )
        })?;
        if !selected.is_file() {
            return Err("The selected folder background is not a file.".into());
        }
        let extension = selected
            .extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp" | "bmp") {
            return Err("Choose a PNG, JPEG, WebP or BMP image.".into());
        }
        let metadata = fs::metadata(&selected)
            .map_err(|error| format!("Could not inspect the background image: {error}"))?;
        if metadata.len() > 20 * 1024 * 1024 {
            return Err("Folder background images must be 20 MB or smaller.".into());
        }
        let selected = selected.to_string_lossy().into_owned();
        app.asset_protocol_scope()
            .allow_file(&selected)
            .map_err(|error| format!("Could not authorize the folder background: {error}"))?;
        config.folder_backgrounds.insert(directory, selected);
    } else {
        config.folder_backgrounds.remove(&directory);
    }

    save_config_inner(&app, config)
}

#[tauri::command]
async fn open_browser_file(path: String) -> Result<(), String> {
    let file = fs::canonicalize(&path)
        .map_err(|error| format!("Could not open file {}: {error}", path))?;
    if !file.is_file() {
        return Err(format!("{} is not a file.", file.display()));
    }
    let file = file.to_string_lossy().into_owned();
    apps::launch(&file)
}

#[tauri::command]
async fn set_wallpaper(app: AppHandle, path: String) -> Result<AppConfig, String> {
    let path = fs::canonicalize(&path)
        .map_err(|error| format!("Could not open wallpaper video {}: {error}", path))?
        .to_string_lossy()
        .into_owned();
    wallpaper::validate_video_path(&path)?;
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(|error| format!("Could not authorize the wallpaper preview: {error}"))?;
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    if !config
        .wallpaper
        .saved_videos
        .iter()
        .any(|saved| saved.eq_ignore_ascii_case(&path))
    {
        config.wallpaper.saved_videos.push(path.clone());
    }
    config.wallpaper.video_path = Some(path);
    config.wallpaper.enabled = true;
    config.wallpaper.paused = false;
    save_config_inner(&app, config)
}

#[tauri::command]
async fn remove_saved_wallpaper(app: AppHandle, path: String) -> Result<AppConfig, String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("Choose a saved wallpaper to remove.".into());
    }
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let saved_count = config.wallpaper.saved_videos.len();
    config
        .wallpaper
        .saved_videos
        .retain(|saved| !saved.eq_ignore_ascii_case(path));
    if config.wallpaper.saved_videos.len() == saved_count {
        return Err("That wallpaper is not in the saved list.".into());
    }

    if config
        .wallpaper
        .video_path
        .as_deref()
        .is_some_and(|active| active.eq_ignore_ascii_case(path))
    {
        config.wallpaper.video_path = None;
        config.wallpaper.enabled = false;
        config.wallpaper.paused = false;
    }
    save_config_inner(&app, config)
}

#[tauri::command]
async fn set_wallpaper_playback(app: AppHandle, action: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    match action.as_str() {
        "play" => {
            let path = config
                .wallpaper
                .video_path
                .as_deref()
                .ok_or_else(|| "Choose a video before starting the wallpaper.".to_string())?;
            wallpaper::validate_video_path(path)?;
            config.wallpaper.enabled = true;
            config.wallpaper.paused = false;
        }
        "pause" if config.wallpaper.enabled => config.wallpaper.paused = true,
        "stop" => {
            config.wallpaper.enabled = false;
            config.wallpaper.paused = false;
        }
        "pause" => return Err("The wallpaper is not playing.".into()),
        _ => return Err("Unknown wallpaper playback action.".into()),
    }
    save_config_inner(&app, config)
}

#[tauri::command]
async fn set_wallpaper_restore_on_startup(
    app: AppHandle,
    restore_on_startup: bool,
) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    config.wallpaper.restore_on_startup = restore_on_startup;
    save_config_inner(&app, config)
}

#[tauri::command]
async fn set_widget_enabled(
    app: AppHandle,
    id: String,
    enabled: bool,
) -> Result<AppConfig, String> {
    let previous = app.state::<AppState>().config.lock().unwrap().clone();
    let mut config = previous.clone();
    let widget = config
        .widgets
        .iter_mut()
        .find(|widget| widget.id == id)
        .ok_or_else(|| format!("Widget not found: {id}"))?;
    widget.enabled = enabled;
    match save_config_inner(&app, config) {
        Ok(config) => Ok(config),
        Err(error) => {
            if let Err(rollback_error) = save_config_inner(&app, previous) {
                crate::diag::log(
                    &app,
                    &format!("widget enable rollback failed: {rollback_error}"),
                );
            }
            Err(error)
        }
    }
}

#[tauri::command]
async fn add_widget(app: AppHandle, kind: String) -> Result<AppConfig, String> {
    let kind = match kind.as_str() {
        "clock" => WidgetKind::Clock,
        "system" => WidgetKind::System,
        "media" => WidgetKind::Media,
        "weather" => WidgetKind::Weather,
        "calendar" => WidgetKind::Calendar,
        "launcher" => WidgetKind::Launcher,
        "macdock" => WidgetKind::Macdock,
        "quick" => WidgetKind::Quick,
        _ => return Err("Unknown widget kind".into()),
    };
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let id = config::next_widget_id(&config, kind);
    config.widgets.push(make_widget(kind, true, Some(id)));
    save_config_inner(&app, config)
}

#[tauri::command]
fn add_plugin_widget(app: AppHandle, plugin_id: String) -> Result<AppConfig, String> {
    let plugin_state = app.state::<AppState>().plugins.snapshot_state();
    let plugin = plugin_state
        .installed
        .into_iter()
        .find(|plugin| plugin.manifest.id == plugin_id)
        .ok_or_else(|| format!("Plugin '{plugin_id}' is not installed."))?;
    if !plugin.enabled || plugin.status != plugins::types::PluginStatus::Ready {
        return Err(format!(
            "Plugin '{}' must be enabled and ready to add it as a widget.",
            plugin.manifest.name
        ));
    }
    if plugin.manifest.plugin_type != PluginType::Frontend {
        return Err("Only declarative frontend plugins can be added as desktop widgets.".into());
    }
    if !matches!(
        plugin.manifest.category,
        PluginCategory::DesktopWidget | PluginCategory::SystemMonitor
    ) {
        return Err(
            "Only desktop-widget and system-monitor plugins can be added to the Widget Library."
                .into(),
        );
    }
    if !plugin.ui.as_ref().is_some_and(|ui| !ui.elements.is_empty()) {
        return Err(format!(
            "Plugin '{}' does not provide a renderable widget view.",
            plugin.manifest.name
        ));
    }

    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    if let Some(existing) = config
        .widgets
        .iter_mut()
        .find(|widget| widget.plugin_id.as_deref() == Some(plugin_id.as_str()))
    {
        existing.enabled = true;
        return save_config_inner(&app, config);
    }

    let kind = WidgetKind::Plugin;
    let (width, height, _, _) = kind.size();
    let (x, y) = kind.position();
    let slug = config::slug(&plugin_id);
    let mut index = 1;
    let id = loop {
        let candidate = format!("plugin-{slug}-{index}");
        if !config.widgets.iter().any(|widget| widget.id == candidate) {
            break candidate;
        }
        index += 1;
    };
    config.widgets.push(WidgetInstance {
        id,
        kind,
        plugin_id: Some(plugin_id),
        name: plugin.manifest.name,
        enabled: true,
        monitor: 0,
        x,
        y,
        width,
        height,
        desktop_level: true,
        always_on_top: false,
        click_through: false,
        opacity: 1.0,
        settings: kind.default_settings(),
    });
    save_config_inner(&app, config)
}

#[tauri::command]
async fn remove_widget(app: AppHandle, id: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    config.widgets.retain(|w| w.id != id);
    if let Some(window) = app.get_webview_window(&widget_label(&id)) {
        window.close().ok();
    }
    save_config_inner(&app, config)
}

#[tauri::command]
async fn set_performance_mode(app: AppHandle, mode: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    config.settings.performance_mode = match mode.as_str() {
        "performance" => PerformanceMode::Performance,
        "visual" => PerformanceMode::Visual,
        "work" => PerformanceMode::Work,
        "gaming" => PerformanceMode::Gaming,
        "balanced" | _ => PerformanceMode::Balanced,
    };
    save_config_inner(&app, config)
}

#[tauri::command]
async fn apply_preset(app: AppHandle, key: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let Some(preset) = config::preset(&key) else {
        return Err("Unknown theme preset".into());
    };
    config::apply_theme_preset(&mut config, &preset);
    save_config_inner(&app, config)
}

#[tauri::command]
async fn save_layout(app: AppHandle, name: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let id = format!("layout-{}", config::timestamp_id());
    let layout = Layout {
        id: id.clone(),
        name,
        created_at: chrono::Local::now().to_rfc3339(),
        widgets: config.widgets.clone(),
    };
    config.layouts.push(layout);
    config.layouts.truncate(32);
    config.active_layout = Some(id);
    save_config_inner(&app, config)
}

#[tauri::command]
async fn load_layout(app: AppHandle, id: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let Some(layout) = config.layouts.iter().find(|l| l.id == id).cloned() else {
        return Err("Layout not found".into());
    };
    for saved in layout.widgets {
        if let Some(widget) = config.widgets.iter_mut().find(|w| w.id == saved.id) {
            *widget = saved;
        }
    }
    config.active_layout = Some(id);
    save_config_inner(&app, config)
}

#[tauri::command]
async fn delete_layout(app: AppHandle, id: String) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    config.layouts.retain(|layout| layout.id != id);
    if config.active_layout.as_deref() == Some(&id) {
        config.active_layout = None;
    }
    save_config_inner(&app, config)
}

#[tauri::command]
async fn rename_layout(app: AppHandle, id: String, name: String) -> Result<AppConfig, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Layout name cannot be empty".into());
    }
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let layout = config
        .layouts
        .iter_mut()
        .find(|layout| layout.id == id)
        .ok_or_else(|| "Layout not found".to_string())?;
    layout.name = name.chars().take(40).collect();
    save_config_inner(&app, config)
}

#[tauri::command]
async fn update_layout(
    app: AppHandle,
    id: String,
    widgets: Vec<WidgetInstance>,
) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    let layout = config
        .layouts
        .iter_mut()
        .find(|layout| layout.id == id)
        .ok_or_else(|| "Layout not found".to_string())?;
    layout.widgets = widgets;
    save_config_inner(&app, config)
}

#[tauri::command]
async fn reset_layout(app: AppHandle) -> Result<AppConfig, String> {
    let mut config = app.state::<AppState>().config.lock().unwrap().clone();
    config::reset_widget_geometry(&mut config);
    save_config_inner(&app, config)
}

#[derive(Debug, Deserialize)]
struct GeoApiResult {
    name: Option<String>,
    country: Option<String>,
    admin1: Option<String>,
    latitude: f64,
    longitude: f64,
}

#[derive(Debug, Deserialize)]
struct GeoApiResponse {
    results: Option<Vec<GeoApiResult>>,
}

#[tauri::command]
async fn search_location(query: String) -> Result<Vec<GeoResult>, String> {
    let query = query.trim();
    if query.len() < 2 {
        return Ok(Vec::new());
    }
    let url = format!(
        "https://geocoding-api.open-meteo.com/v1/search?name={}&count=5&language=en&format=json",
        query
    );
    let response: GeoApiResponse = reqwest::Client::new()
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Location search failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Location search failed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Could not decode location results: {e}"))?;
    Ok(response
        .results
        .unwrap_or_default()
        .into_iter()
        .map(|r| GeoResult {
            name: r.name.unwrap_or_default(),
            country: r.country.unwrap_or_default(),
            admin1: r.admin1,
            latitude: r.latitude,
            longitude: r.longitude,
        })
        .collect())
}

#[derive(Debug, Deserialize)]
struct OpenMeteoResponse {
    current: OpenMeteoCurrent,
    daily: OpenMeteoDaily,
}

#[derive(Debug, Deserialize)]
struct OpenMeteoCurrent {
    temperature_2m: f64,
    apparent_temperature: f64,
    relative_humidity_2m: u64,
    weather_code: i64,
    wind_speed_10m: f64,
    is_day: i64,
}

#[derive(Debug, Deserialize)]
struct OpenMeteoDaily {
    time: Vec<String>,
    weather_code: Vec<i64>,
    temperature_2m_max: Vec<f64>,
    temperature_2m_min: Vec<f64>,
    precipitation_probability_max: Vec<f64>,
}

fn weather_description(code: i64) -> &'static str {
    match code {
        0 => "Clear",
        1 => "Mostly clear",
        2 => "Partly cloudy",
        3 => "Overcast",
        45 | 48 => "Fog",
        51..=57 => "Drizzle",
        61..=67 => "Rain",
        71..=77 => "Snow",
        80..=82 => "Showers",
        85..=86 => "Snow showers",
        _ => "Thunderstorm",
    }
}

#[tauri::command]
async fn get_weather(
    app: AppHandle,
    widget_id: String,
    force: bool,
) -> Result<WeatherReport, String> {
    let state = app.state::<AppState>();
    let (latitude, longitude, name, units) = {
        let config = state.config.lock().unwrap();
        let widget = config
            .widgets
            .iter()
            .find(|w| w.id == widget_id)
            .ok_or_else(|| "Weather widget not found".to_string())?;
        let location = widget
            .settings
            .get("location")
            .and_then(|v| v.as_object())
            .ok_or_else(|| "Choose a location for this weather widget".to_string())?;
        let latitude = location
            .get("latitude")
            .and_then(|v| v.as_f64())
            .ok_or_else(|| "Weather location is missing latitude".to_string())?;
        let longitude = location
            .get("longitude")
            .and_then(|v| v.as_f64())
            .ok_or_else(|| "Weather location is missing longitude".to_string())?;
        let name = location
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Local")
            .to_string();
        let units = widget
            .settings
            .get("units")
            .and_then(|v| v.as_str())
            .unwrap_or("metric")
            .to_string();
        (latitude, longitude, name, units)
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if !force {
        if let Some(cached) = state
            .weather
            .lock()
            .unwrap()
            .reports
            .get(&widget_id)
            .cloned()
        {
            if now.saturating_sub(cached.fetched_at) < 15 * 60 {
                return Ok(cached);
            }
        }
    }
    let temperature_unit = if units == "imperial" {
        "fahrenheit"
    } else {
        "celsius"
    };
    let wind_unit = if units == "imperial" { "mph" } else { "kmh" };
    let url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={latitude}&longitude={longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit={temperature_unit}&wind_speed_unit={wind_unit}&timezone=auto&forecast_days=4"
    );
    let data: OpenMeteoResponse = reqwest::Client::new()
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Weather request failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Weather provider returned an error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Could not decode weather data: {e}"))?;
    let mut daily = Vec::new();
    for index in 0..data.daily.time.len().min(4) {
        daily.push(WeatherDay {
            date: data.daily.time[index].clone(),
            code: data.daily.weather_code.get(index).copied().unwrap_or(0),
            description: weather_description(
                data.daily.weather_code.get(index).copied().unwrap_or(0),
            )
            .to_string(),
            min: data
                .daily
                .temperature_2m_min
                .get(index)
                .copied()
                .unwrap_or(0.0),
            max: data
                .daily
                .temperature_2m_max
                .get(index)
                .copied()
                .unwrap_or(0.0),
            precipitation: data
                .daily
                .precipitation_probability_max
                .get(index)
                .copied()
                .unwrap_or(0.0),
        });
    }
    let report = WeatherReport {
        location: name,
        units,
        current: WeatherCurrent {
            temperature: data.current.temperature_2m,
            apparent: data.current.apparent_temperature,
            humidity: data.current.relative_humidity_2m as f64,
            wind: data.current.wind_speed_10m,
            code: data.current.weather_code,
            description: weather_description(data.current.weather_code).to_string(),
            is_day: data.current.is_day != 0,
        },
        daily,
        fetched_at: now,
        stale: false,
    };
    state
        .weather
        .lock()
        .unwrap()
        .reports
        .insert(widget_id, report.clone());
    Ok(report)
}

#[tauri::command]
fn get_app_info(app: AppHandle) -> AppInfo {
    let build = if cfg!(debug_assertions) {
        "debug"
    } else {
        "release"
    }
    .into();
    AppInfo {
        version: env!("CARGO_PKG_VERSION").into(),
        config_path: config::config_path(&app).to_string_lossy().into_owned(),
        log_path: config::log_path(&app).to_string_lossy().into_owned(),
        build,
    }
}

#[tauri::command]
fn get_volume() -> VolumeInfo {
    match endpoint_volume() {
        Ok(volume) => volume,
        Err(_) => VolumeInfo {
            volume: 0.0,
            muted: false,
            available: false,
        },
    }
}

#[tauri::command]
fn set_volume(volume: f64) -> Result<VolumeInfo, String> {
    let level = volume.clamp(0.0, 1.0);
    with_endpoint_volume(|endpoint| {
        unsafe {
            endpoint
                .SetMasterVolumeLevelScalar(level as f32, std::ptr::null())
                .map_err(|e| format!("Could not set Windows volume: {e}"))?;
        }
        read_endpoint_volume(endpoint)
    })
}

#[tauri::command]
fn set_muted(muted: bool) -> Result<VolumeInfo, String> {
    with_endpoint_volume(|endpoint| {
        unsafe {
            endpoint
                .SetMute(muted, std::ptr::null())
                .map_err(|e| format!("Could not change Windows mute state: {e}"))?;
        }
        read_endpoint_volume(endpoint)
    })
}

struct ComApartment(bool);

impl Drop for ComApartment {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

fn with_endpoint_volume<T>(
    operation: impl FnOnce(&IAudioEndpointVolume) -> Result<T, String>,
) -> Result<T, String> {
    let initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok();
    let uninitialize = match initialized {
        Ok(()) => true,
        Err(error) if error.code() == RPC_E_CHANGED_MODE => false,
        Err(error) => return Err(format!("Could not initialize Windows audio: {error}")),
    };
    let _apartment = ComApartment(uninitialize);
    let endpoint = unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| format!("Could not access Windows audio devices: {e}"))?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("Could not find the default output device: {e}"))?;
        let endpoint: IAudioEndpointVolume = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| format!("Could not activate the volume endpoint: {e}"))?;
        endpoint
    };
    operation(&endpoint)
}

fn endpoint_volume() -> Result<VolumeInfo, String> {
    with_endpoint_volume(read_endpoint_volume)
}

fn read_endpoint_volume(endpoint: &IAudioEndpointVolume) -> Result<VolumeInfo, String> {
    let volume = unsafe { endpoint.GetMasterVolumeLevelScalar() }
        .map_err(|e| format!("Could not read Windows volume: {e}"))?
        .clamp(0.0, 1.0);
    let muted = unsafe { endpoint.GetMute() }
        .map_err(|e| format!("Could not read Windows mute state: {e}"))?
        .as_bool();
    Ok(VolumeInfo {
        volume: volume as f64,
        muted,
        available: true,
    })
}

#[tauri::command]
fn get_brightness() -> BrightnessInfo {
    if let Ok(wmi) = WMIConnection::with_namespace_path("ROOT\\WMI") {
        #[derive(Debug, serde::Deserialize)]
        #[allow(non_snake_case)]
        struct Brightness {
            #[serde(rename = "CurrentBrightness", default)]
            CurrentBrightness: Option<u32>,
        }
        if let Ok(rows) =
            wmi.raw_query::<Brightness>("SELECT CurrentBrightness FROM WmiMonitorBrightness")
        {
            if let Some(value) = rows.into_iter().filter_map(|r| r.CurrentBrightness).next() {
                return BrightnessInfo {
                    brightness: (value as f64).clamp(0.0, 100.0),
                    available: true,
                };
            }
        }
    }
    if let Some(brightness) = ddc_brightness() {
        return BrightnessInfo {
            brightness,
            available: true,
        };
    }
    BrightnessInfo {
        brightness: 0.0,
        available: false,
    }
}

#[tauri::command]
fn set_brightness(requested: f64) -> Result<BrightnessInfo, String> {
    let brightness = requested.clamp(0.0, 100.0).round() as u32;
    if matches!(set_wmi_brightness(brightness), Ok(true)) || set_ddc_brightness(brightness) {
        return Ok(get_brightness());
    }
    Err(
        "Windows could not change brightness through WMI or DDC/CI. Check that the display supports software brightness control."
            .into(),
    )
}

fn set_wmi_brightness(brightness: u32) -> Result<bool, String> {
    let wmi = WMIConnection::with_namespace_path("ROOT\\WMI")
        .map_err(|e| format!("Could not access display brightness: {e}"))?;
    #[derive(Debug, serde::Deserialize)]
    #[allow(non_snake_case)]
    struct BrightnessMethods {
        #[serde(rename = "__PATH", default)]
        Path: Option<String>,
    }
    let rows: Vec<BrightnessMethods> =
        wmi.raw_query("SELECT * FROM WmiMonitorBrightnessMethods")
            .map_err(|e| format!("Could not query brightness controls: {e}"))?;
    let paths: Vec<String> = rows.into_iter().filter_map(|row| row.Path).collect();
    if paths.is_empty() {
        return Ok(false);
    }
    let mut changed = false;
    for path in paths {
        let method = wmi
            .get_object("WmiMonitorBrightnessMethods")
            .map_err(|e| format!("Could not prepare brightness command: {e}"))?
            .get_method("WmiSetBrightness")
            .map_err(|e| format!("Could not prepare brightness command: {e}"))?
            .ok_or_else(|| "Windows does not expose WmiSetBrightness.".to_string())?;
        let params = method
            .spawn_instance()
            .map_err(|e| format!("Could not prepare brightness command: {e}"))?;
        params
            .put_property("Timeout", 1u32)
            .map_err(|e| e.to_string())?;
        params
            .put_property("Brightness", brightness)
            .map_err(|e| e.to_string())?;
        if wmi
            .exec_method(path, "WmiSetBrightness", Some(&params))
            .is_ok()
        {
            changed = true;
        }
    }
    Ok(changed)
}

fn physical_monitors() -> Vec<PHYSICAL_MONITOR> {
    unsafe extern "system" fn callback(
        handle: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let output = unsafe { &mut *(lparam.0 as *mut Vec<PHYSICAL_MONITOR>) };
        let mut count = 0;
        if unsafe { GetNumberOfPhysicalMonitorsFromHMONITOR(handle, &mut count) }.is_err() {
            return BOOL(1);
        }
        let mut monitors = vec![PHYSICAL_MONITOR::default(); count as usize];
        if unsafe { GetPhysicalMonitorsFromHMONITOR(handle, &mut monitors) }.is_ok() {
            output.extend(monitors);
        }
        BOOL(1)
    }

    unsafe {
        let mut monitors = Vec::new();
        let output = &mut monitors as *mut Vec<PHYSICAL_MONITOR>;
        let _ = EnumDisplayMonitors(None, None, Some(callback), LPARAM(output as isize));
        monitors
    }
}

fn ddc_brightness() -> Option<f64> {
    let monitors = physical_monitors();
    let mut brightness = None;
    unsafe {
        for monitor in &monitors {
            let mut minimum = 0;
            let mut current = 0;
            let mut maximum = 0;
            if GetMonitorBrightness(
                monitor.hPhysicalMonitor,
                &mut minimum,
                &mut current,
                &mut maximum,
            ) != 0
                && maximum > minimum
            {
                brightness = Some(
                    ((current.saturating_sub(minimum)) as f64 * 100.0 / (maximum - minimum) as f64)
                        .clamp(0.0, 100.0),
                );
                break;
            }
        }
        if !monitors.is_empty() {
            let _ = DestroyPhysicalMonitors(&monitors);
        }
    }
    brightness
}

fn set_ddc_brightness(requested: u32) -> bool {
    let monitors = physical_monitors();
    let mut changed = false;
    unsafe {
        for monitor in &monitors {
            let mut minimum = 0;
            let mut current = 0;
            let mut maximum = 0;
            if GetMonitorBrightness(
                monitor.hPhysicalMonitor,
                &mut minimum,
                &mut current,
                &mut maximum,
            ) != 0
                && maximum > minimum
            {
                let target = minimum
                    + ((maximum - minimum) as f64 * requested as f64 / 100.0).round() as u32;
                changed |= SetMonitorBrightness(monitor.hPhysicalMonitor, target) != 0;
            }
        }
        if !monitors.is_empty() {
            let _ = DestroyPhysicalMonitors(&monitors);
        }
    }
    changed
}

#[tauri::command]
fn open_windows_settings(_page: String) -> Result<(), String> {
    let uri = match _page.as_str() {
        "network" => "ms-settings:network",
        "bluetooth" => "ms-settings:bluetooth",
        "power" => "ms-settings:powersleep",
        "display" => "ms-settings:display",
        "sound" => "ms-settings:sound",
        "battery" => "ms-settings:batterysaver",
        _ => "ms-settings:",
    };
    apps::open_uri(uri)
}

/* -------------------------------------------------------------------------- */
/* Plugin platform commands                                                   */
/* -------------------------------------------------------------------------- */

#[tauri::command]
fn get_plugin_state(state: State<'_, AppState>) -> PluginSnapshotState {
    state.plugins.snapshot_state()
}

#[tauri::command]
async fn refresh_plugin_catalogue(app: AppHandle) -> Result<PluginSnapshotState, String> {
    let plugins = app.state::<AppState>().plugins.clone();
    plugins.refresh_catalogue().await
}

#[tauri::command]
async fn install_plugin(
    app: AppHandle,
    id: String,
    version: Option<String>,
) -> Result<InstallResult, String> {
    let plugins = app.state::<AppState>().plugins.clone();
    plugins
        .install_from_catalogue(&id, version.as_deref())
        .await
}

#[tauri::command]
async fn install_local_plugin(
    app: AppHandle,
    path: String,
    confirm_unsigned: bool,
) -> Result<InstallResult, String> {
    let plugins = app.state::<AppState>().plugins.clone();
    plugins.install_local(&path, confirm_unsigned).await
}

#[tauri::command]
fn uninstall_plugin(
    state: State<'_, AppState>,
    id: String,
    force: bool,
) -> Result<PluginSnapshotState, String> {
    state.plugins.uninstall(&id, force)
}

#[tauri::command]
fn set_plugin_enabled(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<PluginSnapshotState, String> {
    state.plugins.set_enabled(&id, enabled)
}

#[tauri::command]
fn save_plugin_settings(
    state: State<'_, AppState>,
    id: String,
    settings: serde_json::Map<String, Value>,
) -> Result<PluginSnapshotState, String> {
    state.plugins.save_settings(&id, settings)
}

#[tauri::command]
fn rollback_plugin(
    state: State<'_, AppState>,
    id: String,
    snapshot_id: String,
) -> Result<PluginSnapshotState, String> {
    state.plugins.rollback(&id, &snapshot_id)
}

#[tauri::command]
fn verify_plugin(state: State<'_, AppState>, id: String) -> Result<ValidationReport, String> {
    state.plugins.verify_installed(&id)
}

#[tauri::command]
fn plugin_native_preflight(
    state: State<'_, AppState>,
    id: String,
) -> Result<NativePreflightReport, String> {
    state.plugins.native_preflight(&id)
}

#[tauri::command]
fn set_plugin_allow_unsigned(
    state: State<'_, AppState>,
    allow: bool,
) -> Result<PluginSnapshotState, String> {
    state.plugins.set_allow_unsigned(allow)
}

#[tauri::command]
fn set_plugin_native_consent(
    state: State<'_, AppState>,
    consented: bool,
) -> Result<PluginSnapshotState, String> {
    state.plugins.set_native_consent(consented)
}

/// Returns only the declarative data sources that an enabled plugin declared
/// and that the host resolved. Plugin view files cannot invoke Tauri commands;
/// this is the single, permission-gated data bridge.
#[tauri::command]
fn plugin_runtime_data(
    state: State<'_, AppState>,
    id: String,
) -> Result<PluginRuntimeData, String> {
    let sources = state.plugins.runtime_sources(&id)?;
    let metrics = if sources
        .iter()
        .any(|source| source.starts_with("system.metrics."))
    {
        Some(state.metrics.current())
    } else {
        None
    };
    let mut values = serde_json::Map::new();
    for source in &sources {
        match source.as_str() {
            "time.now" => {
                values.insert(
                    source.clone(),
                    Value::String(chrono::Local::now().to_rfc3339()),
                );
            }
            "system.metrics.cpu" => {
                if let Some(metrics) = &metrics {
                    values.insert(source.clone(), json!(metrics.cpu));
                }
            }
            "system.metrics.ram" => {
                if let Some(metrics) = &metrics {
                    values.insert(source.clone(), json!(metrics.ram_percent));
                }
            }
            "system.metrics.gpu" => {
                if let Some(metrics) = &metrics {
                    values.insert(source.clone(), json!(metrics.gpu));
                }
            }
            "system.metrics.disk" => {
                if let Some(metrics) = &metrics {
                    let percent = if metrics.disk_total > 0 {
                        (metrics.disk_used as f64 / metrics.disk_total as f64) * 100.0
                    } else {
                        0.0
                    };
                    values.insert(source.clone(), json!(percent));
                }
            }
            "system.metrics.network" => {
                if let Some(metrics) = &metrics {
                    values.insert(
                        source.clone(),
                        json!({
                            "downloadBps": metrics.download_bps,
                            "uploadBps": metrics.upload_bps,
                        }),
                    );
                }
            }
            "media.now-playing" => {
                let media = state.media.current();
                values.insert(
                    source.clone(),
                    serde_json::to_value(media).unwrap_or(Value::Null),
                );
            }
            "system.volume" => {
                let volume = endpoint_volume().unwrap_or(VolumeInfo {
                    volume: 0.0,
                    muted: false,
                    available: false,
                });
                values.insert(
                    source.clone(),
                    serde_json::to_value(volume).unwrap_or(Value::Null),
                );
            }
            "system.brightness" => {
                let brightness = get_brightness();
                values.insert(
                    source.clone(),
                    serde_json::to_value(brightness).unwrap_or(Value::Null),
                );
            }
            "system.apps" => {
                let names: Vec<String> = state
                    .apps
                    .list(false)
                    .into_iter()
                    .take(80)
                    .map(|app| app.name)
                    .collect();
                values.insert(source.clone(), json!(names));
            }
            _ => {}
        }
    }
    Ok(PluginRuntimeData {
        plugin_id: id,
        generated_at: plugins::types::now_iso(),
        values,
    })
}

fn monitors_native() -> Vec<MonitorInfo> {
    unsafe {
        let mut list: Vec<MonitorInfo> = Vec::new();
        unsafe extern "system" fn callback(
            handle: HMONITOR,
            _hdc: HDC,
            _rect: *mut RECT,
            lparam: LPARAM,
        ) -> BOOL {
            let output = lparam.0 as *mut Vec<MonitorInfo>;
            let mut info = MONITORINFOEXW::default();
            info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
            if GetMonitorInfoW(handle, &mut info.monitorInfo as *mut MONITORINFO).as_bool() {
                let rect = info.monitorInfo.rcMonitor;
                let is_primary = info.monitorInfo.dwFlags & 1 != 0;
                let name = String::from_utf16_lossy(&info.szDevice)
                    .trim_matches('\0')
                    .to_string();
                (*output).push(MonitorInfo {
                    index: (*output).len(),
                    name,
                    x: rect.left,
                    y: rect.top,
                    width: (rect.right - rect.left) as u32,
                    height: (rect.bottom - rect.top) as u32,
                    scale_factor: 1.0,
                    is_primary,
                });
            }
            BOOL(1)
        }
        let ptr = &mut list as *mut Vec<MonitorInfo>;
        let _ = EnumDisplayMonitors(None, None, Some(callback), LPARAM(ptr as isize));
        for monitor in &mut list {
            monitor.scale_factor = if monitor.is_primary { 1.0 } else { 1.0 };
        }
        if let Some(primary) = list.iter().position(|m| m.is_primary) {
            list.swap(0, primary);
            for (index, monitor) in list.iter_mut().enumerate() {
                monitor.index = index;
            }
        }
        list
    }
}

fn monitor_containing(x: i32, y: i32, monitors: &[MonitorInfo]) -> Option<usize> {
    monitors
        .iter()
        .position(|m| x >= m.x && x < m.x + m.width as i32 && y >= m.y && y < m.y + m.height as i32)
}

fn build_tray(app: &AppHandle) -> Result<(), String> {
    let open = MenuItem::with_id(app, "open", "Open Lucent", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let quit =
        MenuItem::with_id(app, "quit", "Quit", true, None::<&str>).map_err(|e| e.to_string())?;
    let menu = Menu::with_items(app, &[&open, &quit]).map_err(|e| e.to_string())?;
    let mut builder = TrayIconBuilder::with_id("lucent-tray")
        .menu(&menu)
        .tooltip("Lucent");
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => {
                if let Err(error) = main_window(app, true) {
                    crate::diag::log(app, &format!("could not reopen main window from tray: {error}"));
                }
            }
            "quit" => {
                app.state::<AppState>()
                    .explicit_quit
                    .store(true, std::sync::atomic::Ordering::SeqCst);
                app.exit(0);
            }
            _ => {}
        })
        .build(app)
        .map_err(|e| format!("Could not create tray icon: {e}"))?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if args.iter().any(|argument| argument == "--background") {
                return;
            }
            if let Err(error) = main_window(app, true) {
                crate::diag::log(app, &format!("could not reopen main window from second launch: {error}"));
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let startup = Instant::now();
            diag::init(app.handle());
            crate::diag::log(app.handle(), "startup: process setup began");
            let mut config = config::load(app.handle());
            if let Err(error) =
                wallpaper::authorize_saved_videos(app.handle(), &config.wallpaper.saved_videos)
            {
                crate::diag::log(
                    app.handle(),
                    &format!("wallpaper previews unavailable: {error}"),
                );
            }
            if config.wallpaper.enabled && !config.wallpaper.restore_on_startup {
                config.wallpaper.enabled = false;
                config.wallpaper.paused = false;
                config::save(app.handle(), &config).map_err(std::io::Error::other)?;
            }
            if config.wallpaper.enabled {
                if let Some(path) = config.wallpaper.video_path.as_deref() {
                    if let Err(error) = wallpaper::validate_video_path(path) {
                        config.wallpaper.enabled = false;
                        config.wallpaper.paused = false;
                        config::save(app.handle(), &config).map_err(std::io::Error::other)?;
                        crate::diag::log(
                            app.handle(),
                            &format!("saved wallpaper is unavailable: {error}"),
                        );
                    }
                }
            }
            // Start-with-Windows is on by default. Keep the HKCU Run entry in
            // sync with the saved setting for installed builds. Debug builds are
            // skipped so the dev executable is never registered for login.
            if !cfg!(debug_assertions) {
                if let Err(error) = write_startup_entry(config.settings.start_with_windows) {
                    crate::diag::log(
                        app.handle(),
                        &format!("startup registration failed: {error}"),
                    );
                }
            }
            // Plugin registry reconciliation reads and writes several files. It
            // only needs to run when a plugin command or widget first uses it.
            let plugin_app = app.handle().clone();
            let plugin_init: Box<dyn FnOnce() -> PluginService + Send + Sync> =
                Box::new(move || PluginService::new(&plugin_app));
            let plugins = Arc::new(LazyLock::new(plugin_init));
            let metrics = MetricsService::new(app.handle().clone(), monitor::interval_for(&config));
            let media = MediaService::new(app.handle().clone());
            media.set_enabled(
                config
                    .widgets
                    .iter()
                    .any(|w| w.enabled && w.kind == WidgetKind::Media),
            );
            let start_minimized = config.settings.start_minimized;
            app.manage(AppState {
                config: Mutex::new(config),
                metrics,
                media,
                apps: AppsService::new(),
                weather: Mutex::new(WeatherCache::default()),
                plugins,
                explicit_quit: std::sync::atomic::AtomicBool::new(false),
            });
            // Windows login starts the desktop surfaces directly. Create the
            // control center WebView only when the user explicitly opens it.
            let background_start = std::env::args().any(|argument| argument == "--background");
            if let Err(error) = wallpaper::sync(app.handle()) {
                crate::diag::log(app.handle(), &format!("wallpaper startup failed: {error}"));
            }
            crate::diag::log(app.handle(), &format!("startup: wallpaper ready after {} ms", startup.elapsed().as_millis()));
            if let Err(error) = sync_widget_windows(app.handle(), None, false) {
                crate::diag::log(app.handle(), &format!("widget startup failed: {error}"));
            }
            crate::diag::log(app.handle(), &format!("startup: widgets ready after {} ms", startup.elapsed().as_millis()));
            if let Err(error) = sync_dock_window(app.handle()) {
                crate::diag::log(
                    app.handle(),
                    &format!("desktop dock startup failed: {error}"),
                );
            }
            wallpaper::start_recovery(app.handle().clone()).map_err(std::io::Error::other)?;
            let state = app.state::<AppState>();
            state.media.start();
            state.metrics.start();
            let _ = build_tray(app.handle());
            if !background_start && !start_minimized {
                if let Err(error) = main_window(app.handle(), true) {
                    crate::diag::log(app.handle(), &format!("main window startup failed: {error}"));
                }
            }
            crate::diag::log(app.handle(), &format!("startup: setup complete after {} ms", startup.elapsed().as_millis()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            reset_config,
            open_main_window,
            hide_main_window,
            quit_app,
            get_monitors,
            get_metrics,
            subscribe_metrics,
            get_media,
            media_action,
            list_apps,
            fonts::list_fonts,
            fonts::import_font,
            fonts::delete_font,
            launch_app,
            set_start_with_windows,
            get_start_with_windows,
            get_windows_customization,
            apply_windows_customization,
            restart_explorer,
            persist_widget_bounds,
            open_widget_settings,
            browse_directory,
            set_folder_background,
            open_browser_file,
            set_wallpaper,
            remove_saved_wallpaper,
            set_wallpaper_playback,
            set_wallpaper_restore_on_startup,
            set_widget_enabled,
            add_widget,
            add_plugin_widget,
            remove_widget,
            set_performance_mode,
            apply_preset,
            save_layout,
            load_layout,
            delete_layout,
            rename_layout,
            update_layout,
            reset_layout,
            search_location,
            get_weather,
            get_app_info,
            get_volume,
            set_volume,
            set_muted,
            get_brightness,
            set_brightness,
            open_windows_settings,
            get_plugin_state,
            refresh_plugin_catalogue,
            install_plugin,
            install_local_plugin,
            uninstall_plugin,
            set_plugin_enabled,
            save_plugin_settings,
            rollback_plugin,
            verify_plugin,
            plugin_native_preflight,
            set_plugin_allow_unsigned,
            set_plugin_native_consent,
            plugin_runtime_data
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { .. } = event {
                    // Allow the Control Center window to close and release its WebView2
                    // process; `RunEvent::ExitRequested` keeps Lucent alive in the tray
                    // when `run_in_background` is enabled.
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Lucent")
        .run(|app, event| {
            if let RunEvent::ExitRequested { api, .. } = event {
                let state = app.state::<AppState>();
                let explicit = state
                    .explicit_quit
                    .load(std::sync::atomic::Ordering::SeqCst);
                let (run_in_background, confirm) = {
                    let cfg = state.config.lock().unwrap();
                    (cfg.settings.run_in_background, cfg.settings.confirm_quit)
                };
                if (!explicit && run_in_background) || confirm {
                    api.prevent_exit();
                }
            }
        });
}

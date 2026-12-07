use std::collections::HashSet;
use std::path::Path;
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::core::{w, BOOL, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, FindWindowExW, FindWindowW, GetParent, GetWindowLongW, GetWindowRect,
    SendMessageTimeoutW, SetParent, SetWindowLongW, SetWindowPos, GWL_STYLE, HWND_BOTTOM,
    SMTO_NORMAL, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW,
    WS_CHILD, WS_POPUP,
};

use crate::models::MonitorInfo;
use crate::AppState;

const WORKERW_SPAWN_MESSAGE: u32 = 0x052C;

pub fn validate_video_path(path: &str) -> Result<(), String> {
    let path = Path::new(path);
    if !path.is_file() {
        return Err("The selected video file could not be found.".into());
    }
    let extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if extension != "mp4" && extension != "webm" {
        return Err("Choose an MP4 or WebM video file.".into());
    }
    Ok(())
}

pub fn authorize_saved_videos(app: &AppHandle, paths: &[String]) -> Result<(), String> {
    let mut failures = Vec::new();
    for path in paths {
        if validate_video_path(path).is_err() {
            continue;
        }
        if let Err(error) = app.asset_protocol_scope().allow_file(path) {
            failures.push(format!("{path}: {error}"));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "Could not authorize saved wallpaper previews: {}",
            failures.join("; ")
        ))
    }
}

pub fn sync(app: &AppHandle) -> Result<(), String> {
    let wallpaper = app
        .state::<AppState>()
        .config
        .lock()
        .unwrap()
        .wallpaper
        .clone();
    if !wallpaper.enabled {
        return close_wallpaper_windows(app, &HashSet::new());
    }

    let Some(path) = wallpaper.video_path.as_deref() else {
        return Err("Choose a video before starting the wallpaper.".into());
    };
    if let Err(error) = validate_video_path(path) {
        close_wallpaper_windows(app, &HashSet::new())?;
        return Err(error);
    }
    app.asset_protocol_scope()
        .allow_file(path)
        .map_err(|error| format!("Could not authorize the wallpaper video: {error}"))?;

    let monitors = crate::get_monitors();
    if monitors.is_empty() {
        return Err("Windows did not report any displays.".into());
    }
    let (host, use_progman_fallback) = find_wallpaper_host(&monitors)?;
    let mut active_labels = HashSet::new();

    for monitor in &monitors {
        let label = wallpaper_label(monitor.index);
        active_labels.insert(label.clone());
        let window = if let Some(window) = app.get_webview_window(&label) {
            window
        } else {
            create_wallpaper_window(app, &label, monitor)?
        };
        attach_to_desktop(&window, host, monitor, use_progman_fallback)?;
    }

    close_wallpaper_windows(app, &active_labels)
}

pub fn start_recovery(app: AppHandle) -> Result<(), String> {
    thread::Builder::new()
        .name("lucent-wallpaper-recovery".into())
        .spawn(move || {
            let mut last_error: Option<String> = None;
            loop {
                thread::sleep(Duration::from_secs(3));
                let active = app
                    .state::<AppState>()
                    .config
                    .lock()
                    .unwrap()
                    .wallpaper
                    .enabled;
                if !active {
                    last_error = None;
                    continue;
                }
                match sync(&app) {
                    Ok(()) => last_error = None,
                    Err(error) => {
                        if last_error.as_deref() != Some(error.as_str()) {
                            crate::diag::log(&app, &format!("wallpaper recovery failed: {error}"));
                            let _ = app.emit("wallpaper-error", error.clone());
                            last_error = Some(error);
                        }
                    }
                }
            }
        })
        .map(|_| ())
        .map_err(|error| format!("Could not start wallpaper recovery: {error}"))
}

fn wallpaper_label(index: usize) -> String {
    format!("wallpaper-{index}")
}

fn close_wallpaper_windows(app: &AppHandle, keep: &HashSet<String>) -> Result<(), String> {
    for (label, window) in app.webview_windows() {
        if label.starts_with("wallpaper-") && !keep.contains(&label) {
            window
                .close()
                .map_err(|error| format!("Could not close wallpaper window {label}: {error}"))?;
        }
    }
    Ok(())
}

fn create_wallpaper_window(
    app: &AppHandle,
    label: &str,
    monitor: &MonitorInfo,
) -> Result<WebviewWindow, String> {
    WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::App(format!("index.html?window=wallpaper&monitor={}", monitor.index).into()),
    )
    .title("Lucent Live Wallpaper")
    .inner_size(monitor.width as f64, monitor.height as f64)
    .position(monitor.x as f64, monitor.y as f64)
    .decorations(false)
    .transparent(false)
    .background_color(tauri::window::Color(0, 0, 0, 255))
    .resizable(false)
    .focusable(false)
    .skip_taskbar(true)
    .visible(false)
    .build()
    .map_err(|error| format!("Could not create wallpaper window: {error}"))
}

fn attach_to_desktop(
    window: &WebviewWindow,
    host: HWND,
    monitor: &MonitorInfo,
    use_progman_fallback: bool,
) -> Result<(), String> {
    let hwnd = HWND(
        window
            .hwnd()
            .map_err(|error| format!("Could not get wallpaper window handle: {error}"))?
            .0,
    );
    let mut host_rect = RECT::default();
    unsafe {
        GetWindowRect(host, &mut host_rect)
            .map_err(|error| format!("Could not read the desktop wallpaper host: {error}"))?;
    }

    let already_parented = unsafe {
        GetParent(hwnd)
            .map(|parent| parent == host)
            .unwrap_or(false)
    };
    let mut current_rect = RECT::default();
    let bounds_match = unsafe {
        GetWindowRect(hwnd, &mut current_rect).is_ok()
            && current_rect.left == monitor.x
            && current_rect.top == monitor.y
            && current_rect.right == monitor.x + monitor.width as i32
            && current_rect.bottom == monitor.y + monitor.height as i32
    };
    if already_parented && bounds_match {
        unsafe {
            SetWindowPos(
                hwnd,
                use_progman_fallback.then_some(HWND_BOTTOM),
                0,
                0,
                0,
                0,
                SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
            )
            .map_err(|error| format!("Could not restore wallpaper layer order: {error}"))?;
        }
        return Ok(());
    }

    let style = unsafe { GetWindowLongW(hwnd, GWL_STYLE) as u32 };
    let child_style = (style & !WS_POPUP.0) | WS_CHILD.0;
    unsafe {
        SetWindowLongW(hwnd, GWL_STYLE, child_style as i32);
        SetParent(hwnd, Some(host))
            .map_err(|error| format!("Could not attach wallpaper behind desktop icons: {error}"))?;
    }
    let updated_style = unsafe { GetWindowLongW(hwnd, GWL_STYLE) as u32 };
    if updated_style & WS_CHILD.0 == 0 {
        return Err("The wallpaper window could not be attached to the desktop.".into());
    }

    let flags = SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW;
    unsafe {
        SetWindowPos(
            hwnd,
            use_progman_fallback.then_some(HWND_BOTTOM),
            monitor.x - host_rect.left,
            monitor.y - host_rect.top,
            monitor.width as i32,
            monitor.height as i32,
            flags,
        )
        .map_err(|error| format!("Could not position wallpaper on a display: {error}"))?;
    }
    Ok(())
}

fn find_wallpaper_host(monitors: &[MonitorInfo]) -> Result<(HWND, bool), String> {
    let program_manager = unsafe {
        FindWindowW(w!("Progman"), PCWSTR::null())
            .map_err(|error| format!("Could not locate the Windows desktop: {error}"))?
    };
    request_workerw(program_manager, WPARAM(0), LPARAM(0));
    if let Some(host) =
        find_existing_workerw().filter(|host| window_covers_monitors(*host, monitors))
    {
        return Ok((host, false));
    }

    request_workerw(program_manager, WPARAM(0xD), LPARAM(1));
    if let Some(host) =
        find_existing_workerw().filter(|host| window_covers_monitors(*host, monitors))
    {
        return Ok((host, false));
    }

    if let Some(host) = find_covering_workerw(monitors) {
        return Ok((host, false));
    }

    // Progman is the bottom-most desktop layer. Parenting there keeps the
    // wallpaper behind desktop icons. It also works while Explorer has not
    // exposed a SHELLDLL_DefView layer, which happens during shell restarts.
    if window_covers_monitors(program_manager, monitors) {
        return Ok((program_manager, true));
    }

    Err("Windows did not provide a wallpaper layer spanning all connected displays.".into())
}

fn window_covers_monitors(window: HWND, monitors: &[MonitorInfo]) -> bool {
    let mut rect = RECT::default();
    if unsafe { GetWindowRect(window, &mut rect) }.is_err() {
        return false;
    }
    monitors.iter().all(|monitor| {
        monitor.x >= rect.left
            && monitor.y >= rect.top
            && monitor.x + monitor.width as i32 <= rect.right
            && monitor.y + monitor.height as i32 <= rect.bottom
    })
}

fn find_covering_workerw(monitors: &[MonitorInfo]) -> Option<HWND> {
    let mut previous = None;
    loop {
        let window = unsafe { FindWindowExW(None, previous, w!("WorkerW"), PCWSTR::null()).ok()? };
        if window_covers_monitors(window, monitors) {
            return Some(window);
        }
        previous = Some(window);
    }
}

fn request_workerw(program_manager: HWND, wparam: WPARAM, lparam: LPARAM) {
    let mut result = 0usize;
    unsafe {
        let _ = SendMessageTimeoutW(
            program_manager,
            WORKERW_SPAWN_MESSAGE,
            wparam,
            lparam,
            SMTO_NORMAL,
            1000,
            Some(&mut result),
        );
    }
}

fn find_existing_workerw() -> Option<HWND> {
    let mut host = None;
    unsafe {
        let output = &mut host as *mut Option<HWND>;
        let _ = EnumWindows(Some(find_workerw), LPARAM(output as isize));
    }
    host
}

unsafe extern "system" fn find_workerw(window: HWND, data: LPARAM) -> BOOL {
    let has_desktop_icons =
        FindWindowExW(Some(window), None, w!("SHELLDLL_DefView"), PCWSTR::null()).is_ok();
    if has_desktop_icons {
        if let Ok(host) = FindWindowExW(None, Some(window), w!("WorkerW"), PCWSTR::null()) {
            let output = &mut *(data.0 as *mut Option<HWND>);
            *output = Some(host);
            return BOOL(0);
        }
    }
    BOOL(1)
}

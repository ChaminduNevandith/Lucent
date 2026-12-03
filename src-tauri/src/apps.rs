//! Start Menu discovery and ShellExecute launching.

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use windows::core::{HSTRING, PCWSTR};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::models::AppEntry;

pub struct AppsService {
    cache: Mutex<Option<Vec<AppEntry>>>,
}

impl Default for AppsService {
    fn default() -> Self {
        Self::new()
    }
}

impl AppsService {
    pub fn new() -> Self {
        Self {
            cache: Mutex::new(None),
        }
    }

    pub fn list(&self, refresh: bool) -> Vec<AppEntry> {
        if !refresh {
            if let Some(cached) = self.cache.lock().unwrap().as_ref() {
                return cached.clone();
            }
        }
        let apps = scan_start_menu();
        *self.cache.lock().unwrap() = Some(apps.clone());
        apps
    }
}

fn scan_start_menu() -> Vec<AppEntry> {
    let mut roots = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        roots.push(PathBuf::from(appdata).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Ok(programdata) = std::env::var("PROGRAMDATA") {
        roots.push(PathBuf::from(programdata).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }

    let mut entries = Vec::new();
    for root in roots {
        if root.is_dir() {
            walk(&root, &root, 0, &mut entries);
        }
    }
    entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    entries.dedup_by(|a, b| a.path.eq_ignore_ascii_case(&b.path));
    entries.truncate(500);
    entries
}

fn walk(root: &Path, dir: &Path, depth: usize, entries: &mut Vec<AppEntry>) {
    if depth > 5 || entries.len() > 900 {
        return;
    }
    let Ok(read) = std::fs::read_dir(dir) else {
        return;
    };
    for item in read.flatten() {
        let path = item.path();
        let Ok(file_type) = item.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            walk(root, &path, depth + 1, entries);
            continue;
        }
        let extension = path
            .extension()
            .and_then(|ext| ext.to_str())
            .unwrap_or_default();
        if !extension.eq_ignore_ascii_case("lnk") && !extension.eq_ignore_ascii_case("url") {
            continue;
        }
        let Some(name) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = name.to_lowercase();
        if lower.contains("uninstall")
            || lower.contains("readme")
            || lower.contains("website")
            || lower.contains("license")
        {
            continue;
        }
        let group = path
            .parent()
            .and_then(|parent| parent.strip_prefix(root).ok())
            .and_then(|relative| relative.components().next())
            .and_then(|component| component.as_os_str().to_str())
            .filter(|value| !value.is_empty())
            .unwrap_or("Apps")
            .to_string();
        let path_string = path.to_string_lossy().to_string();
        entries.push(AppEntry {
            id: app_id(&path_string),
            name: name.to_string(),
            path: path_string,
            group,
        });
    }
}

fn app_id(path: &str) -> String {
    let mut hasher = DefaultHasher::new();
    path.to_lowercase().hash(&mut hasher);
    format!("app-{:x}", hasher.finish())
}

pub fn launch(path: &str) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("No application path was provided.".into());
    }
    if !Path::new(path).exists() {
        return Err(format!("The shortcut no longer exists: {path}"));
    }
    let operation = HSTRING::from("open");
    let file = HSTRING::from(path);
    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(operation.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (result.0 as isize) <= 32 {
        return Err("Windows could not open that application.".into());
    }
    Ok(())
}

/// Open a `ms-settings:` page or another shell URI.
pub fn open_uri(uri: &str) -> Result<(), String> {
    let operation = HSTRING::from("open");
    let target = HSTRING::from(uri);
    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(operation.as_ptr()),
            PCWSTR(target.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (result.0 as isize) <= 32 {
        return Err(format!("Windows could not open {uri}"));
    }
    Ok(())
}

//! Start Menu discovery and ShellExecute launching.

use std::collections::{hash_map::DefaultHasher, HashSet};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::os::windows::process::CommandExt;
use std::sync::Mutex;

use base64::Engine;
use windows::core::{HSTRING, PCWSTR};
use windows::Win32::Graphics::Gdi::{CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, SelectObject, BITMAPINFO, BI_RGB, DIB_RGB_COLORS, HGDIOBJ};
use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Shell::{SHGetFileInfoW, SHParseDisplayName, ShellExecuteW, SHFILEINFOW, SHGFI_ICON, SHGFI_PIDL};
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::WindowsAndMessaging::{DrawIconEx, DestroyIcon, DI_NORMAL, SW_SHOWNORMAL};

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
        let mut cache = self.cache.lock().unwrap();
        if !refresh {
            if let Some(cached) = cache.as_ref() {
                return cached.clone();
            }
        }
        let apps = scan_installed_apps();
        *cache = Some(apps.clone());
        apps
    }
}

fn scan_installed_apps() -> Vec<AppEntry> {
    // Get-StartApps includes desktop and packaged apps, unlike a Start Menu
    // folder walk. Keep the folder scan as a fallback for missing entries.
    let script = "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); @(Get-StartApps | Select-Object Name,AppID) | ConvertTo-Json -Compress";
    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .output();
    let mut entries = Vec::new();
    if let Ok(output) = output {
        if output.status.success() {
            if let Ok(items) = serde_json::from_slice::<Vec<serde_json::Value>>(&output.stdout) {
                for item in items {
                    let Some(name) = item.get("Name").and_then(|v| v.as_str()) else { continue };
                    let Some(application_id) = item.get("AppID").and_then(|v| v.as_str()) else { continue };
                    let name = name.trim();
                    if name.is_empty() || application_id.is_empty() || is_non_app(name, application_id) { continue; }
                    let path = format!("shell:AppsFolder\\{application_id}");
                    entries.push(AppEntry { id: app_id(&path), name: name.into(), path: path.clone(), group: "Installed apps".into(), icon: icon_for(&path) });
                }
            }
        }
    }
    let mut names: HashSet<String> = entries.iter().map(|app| app.name.to_lowercase()).collect();
    for app in scan_start_menu() {
        if names.insert(app.name.to_lowercase()) { entries.push(app); }
    }
    entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    entries
}

fn is_non_app(name: &str, app_id: &str) -> bool {
    let lower = name.to_lowercase();
    let id = app_id.to_lowercase();
    ["uninstall", "readme", "help", "manual", "website", "license", "documentation"].iter().any(|word| lower.contains(word))
        || [".chm", ".pdf", ".txt", ".url", ".html"].iter().any(|ext| id.ends_with(ext))
}

fn icon_for(path: &str) -> Option<String> {
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let mut pidl: *mut ITEMIDLIST = std::ptr::null_mut();
        let name = HSTRING::from(path);
        let parsed = SHParseDisplayName(PCWSTR(name.as_ptr()), None::<&windows::Win32::System::Com::IBindCtx>, &mut pidl, 0, None).is_ok();
        let mut info = SHFILEINFOW::default();
        let icon_found = if parsed {
            SHGetFileInfoW(PCWSTR(pidl as *const u16), FILE_FLAGS_AND_ATTRIBUTES(0), Some(&mut info), std::mem::size_of::<SHFILEINFOW>() as u32, SHGFI_PIDL | SHGFI_ICON) != 0
        } else { false };
        if !pidl.is_null() { CoTaskMemFree(Some(pidl as _)); }
        let result = if icon_found { icon_to_data_url(info.hIcon) } else { None };
        if icon_found { let _ = DestroyIcon(info.hIcon); }
        if initialized { CoUninitialize(); }
        result
    }
}

fn icon_to_data_url(icon: windows::Win32::UI::WindowsAndMessaging::HICON) -> Option<String> {
    unsafe {
        const SIZE: usize = 32;
        let dc = CreateCompatibleDC(None);
        if dc.0.is_null() { return None; }
        let mut bitmap_info = BITMAPINFO::default();
        bitmap_info.bmiHeader.biSize = std::mem::size_of_val(&bitmap_info.bmiHeader) as u32;
        bitmap_info.bmiHeader.biWidth = SIZE as i32;
        bitmap_info.bmiHeader.biHeight = -(SIZE as i32);
        bitmap_info.bmiHeader.biPlanes = 1;
        bitmap_info.bmiHeader.biBitCount = 32;
        bitmap_info.bmiHeader.biCompression = BI_RGB.0;
        let mut pixels = std::ptr::null_mut();
        let Ok(bitmap) = CreateDIBSection(Some(dc), &bitmap_info, DIB_RGB_COLORS, &mut pixels, None, 0) else { let _ = DeleteDC(dc); return None; };
        let old = SelectObject(dc, HGDIOBJ(bitmap.0));
        let drawn = DrawIconEx(dc, 0, 0, icon, SIZE as i32, SIZE as i32, 0, None, DI_NORMAL).is_ok();
        let mut rgba = vec![0u8; SIZE * SIZE * 4];
        if drawn && !pixels.is_null() {
            let bgra = std::slice::from_raw_parts(pixels as *const u8, rgba.len());
            for (source, target) in bgra.chunks_exact(4).zip(rgba.chunks_exact_mut(4)) {
                target.copy_from_slice(&[source[2], source[1], source[0], source[3]]);
            }
        }
        SelectObject(dc, old);
        let _ = DeleteObject(HGDIOBJ(bitmap.0));
        let _ = DeleteDC(dc);
        if !drawn { return None; }
        let mut png_data = Vec::new();
        let mut encoder = png::Encoder::new(&mut png_data, SIZE as u32, SIZE as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(&rgba).ok()?;
        drop(writer);
        Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png_data)))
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
        if !extension.eq_ignore_ascii_case("lnk") {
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
        let icon = icon_for(&path_string);
        entries.push(AppEntry {
            id: app_id(&path_string),
            name: name.to_string(),
            path: path_string,
            group,
            icon,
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
    if !path.starts_with("shell:AppsFolder\\") && !Path::new(path).exists() {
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

//! User-imported font library for desktop widgets.

use std::fs;
use std::path::{Path, PathBuf};

use base64::Engine;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FontAsset {
    pub id: String,
    pub name: String,
    pub data_url: String,
}

fn font_dir(app: &AppHandle) -> PathBuf {
    crate::config::config_dir(app).join("fonts")
}

fn font_asset(path: &Path) -> Option<FontAsset> {
    let file_name = path.file_name()?.to_str()?;
    let (id, name_with_ext) = file_name.split_once("--")?;
    if id.len() != 16 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) { return None; }
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    if extension != "otf" && extension != "ttf" { return None; }
    let bytes = fs::read(path).ok()?;
    if bytes.len() > 5_000_000 || bytes.len() < 12 { return None; }
    let name = Path::new(name_with_ext).file_stem()?.to_string_lossy().into_owned();
    let mime = if extension == "otf" { "font/otf" } else { "font/ttf" };
    Some(FontAsset {
        id: id.to_string(),
        name,
        data_url: format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)),
    })
}

#[tauri::command]
pub fn list_fonts(app: AppHandle) -> Vec<FontAsset> {
    let Ok(entries) = fs::read_dir(font_dir(&app)) else { return Vec::new() };
    let mut fonts: Vec<_> = entries.flatten().filter_map(|entry| font_asset(&entry.path())).collect();
    fonts.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    fonts
}

#[tauri::command]
pub fn import_font(app: AppHandle, path: String) -> Result<FontAsset, String> {
    let source = Path::new(&path);
    let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    if extension != "otf" && extension != "ttf" { return Err("Choose a .ttf or .otf font file.".into()); }
    let bytes = fs::read(source).map_err(|error| format!("Could not read font: {error}"))?;
    if bytes.len() > 5_000_000 || bytes.len() < 12 { return Err("Font file must be smaller than 5 MB and contain font data.".into()); }
    if !bytes.starts_with(b"OTTO") && !bytes.starts_with(&[0, 1, 0, 0]) { return Err("The selected file is not a supported TrueType or OpenType font.".into()); }
    let id = hex::encode(Sha256::digest(&bytes))[..16].to_string();
    let name = source.file_stem().and_then(|value| value.to_str()).unwrap_or("Font");
    let safe_name: String = name.chars().filter(|character| character.is_ascii_alphanumeric() || *character == ' ' || *character == '-' || *character == '_').take(60).collect();
    let safe_name = if safe_name.trim().is_empty() { "Font" } else { safe_name.trim() };
    let directory = font_dir(&app);
    fs::create_dir_all(&directory).map_err(|error| format!("Could not create font library: {error}"))?;
    let target = directory.join(format!("{id}--{safe_name}.{extension}"));
    fs::write(&target, bytes).map_err(|error| format!("Could not save font: {error}"))?;
    let asset = font_asset(&target).ok_or("Could not load the imported font.")?;
    let _ = app.emit("fonts-changed", ());
    Ok(asset)
}

#[tauri::command]
pub fn delete_font(app: AppHandle, id: String) -> Result<(), String> {
    if id.len() != 16 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) { return Err("Invalid font ID.".into()); }
    let directory = font_dir(&app);
    let entries = fs::read_dir(directory).map_err(|error| format!("Could not open font library: {error}"))?;
    for entry in entries.flatten() {
        if entry.file_name().to_string_lossy().starts_with(&format!("{id}--")) {
            fs::remove_file(entry.path()).map_err(|error| format!("Could not delete font: {error}"))?;
        }
    }
    let _ = app.emit("fonts-changed", ());
    Ok(())
}

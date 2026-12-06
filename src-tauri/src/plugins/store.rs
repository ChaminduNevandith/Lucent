//! Filesystem persistence for plugins, snapshots, catalogue cache and trust
//! anchors. All writes are staged and renamed so a failed plugin operation
//! cannot leave a half-written registry.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use super::trusted_keys::built_in_keys;
use super::types::*;
use super::validate::is_valid_plugin_id;

pub fn plugin_root(app: &AppHandle) -> PathBuf {
    app.path()
        .app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("plugins")
}

pub fn state_path(root: &Path) -> PathBuf {
    root.join("state.json")
}

pub fn catalogue_cache_path(root: &Path) -> PathBuf {
    root.join("catalogue-cache.json")
}

pub fn trusted_keys_path(root: &Path) -> PathBuf {
    root.join("trusted-keys.json")
}

pub fn snapshots_dir(root: &Path, plugin_id: &str) -> PathBuf {
    root.join("snapshots").join(plugin_id)
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;
    }
    let temp = path.with_extension(format!("tmp-{}", std::process::id()));
    {
        let mut file = fs::File::create(&temp)
            .map_err(|error| format!("Could not create temporary file: {error}"))?;
        file.write_all(bytes)
            .map_err(|error| format!("Could not write temporary file: {error}"))?;
        file.sync_all()
            .map_err(|error| format!("Could not flush temporary file: {error}"))?;
    }
    if let Err(first) = fs::rename(&temp, path) {
        let _ = fs::remove_file(path);
        fs::rename(&temp, path).map_err(|second| {
            format!("Could not replace {} ({first}; {second})", path.display())
        })?;
    }
    Ok(())
}

pub fn load_state(root: &Path) -> PluginStoreState {
    let path = state_path(root);
    let raw = match fs::read_to_string(&path) {
        Ok(raw) => raw,
        Err(_) => return PluginStoreState::default(),
    };
    match serde_json::from_str::<PluginStoreState>(&raw) {
        Ok(mut state) => {
            repair(&mut state);
            state
        }
        Err(error) => {
            let stamp = now_id();
            let backup = path.with_file_name(format!("state.broken-{stamp}.json"));
            let _ = fs::rename(&path, backup);
            eprintln!("lucent: plugin registry parse failed ({error}); reset to empty");
            PluginStoreState::default()
        }
    }
}

pub fn repair(state: &mut PluginStoreState) {
    state.schema_version = STATE_SCHEMA_VERSION;
    let mut seen = std::collections::HashSet::new();
    state.installed.retain(|plugin| {
        if !is_valid_plugin_id(&plugin.manifest.id) {
            return false;
        }
        seen.insert(plugin.manifest.id.clone())
    });
    for plugin in &mut state.installed {
        let defaults = plugin.manifest.default_settings();
        for (key, value) in defaults {
            plugin.settings.entry(key).or_insert(value);
        }
        if plugin.settings.is_empty() {
            plugin.settings = plugin.manifest.default_settings();
        }
        if plugin.manifest.plugin_type == PluginType::Native {
            plugin.enabled = false;
            if plugin.status == PluginStatus::Ready {
                plugin.status = PluginStatus::NativeRuntimeUnavailable;
                plugin.status_detail = Some(
                    "Native plugin installed as trusted metadata. No injection runtime is shipped."
                        .into(),
                );
            }
        }
    }
    state.history.truncate(500);
    state.updated_at = now_iso();
}

pub fn save_state(root: &Path, state: &PluginStoreState) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(state)
        .map_err(|error| format!("Could not encode plugin registry: {error}"))?;
    atomic_write(&state_path(root), &json)
}

pub fn load_catalogue_cache(root: &Path) -> Option<CatalogueCache> {
    let raw = fs::read_to_string(catalogue_cache_path(root)).ok()?;
    let cache = serde_json::from_str::<CatalogueCache>(&raw).ok()?;
    if cache.catalogue.schema_version != PLUGIN_SCHEMA_VERSION {
        return None;
    }
    Some(cache)
}

pub fn save_catalogue_cache(root: &Path, cache: &CatalogueCache) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(cache)
        .map_err(|error| format!("Could not encode catalogue cache: {error}"))?;
    atomic_write(&catalogue_cache_path(root), &json)
}

pub fn load_trusted_keys(root: &Path) -> Vec<TrustedKey> {
    let mut keys = built_in_keys();
    let path = trusted_keys_path(root);
    let Ok(raw) = fs::read_to_string(path) else {
        return keys;
    };
    let parsed = serde_json::from_str::<serde_json::Value>(&raw).ok();
    let Some(parsed) = parsed else {
        return keys;
    };
    let array = parsed
        .get("keys")
        .and_then(|value| value.as_array())
        .cloned()
        .or_else(|| parsed.as_array().cloned())
        .unwrap_or_default();
    for item in array {
        let Ok(key) = serde_json::from_value::<TrustedKey>(item) else {
            continue;
        };
        if key.public_key.len() != 64
            || !key.public_key.chars().all(|ch| ch.is_ascii_hexdigit())
            || keys.iter().any(|existing| existing.key_id == key.key_id)
        {
            continue;
        }
        keys.push(key);
    }
    keys
}

pub fn snapshot_path(root: &Path, plugin_id: &str, snapshot_id: &str) -> PathBuf {
    snapshots_dir(root, plugin_id).join(format!("{snapshot_id}.json"))
}

pub fn write_snapshot(root: &Path, snapshot: &PluginSnapshot) -> Result<(), String> {
    let path = snapshot_path(root, &snapshot.plugin_id, &snapshot.id);
    let json = serde_json::to_vec_pretty(snapshot)
        .map_err(|error| format!("Could not encode snapshot: {error}"))?;
    atomic_write(&path, &json)
}

pub fn read_snapshot(root: &Path, plugin_id: &str, snapshot_id: &str) -> Option<PluginSnapshot> {
    let raw = fs::read_to_string(snapshot_path(root, plugin_id, snapshot_id)).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn list_snapshots(root: &Path, plugin_id: &str) -> Vec<PluginSnapshotView> {
    let dir = snapshots_dir(root, plugin_id);
    let Ok(read) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut snapshots = Vec::new();
    for entry in read.flatten() {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(snapshot) = serde_json::from_str::<PluginSnapshot>(&raw) else {
            continue;
        };
        snapshots.push(PluginSnapshotView {
            id: snapshot.id,
            plugin_id: snapshot.plugin_id,
            kind: snapshot.kind,
            created_at: snapshot.created_at,
            reason: snapshot.reason,
            version: snapshot.plugin.manifest.version,
        });
    }
    snapshots.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    snapshots.truncate(20);
    snapshots
}

/// Remove old snapshots, keeping the newest `keep` of each kind.
pub fn prune_snapshots(root: &Path, plugin_id: &str, keep: usize) {
    let dir = snapshots_dir(root, plugin_id);
    let Ok(read) = fs::read_dir(&dir) else {
        return;
    };
    let mut grouped: Vec<(String, PluginSnapshotKindKey)> = Vec::new();
    for entry in read.flatten() {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(snapshot) = serde_json::from_str::<PluginSnapshot>(&raw) else {
            continue;
        };
        let key = match snapshot.kind {
            SnapshotKind::Package => "package",
            SnapshotKind::Settings => "settings",
        };
        grouped.push((key.to_string(), PluginSnapshotKindKey(path)));
    }
    for kind in ["package", "settings"] {
        let mut paths: Vec<&PluginSnapshotKindKey> = grouped
            .iter()
            .filter(|(item_kind, _)| item_kind == kind)
            .map(|(_, path)| path)
            .collect();
        paths.sort_by(|a, b| b.0.to_string_lossy().cmp(&a.0.to_string_lossy()));
        for old in paths.into_iter().skip(keep) {
            let _ = fs::remove_file(&old.0);
        }
    }
}

struct PluginSnapshotKindKey(PathBuf);

pub fn remove_dir_if_exists(path: &Path) -> Result<(), String> {
    match fs::remove_dir_all(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not remove {}: {error}", path.display())),
    }
}

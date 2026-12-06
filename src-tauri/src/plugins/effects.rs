//! Safe, reversible per-user registry effects.
//!
//! A plugin may declare a small set of Windows effects in its manifest. This
//! module is deliberately conservative:
//!
//! - Only `HKEY_CURRENT_USER` is ever touched.
//! - `key` and `value` must exactly match a built-in allowlist, so a manifest
//!   cannot write arbitrary registry locations.
//! - Every write is preceded by a backup of the previous value. Disabling or
//!   uninstalling the plugin restores the backup, including deleting a value
//!   that did not exist before.
//! - Effects can reference a configuration field, so changing settings re-writes
//!   the same allowlisted value with the newly chosen data.
//!
//! This is not a security sandbox. It is a narrow, auditable capability that
//! works only inside the allowlist below.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::types::*;

pub const EFFECT_PERMISSION: &str = "system:registry-hkcu";

const ADVANCED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced";
const VISUAL_EFFECTS: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\VisualEffects";
const PERSONALIZE: &str = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
const DESKTOP: &str = r"Control Panel\Desktop";
const WINDOW_METRICS: &str = r"Control Panel\Desktop\WindowMetrics";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AllowedKind {
    Dword,
    String,
}

struct AllowedValue {
    key: &'static str,
    value: &'static str,
    kind: AllowedKind,
    dwords: &'static [i64],
    strings: &'static [&'static str],
}

static BASE_ALLOWED: &[AllowedValue] = &[
    // Taskbar
    AllowedValue {
        key: ADVANCED,
        value: "TaskbarSmallIcons",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "TaskbarAnimations",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "TaskbarGlomLevel",
        kind: AllowedKind::Dword,
        dwords: &[0, 1, 2],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "TaskbarDa",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "TaskbarMn",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    // File Explorer
    AllowedValue {
        key: ADVANCED,
        value: "HideFileExt",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "ShowSuperHidden",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "IconsOnly",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "ListviewAlphaSelect",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "ListviewShadow",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: ADVANCED,
        value: "LaunchTo",
        kind: AllowedKind::Dword,
        dwords: &[1, 2],
        strings: &[],
    },
    // Theme / appearance
    AllowedValue {
        key: PERSONALIZE,
        value: "AppsUseLightTheme",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: PERSONALIZE,
        value: "SystemUsesLightTheme",
        kind: AllowedKind::Dword,
        dwords: &[0, 1],
        strings: &[],
    },
    AllowedValue {
        key: VISUAL_EFFECTS,
        value: "VisualFXSetting",
        kind: AllowedKind::Dword,
        dwords: &[0, 1, 2, 3],
        strings: &[],
    },
    // Window animation / desktop
    AllowedValue {
        key: WINDOW_METRICS,
        value: "MinAnimate",
        kind: AllowedKind::String,
        dwords: &[],
        strings: &["0", "1"],
    },
    AllowedValue {
        key: DESKTOP,
        value: "DragFullWindows",
        kind: AllowedKind::String,
        dwords: &[],
        strings: &["0", "1"],
    },
    AllowedValue {
        key: DESKTOP,
        value: "FontSmoothing",
        kind: AllowedKind::String,
        dwords: &[],
        strings: &["0", "1", "2"],
    },
];

#[cfg(test)]
static TEST_ALLOWED: AllowedValue = AllowedValue {
    key: r"Software\Lucent\Test\Effects",
    value: "TestValue",
    kind: AllowedKind::Dword,
    dwords: &[0, 1, 2, 3],
    strings: &[],
};

fn allowed_values() -> Vec<&'static AllowedValue> {
    #[allow(unused_mut)]
    let mut values: Vec<&'static AllowedValue> = BASE_ALLOWED.iter().collect();
    #[cfg(test)]
    values.push(&TEST_ALLOWED);
    values
}

fn find_spec(key: &str, value: &str) -> Option<&'static AllowedValue> {
    allowed_values()
        .into_iter()
        .find(|spec| spec.key.eq_ignore_ascii_case(key) && spec.value.eq_ignore_ascii_case(value))
}

fn kind_matches(kind: RegValueKind, spec: &AllowedValue) -> bool {
    matches!(
        (kind, spec.kind),
        (RegValueKind::Dword, AllowedKind::Dword) | (RegValueKind::String, AllowedKind::String)
    )
}

/* -------------------------------------------------------------------------- */
/* Manifest validation                                                        */
/* -------------------------------------------------------------------------- */

/// Validate the declarative `effects` block. Returns manifest errors/warnings so
/// the regular lifecycle path rejects unknown keys or undeclared permissions.
pub fn validate_effects(manifest: &PluginManifest) -> (Vec<String>, Vec<String>) {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let Some(effects) = &manifest.effects else {
        return (errors, warnings);
    };
    if manifest.plugin_type == PluginType::Native {
        warnings.push(
            "Native plugins cannot declare frontend registry effects; the block is ignored.".into(),
        );
        return (errors, warnings);
    }
    if !manifest
        .permissions
        .iter()
        .any(|permission| permission == EFFECT_PERMISSION)
    {
        errors.push(format!(
            "Plugin declares Windows effects but is missing the '{EFFECT_PERMISSION}' permission."
        ));
    }
    if effects.registry.is_empty() {
        warnings.push("Plugin declares an empty effects block.".into());
    }
    if effects.registry.len() > 16 {
        errors.push("A plugin may declare at most 16 registry effects.".into());
    }
    let mut seen = std::collections::HashSet::new();
    for effect in &effects.registry {
        let label = format!("{}\\{}", effect.key, effect.value);
        let Some(spec) = find_spec(&effect.key, &effect.value) else {
            errors.push(format!(
                "Registry effect '{label}' is not on the Lucent allowlist."
            ));
            continue;
        };
        if !kind_matches(effect.kind, spec) {
            errors.push(format!(
                "Registry effect '{label}' must be type '{:?}'.",
                spec.kind
            ));
        }
        if !seen.insert((
            effect.key.to_ascii_lowercase(),
            effect.value.to_ascii_lowercase(),
        )) {
            errors.push(format!("Duplicate registry effect '{label}'."));
        }
        match (&effect.data, &effect.config_key) {
            (Some(data), None) => {
                if let Err(error) = check_data(spec, data) {
                    errors.push(format!("Registry effect '{label}': {error}"));
                }
            }
            (None, Some(config_key)) => {
                match manifest.config.iter().find(|field| &field.key == config_key) {
                    None => errors.push(format!(
                        "Registry effect '{label}' references unknown configuration field '{config_key}'."
                    )),
                    Some(field) => {
                        let compatible = match spec.kind {
                            AllowedKind::Dword => matches!(
                                field.field_type,
                                ConfigFieldType::Boolean
                                    | ConfigFieldType::Number
                                    | ConfigFieldType::Select
                            ),
                            AllowedKind::String => matches!(
                                field.field_type,
                                ConfigFieldType::String | ConfigFieldType::Select
                            ),
                        };
                        if !compatible {
                            errors.push(format!(
                                "Registry effect '{label}' cannot read configuration field '{config_key}' of type {:?}.",
                                field.field_type
                            ));
                        }
                    }
                }
            }
            (Some(_), Some(_)) => errors.push(format!(
                "Registry effect '{label}' sets both 'data' and 'configKey'; choose one."
            )),
            (None, None) => errors.push(format!(
                "Registry effect '{label}' needs either 'data' or 'configKey'."
            )),
        }
        if let Some(description) = &effect.description {
            if description.len() > 160 {
                warnings.push(format!(
                    "Registry effect '{label}' description is longer than 160 characters."
                ));
            }
        }
    }
    (errors, warnings)
}

fn check_data(spec: &AllowedValue, data: &Value) -> Result<(), String> {
    match spec.kind {
        AllowedKind::Dword => {
            let number = dword_from_json(data)?;
            if !spec.dwords.contains(&number) {
                return Err(format!(
                    "value {number} is not allowed (expected one of {:?}).",
                    spec.dwords
                ));
            }
            Ok(())
        }
        AllowedKind::String => {
            let text = string_from_json(data)?;
            if !spec.strings.contains(&text.as_str()) {
                return Err(format!(
                    "value '{text}' is not allowed (expected one of {:?}).",
                    spec.strings
                ));
            }
            Ok(())
        }
    }
}

fn dword_from_json(value: &Value) -> Result<i64, String> {
    match value {
        Value::Number(number) => number
            .as_i64()
            .or_else(|| number.as_u64().map(|item| item as i64))
            .ok_or_else(|| "expected an integer.".to_string()),
        Value::Bool(boolean) => Ok(if *boolean { 1 } else { 0 }),
        Value::String(text) => text
            .parse::<i64>()
            .map_err(|_| format!("expected an integer, got '{text}'.")),
        _ => Err("expected an integer.".to_string()),
    }
}

fn string_from_json(value: &Value) -> Result<String, String> {
    match value {
        Value::String(text) => Ok(text.clone()),
        Value::Number(number) => Ok(number.to_string()),
        Value::Bool(boolean) => Ok(if *boolean { "1" } else { "0" }.to_string()),
        _ => Err("expected a string.".to_string()),
    }
}

/* -------------------------------------------------------------------------- */
/* Resolution and application                                                 */
/* -------------------------------------------------------------------------- */

#[derive(Debug, Clone)]
enum EffectData {
    Dword(u32),
    Text(String),
}

struct ResolvedEffect {
    key: String,
    value: String,
    data: EffectData,
}

fn resolve_effect(
    effect: &RegistryEffect,
    manifest: &PluginManifest,
    settings: &Map<String, Value>,
) -> Result<ResolvedEffect, String> {
    let label = format!("{}\\{}", effect.key, effect.value);
    let spec = find_spec(&effect.key, &effect.value)
        .ok_or_else(|| format!("Registry effect '{label}' is not on the allowlist."))?;
    if !kind_matches(effect.kind, spec) {
        return Err(format!("Registry effect '{label}' has the wrong type."));
    }
    let raw = match (&effect.data, &effect.config_key) {
        (Some(data), None) => data.clone(),
        (None, Some(config_key)) => {
            let field = manifest
                .config
                .iter()
                .find(|field| &field.key == config_key)
                .ok_or_else(|| format!("Unknown configuration field '{config_key}'."))?;
            settings
                .get(config_key)
                .cloned()
                .unwrap_or_else(|| field.default.clone())
        }
        _ => return Err(format!("Registry effect '{label}' is ambiguous.")),
    };
    let data = match spec.kind {
        AllowedKind::Dword => {
            let number = dword_from_json(&raw)?;
            if !spec.dwords.contains(&number) {
                return Err(format!(
                    "Configuration for '{label}' must be one of {:?}.",
                    spec.dwords
                ));
            }
            EffectData::Dword(number as u32)
        }
        AllowedKind::String => {
            let text = string_from_json(&raw)?;
            if !spec.strings.contains(&text.as_str()) {
                return Err(format!(
                    "Configuration for '{label}' must be one of {:?}.",
                    spec.strings
                ));
            }
            EffectData::Text(text)
        }
    };
    Ok(ResolvedEffect {
        key: spec.key.to_string(),
        value: spec.value.to_string(),
        data,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawRegValue {
    /// Windows registry value type, stored as its numeric constant.
    pub vtype: u32,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectBackupEntry {
    pub key: String,
    pub value: String,
    pub kind: RegValueKind,
    /// The exact raw value that existed before the plugin wrote its own; null
    /// when the value did not exist and must be deleted on revert. Preserving
    /// the raw type means a same-named value of an unexpected type is restored
    /// byte-for-byte instead of being overwritten or deleted.
    pub previous: Option<RawRegValue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectBackup {
    pub plugin_id: String,
    pub created_at: String,
    pub restart_explorer: bool,
    pub entries: Vec<EffectBackupEntry>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectReport {
    pub applied: usize,
    pub restart_explorer: bool,
}

fn effects_dir(root: &Path) -> PathBuf {
    root.join("effects")
}

fn backup_path(root: &Path, plugin_id: &str) -> PathBuf {
    effects_dir(root).join(format!("{plugin_id}.json"))
}

pub fn read_backup(root: &Path, plugin_id: &str) -> Option<EffectBackup> {
    let raw = std::fs::read_to_string(backup_path(root, plugin_id)).ok()?;
    serde_json::from_str(&raw).ok()
}

fn write_backup(root: &Path, backup: &EffectBackup) -> Result<(), String> {
    let path = backup_path(root, &backup.plugin_id);
    let json = serde_json::to_vec_pretty(backup)
        .map_err(|error| format!("Could not encode effect backup: {error}"))?;
    super::store::atomic_write(&path, &json)
}

pub fn is_applied(root: &Path, plugin_id: &str) -> bool {
    backup_path(root, plugin_id).is_file()
}

/// The live effect status for the UI. `None` means the plugin declares no
/// effects at all.
pub fn state(root: &Path, plugin: &InstalledPlugin) -> Option<EffectState> {
    let effects = plugin.manifest.effects.as_ref()?;
    let backup = read_backup(root, &plugin.manifest.id);
    Some(EffectState {
        applied: backup.is_some(),
        count: backup
            .as_ref()
            .map(|item| item.entries.len())
            .unwrap_or(effects.registry.len()),
        restart_explorer: effects.restart_explorer,
    })
}

/// Detect another enabled plugin whose effects are actually applied and that
/// manages the same allowlisted value. Two plugins fighting over one value would
/// corrupt each other's backup, so enabling the second is refused until the
/// first is disabled.
pub fn active_conflicts(
    root: &Path,
    installed: &[InstalledPlugin],
    manifest: &PluginManifest,
) -> Vec<String> {
    let Some(target) = &manifest.effects else {
        return Vec::new();
    };
    let mut conflicts = Vec::new();
    for other in installed {
        if other.manifest.id == manifest.id || !other.enabled {
            continue;
        }
        if !is_applied(root, &other.manifest.id) {
            continue;
        }
        let Some(other_effects) = &other.manifest.effects else {
            continue;
        };
        for effect in &target.registry {
            for candidate in &other_effects.registry {
                if effect.key.eq_ignore_ascii_case(&candidate.key)
                    && effect.value.eq_ignore_ascii_case(&candidate.value)
                {
                    conflicts.push(format!(
                        "{} already manages {}\\{}",
                        other.manifest.name, effect.key, effect.value
                    ));
                }
            }
        }
    }
    conflicts
}

/// Apply every declared effect, preserving the first-seen previous value of each
/// allowlisted registry entry. Re-applying (for example after a settings change)
/// keeps the original backup so disable still restores the pre-plugin state.
pub fn apply(
    root: &Path,
    plugin_id: &str,
    manifest: &PluginManifest,
    settings: &Map<String, Value>,
) -> Result<EffectReport, String> {
    let Some(effects) = &manifest.effects else {
        return Ok(EffectReport {
            applied: 0,
            restart_explorer: false,
        });
    };
    if effects.registry.is_empty() {
        return Ok(EffectReport {
            applied: 0,
            restart_explorer: effects.restart_explorer,
        });
    }
    let resolved: Vec<ResolvedEffect> = effects
        .registry
        .iter()
        .map(|effect| resolve_effect(effect, manifest, settings))
        .collect::<Result<_, _>>()?;

    #[cfg(windows)]
    {
        let mut backup = read_backup(root, plugin_id).unwrap_or_else(|| EffectBackup {
            plugin_id: plugin_id.to_string(),
            created_at: now_iso(),
            restart_explorer: effects.restart_explorer,
            entries: Vec::new(),
        });

        let mut written: Vec<(&ResolvedEffect, Option<RawRegValue>)> = Vec::new();
        for effect in &resolved {
            let existing = backup.entries.iter().position(|entry| {
                entry.key.eq_ignore_ascii_case(&effect.key)
                    && entry.value.eq_ignore_ascii_case(&effect.value)
            });
            let previous = match existing {
                Some(index) => backup.entries[index].previous.clone(),
                None => {
                    let previous = read_previous(&effect.key, &effect.value)?;
                    backup.entries.push(EffectBackupEntry {
                        key: effect.key.clone(),
                        value: effect.value.clone(),
                        kind: match effect.data {
                            EffectData::Dword(_) => RegValueKind::Dword,
                            EffectData::Text(_) => RegValueKind::String,
                        },
                        previous: previous.clone(),
                    });
                    previous
                }
            };
            match write_effect(effect) {
                Ok(()) => written.push((effect, previous)),
                Err(error) => {
                    // Best-effort undo of anything written in this call.
                    for (done, previous) in written.iter().rev() {
                        let _ = restore_effect(done, previous.as_ref());
                    }
                    return Err(error);
                }
            }
        }
        backup.restart_explorer = effects.restart_explorer;
        write_backup(root, &backup)?;
        notify_shell();
        Ok(EffectReport {
            applied: resolved.len(),
            restart_explorer: effects.restart_explorer,
        })
    }
    #[cfg(not(windows))]
    {
        let _ = (root, plugin_id, settings, resolved);
        Err("Registry effects are only supported on Windows.".into())
    }
}

/// Restore every backed-up value and delete the backup. Returns whether a backup
/// existed.
pub fn revert(root: &Path, plugin_id: &str) -> Result<bool, String> {
    let Some(backup) = read_backup(root, plugin_id) else {
        return Ok(false);
    };
    #[cfg(windows)]
    {
        for entry in backup.entries.iter().rev() {
            restore_entry(entry)?;
        }
        let _ = std::fs::remove_file(backup_path(root, plugin_id));
        notify_shell();
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = backup;
        Err("Registry effects are only supported on Windows.".into())
    }
}

/* -------------------------------------------------------------------------- */
/* Windows registry helpers                                                   */
/* -------------------------------------------------------------------------- */

#[cfg(windows)]
fn read_previous(key: &str, value: &str) -> Result<Option<RawRegValue>, String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let key = match root.open_subkey(key) {
        Ok(key) => key,
        Err(_) => return Ok(None),
    };
    match key.get_raw_value(value) {
        Ok(raw) => Ok(Some(RawRegValue {
            vtype: raw.vtype as u32,
            bytes: raw.bytes,
        })),
        Err(_) => Ok(None),
    }
}

#[cfg(windows)]
fn write_effect(effect: &ResolvedEffect) -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = root
        .create_subkey(&effect.key)
        .map_err(|error| format!("Could not open registry key '{}': {error}", effect.key))?;
    match &effect.data {
        EffectData::Dword(number) => key
            .set_value(&effect.value, number)
            .map_err(|error| format!("Could not write '{}': {error}", effect.value)),
        EffectData::Text(text) => key
            .set_value(&effect.value, text)
            .map_err(|error| format!("Could not write '{}': {error}", effect.value)),
    }
}

#[cfg(windows)]
fn restore_entry(entry: &EffectBackupEntry) -> Result<(), String> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_WRITE};
    use winreg::{RegKey, RegValue};
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let key = match root.open_subkey_with_flags(&entry.key, KEY_READ | KEY_WRITE) {
        Ok(key) => key,
        Err(_) => return Ok(()),
    };
    match entry.previous.as_ref() {
        None => key
            .delete_value(&entry.value)
            .map_err(|error| format!("Could not remove '{}': {error}", entry.value)),
        Some(previous) => {
            let vtype = vtype_from_u32(previous.vtype).ok_or_else(|| {
                format!(
                    "Cannot restore '{}': unsupported registry type {}.",
                    entry.value, previous.vtype
                )
            })?;
            let value = RegValue {
                bytes: previous.bytes.clone(),
                vtype,
            };
            key.set_raw_value(&entry.value, &value)
                .map_err(|error| format!("Could not restore '{}': {error}", entry.value))
        }
    }
}

#[cfg(windows)]
fn vtype_from_u32(value: u32) -> Option<winreg::enums::RegType> {
    use winreg::enums::*;
    Some(match value {
        0 => REG_NONE,
        1 => REG_SZ,
        2 => REG_EXPAND_SZ,
        3 => REG_BINARY,
        4 => REG_DWORD,
        5 => REG_DWORD_BIG_ENDIAN,
        6 => REG_LINK,
        7 => REG_MULTI_SZ,
        8 => REG_RESOURCE_LIST,
        9 => REG_FULL_RESOURCE_DESCRIPTOR,
        10 => REG_RESOURCE_REQUIREMENTS_LIST,
        11 => REG_QWORD,
        _ => return None,
    })
}

#[cfg(windows)]
fn restore_effect(effect: &ResolvedEffect, previous: Option<&RawRegValue>) -> Result<(), String> {
    restore_entry(&EffectBackupEntry {
        key: effect.key.clone(),
        value: effect.value.clone(),
        kind: match effect.data {
            EffectData::Dword(_) => RegValueKind::Dword,
            EffectData::Text(_) => RegValueKind::String,
        },
        previous: previous.cloned(),
    })
}

/// Best-effort broadcast so theme and Explorer changes are noticed without
/// rebooting. Taskbar layout changes may still need an Explorer restart, which
/// the UI surfaces separately.
pub fn notify_shell() {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::{LPARAM, WPARAM};
        use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
        use windows::Win32::UI::WindowsAndMessaging::{
            SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE,
        };
        let mut message: Vec<u16> = "ImmersiveColorSet\0".encode_utf16().collect();
        unsafe {
            let _ = SendMessageTimeoutW(
                HWND_BROADCAST,
                WM_SETTINGCHANGE,
                WPARAM(0),
                LPARAM(message.as_mut_ptr() as isize),
                SMTO_ABORTIFHUNG,
                1000,
                None,
            );
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn manifest_with(effect: RegistryEffect, config: Vec<ConfigField>) -> PluginManifest {
        PluginManifest {
            schema_version: PLUGIN_SCHEMA_VERSION,
            id: "labs.effects".into(),
            name: "Effects".into(),
            description: "Test effects.".into(),
            version: "1.0.0".into(),
            author: "Labs".into(),
            homepage: None,
            license: None,
            category: PluginCategory::Taskbar,
            plugin_type: PluginType::Frontend,
            compatibility: Compatibility {
                windows: vec!["10".into(), "11".into()],
                min_build: None,
                max_build: None,
                architectures: vec!["x64".into()],
            },
            permissions: vec![EFFECT_PERMISSION.into()],
            dependencies: vec![],
            config,
            entry_point: "view.json".into(),
            ui: None,
            native: None,
            effects: Some(PluginEffects {
                restart_explorer: false,
                registry: vec![effect],
            }),
            screenshots: vec![],
            changelog: None,
            tags: vec![],
        }
    }

    fn test_effect() -> RegistryEffect {
        RegistryEffect {
            key: TEST_ALLOWED.key.into(),
            value: TEST_ALLOWED.value.into(),
            kind: RegValueKind::Dword,
            data: Some(json!(1)),
            config_key: None,
            description: None,
        }
    }

    #[test]
    fn rejects_undeclared_permission_and_unknown_keys() {
        let mut manifest = manifest_with(test_effect(), vec![]);
        manifest.permissions.clear();
        let (errors, _) = validate_effects(&manifest);
        assert!(errors.iter().any(|error| error.contains(EFFECT_PERMISSION)));

        let mut unknown = manifest_with(test_effect(), vec![]);
        if let Some(effects) = &mut unknown.effects {
            effects.registry[0].key = r"Software\Microsoft\Windows\CurrentVersion\Run".into();
        }
        let (errors, _) = validate_effects(&unknown);
        assert!(errors.iter().any(|error| error.contains("allowlist")));
    }

    #[test]
    fn rejects_bad_values_and_missing_config() {
        let mut bad = manifest_with(test_effect(), vec![]);
        if let Some(effects) = &mut bad.effects {
            effects.registry[0].data = Some(json!(99));
        }
        let (errors, _) = validate_effects(&bad);
        assert!(errors.iter().any(|error| error.contains("not allowed")));

        let mut missing = manifest_with(test_effect(), vec![]);
        if let Some(effects) = &mut missing.effects {
            effects.registry[0].data = None;
            effects.registry[0].config_key = Some("nope".into());
        }
        let (errors, _) = validate_effects(&missing);
        assert!(errors
            .iter()
            .any(|error| error.contains("unknown configuration")));
    }

    #[test]
    fn config_key_resolves_and_validates() {
        let config = vec![ConfigField {
            key: "enabled_flag".into(),
            label: "Enabled".into(),
            field_type: ConfigFieldType::Boolean,
            default: Value::Bool(false),
            description: None,
            options: vec![],
            min: None,
            max: None,
            step: None,
            placeholder: None,
        }];
        let mut effect = test_effect();
        effect.data = None;
        effect.config_key = Some("enabled_flag".into());
        let manifest = manifest_with(effect, config);
        let (errors, _) = validate_effects(&manifest);
        assert!(errors.is_empty(), "{errors:?}");

        let mut settings = Map::new();
        settings.insert("enabled_flag".into(), Value::Bool(true));
        let resolved = resolve_effect(
            &manifest.effects.as_ref().unwrap().registry[0],
            &manifest,
            &settings,
        )
        .expect("resolve");
        assert!(matches!(resolved.data, EffectData::Dword(1)));
    }

    #[cfg(windows)]
    #[test]
    fn apply_and_revert_round_trip() {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_ALL_ACCESS, KEY_READ, KEY_WRITE};
        use winreg::{RegKey, RegValue};

        fn cleanup() {
            if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER)
                .open_subkey_with_flags(TEST_ALLOWED.key, KEY_READ | KEY_WRITE)
            {
                let _ = key.delete_value(TEST_ALLOWED.value);
            }
        }

        let root = std::env::temp_dir().join(format!("lucent-effects-{}", now_id()));
        let manifest = manifest_with(test_effect(), vec![]);
        let settings = Map::new();

        // Start from a known absent value.
        cleanup();
        if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(TEST_ALLOWED.key) {
            assert!(key.get_value::<u32, _>(TEST_ALLOWED.value).is_err());
        }

        let report = apply(&root, &manifest.id, &manifest, &settings).expect("apply");
        assert_eq!(report.applied, 1);
        assert!(is_applied(&root, &manifest.id));
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(TEST_ALLOWED.key)
            .expect("key");
        assert_eq!(key.get_value::<u32, _>(TEST_ALLOWED.value).unwrap(), 1);

        // Change the data and re-apply: original backup must be preserved.
        let mut changed = manifest.clone();
        if let Some(effects) = &mut changed.effects {
            effects.registry[0].data = Some(json!(2));
        }
        apply(&root, &manifest.id, &changed, &settings).expect("re-apply");
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(TEST_ALLOWED.key)
            .expect("key");
        assert_eq!(key.get_value::<u32, _>(TEST_ALLOWED.value).unwrap(), 2);

        assert!(revert(&root, &manifest.id).expect("revert"));
        assert!(!is_applied(&root, &manifest.id));
        let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey(TEST_ALLOWED.key);
        if let Ok(key) = key {
            assert!(key.get_value::<u32, _>(TEST_ALLOWED.value).is_err());
        }

        // A pre-existing value of an unusual type must survive a full cycle.
        let original = RegValue {
            bytes: vec![1, 2, 3, 4, 5],
            vtype: winreg::enums::REG_BINARY,
        };
        {
            let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
                .create_subkey(TEST_ALLOWED.key)
                .expect("create test key");
            key.set_raw_value(TEST_ALLOWED.value, &original)
                .expect("seed binary value");
        }
        apply(&root, &manifest.id, &manifest, &settings).expect("apply over binary");
        revert(&root, &manifest.id).expect("revert binary");
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey_with_flags(TEST_ALLOWED.key, KEY_ALL_ACCESS)
            .expect("key");
        let restored = key.get_raw_value(TEST_ALLOWED.value).expect("restored");
        assert_eq!(restored.bytes, original.bytes);
        assert_eq!(restored.vtype, original.vtype);

        let _ = std::fs::remove_dir_all(&root);
        cleanup();
    }
}

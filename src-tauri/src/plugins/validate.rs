//! Manifest, package, compatibility and signature validation.

use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};

use ring::signature::{UnparsedPublicKey, ED25519};
use serde_json::Value;

use super::types::*;

const RESERVED_PROCESSES: &[&str] = &[
    "system",
    "registry",
    "memcompression",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "dwm.exe",
];

pub fn is_valid_plugin_id(id: &str) -> bool {
    let len = id.len();
    if !(2..=72).contains(&len) {
        return false;
    }
    if !id
        .chars()
        .next()
        .map(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit())
        .unwrap_or(false)
    {
        return false;
    }
    if id.contains("..") {
        return false;
    }
    id.chars()
        .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || matches!(ch, '-' | '_' | '.'))
}

pub fn is_valid_config_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 48
        && key
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
}

pub fn safe_relative_path(value: &str) -> Option<PathBuf> {
    if value.trim().is_empty() || value.len() > 180 {
        return None;
    }
    let path = Path::new(value);
    if path.is_absolute() {
        return None;
    }
    let mut output = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => output.push(part),
            _ => return None,
        }
    }
    if output.as_os_str().is_empty() {
        return None;
    }
    Some(output)
}

pub fn validate_manifest(manifest: &PluginManifest) -> (Vec<String>, Vec<String>) {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    if manifest.schema_version != PLUGIN_SCHEMA_VERSION {
        errors.push(format!(
            "Unsupported manifest schema version {}; expected {}.",
            manifest.schema_version, PLUGIN_SCHEMA_VERSION
        ));
    }
    if !is_valid_plugin_id(&manifest.id) {
        errors.push(
            "Plugin id must be 2-72 lowercase letters, digits, dots, dashes or underscores and must not contain '..'."
                .into(),
        );
    }
    if manifest.name.trim().is_empty() || manifest.name.len() > 64 {
        errors.push("Plugin name must be between 1 and 64 characters.".into());
    }
    if manifest.description.trim().is_empty() || manifest.description.len() > 600 {
        errors.push("Plugin description must be between 1 and 600 characters.".into());
    }
    if semver::Version::parse(&manifest.version).is_err() {
        errors.push(format!(
            "Plugin version '{}' is not valid SemVer.",
            manifest.version
        ));
    }
    if manifest.author.trim().is_empty() || manifest.author.len() > 96 {
        errors.push("Plugin author must be between 1 and 96 characters.".into());
    }
    if let Some(homepage) = &manifest.homepage {
        if !(homepage.starts_with("https://") || homepage.starts_with("http://")) {
            errors.push("Plugin homepage must be an http(s) URL.".into());
        }
    }

    let compatibility = &manifest.compatibility;
    if compatibility.windows.is_empty() {
        errors
            .push("compatibility.windows must list at least one supported Windows version.".into());
    }
    for version in &compatibility.windows {
        if !matches!(version.as_str(), "10" | "11") {
            errors.push(format!(
                "Unsupported Windows version '{}'; supported values are '10' and '11'.",
                version
            ));
        }
    }
    if let (Some(min), Some(max)) = (compatibility.min_build, compatibility.max_build) {
        if min > max {
            errors.push("compatibility.minBuild must not be greater than maxBuild.".into());
        }
    }
    if compatibility.architectures.is_empty() {
        errors.push("compatibility.architectures must list at least one architecture.".into());
    }
    for arch in &compatibility.architectures {
        if !matches!(arch.as_str(), "x64" | "x86" | "arm64") {
            errors.push(format!(
                "Unsupported architecture '{}'; supported values are x64, x86 and arm64.",
                arch
            ));
        }
    }

    let mut permissions = HashSet::new();
    for permission in &manifest.permissions {
        if !permission_known(permission) {
            errors.push(format!("Unknown permission '{permission}'."));
        }
        if !permissions.insert(permission.clone()) {
            warnings.push(format!("Duplicate permission '{permission}'."));
        }
    }

    let mut dependencies = HashSet::new();
    for dependency in &manifest.dependencies {
        if !is_valid_plugin_id(&dependency.id) {
            errors.push(format!("Invalid dependency id '{}'.", dependency.id));
        }
        if dependency.id == manifest.id {
            errors.push("A plugin cannot depend on itself.".into());
        }
        if semver::VersionReq::parse(&dependency.version).is_err() {
            errors.push(format!(
                "Dependency '{}' has invalid version requirement '{}'.",
                dependency.id, dependency.version
            ));
        }
        if !dependencies.insert(dependency.id.clone()) {
            warnings.push(format!("Duplicate dependency '{}'.", dependency.id));
        }
    }

    let mut config_keys = HashSet::new();
    for field in &manifest.config {
        if !is_valid_config_key(&field.key) {
            errors.push(format!("Invalid configuration key '{}'.", field.key));
        }
        if !config_keys.insert(field.key.clone()) {
            errors.push(format!("Duplicate configuration key '{}'.", field.key));
        }
        if field.label.trim().is_empty() {
            errors.push(format!(
                "Configuration field '{}' needs a label.",
                field.key
            ));
        }
        if field.field_type == ConfigFieldType::Select && field.options.is_empty() {
            errors.push(format!(
                "Select configuration field '{}' must declare options.",
                field.key
            ));
        }
        if field.field_type == ConfigFieldType::Number {
            if let (Some(min), Some(max)) = (field.min, field.max) {
                if min > max {
                    errors.push(format!(
                        "Configuration field '{}' has min greater than max.",
                        field.key
                    ));
                }
            }
        }
        if !config_default_matches(field) {
            errors.push(format!(
                "Default value for configuration field '{}' does not match its type.",
                field.key
            ));
        }
    }

    match safe_relative_path(&manifest.entry_point) {
        Some(path) => {
            let extension = path
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            match manifest.plugin_type {
                PluginType::Frontend if extension != "json" => {
                    errors.push("Frontend entryPoint must be a relative .json view file.".into())
                }
                PluginType::Native if extension != "dll" => {
                    errors.push("Native entryPoint must be a relative .dll file.".into())
                }
                _ => {}
            }
        }
        None => errors.push(
            "entryPoint must be a safe relative path without '..', drive or root components."
                .into(),
        ),
    }

    match manifest.plugin_type {
        PluginType::Frontend => {
            if manifest.native.is_some() {
                warnings
                    .push("Frontend plugin declares a native block; it will be ignored.".into());
            }
        }
        PluginType::Native => {
            let Some(native) = &manifest.native else {
                errors.push(
                    "Native plugins must declare a native block with explicit targets.".into(),
                );
                return (errors, warnings);
            };
            if native.targets.is_empty() {
                errors.push(
                    "Native plugins must declare at least one explicit process target.".into(),
                );
            }
            let mut targets = HashSet::new();
            for target in &native.targets {
                if !is_allowed_target_name(&target.executable) {
                    errors.push(format!(
                        "Native target '{}' is not allowed. Use a plain, non-protected executable name.",
                        target.executable
                    ));
                }
                if !matches!(target.architecture.as_str(), "x64" | "x86" | "arm64") {
                    errors.push(format!(
                        "Native target '{}' has unsupported architecture '{}'.",
                        target.executable, target.architecture
                    ));
                }
                if !targets.insert(target.executable.to_ascii_lowercase()) {
                    warnings.push(format!("Duplicate native target '{}'.", target.executable));
                }
            }
            if !manifest
                .permissions
                .iter()
                .any(|p| p == "native:process-target")
            {
                warnings.push(
                    "Native plugin targets processes but does not declare native:process-target."
                        .into(),
                );
            }
            if native.requires_elevation {
                warnings.push(
                    "This native plugin requests elevation. Lucent does not elevate the main process."
                        .into(),
                );
            }
        }
    }

    if manifest.ui.is_some() && manifest.plugin_type == PluginType::Native {
        warnings.push("Native plugins cannot contribute a frontend view.".into());
    }
    if let Some(ui) = &manifest.ui {
        validate_ui(ui, &manifest.permissions, &mut errors, &mut warnings);
    }

    let (effect_errors, effect_warnings) = super::effects::validate_effects(manifest);
    errors.extend(effect_errors);
    warnings.extend(effect_warnings);

    (errors, warnings)
}

fn config_default_matches(field: &ConfigField) -> bool {
    if field.default.is_null() {
        return true;
    }
    match field.field_type {
        ConfigFieldType::String
        | ConfigFieldType::Color
        | ConfigFieldType::Textarea
        | ConfigFieldType::Path => field.default.is_string(),
        ConfigFieldType::Number => field.default.is_number(),
        ConfigFieldType::Boolean => field.default.is_boolean(),
        ConfigFieldType::Select => field
            .default
            .as_str()
            .map(|value| field.options.iter().any(|option| option.value == value))
            .unwrap_or(false),
    }
}

pub fn validate_ui(
    ui: &PluginUi,
    permissions: &[String],
    errors: &mut Vec<String>,
    warnings: &mut Vec<String>,
) {
    if ui.elements.is_empty() {
        warnings.push("Declarative plugin view has no elements.".into());
    }
    if ui.elements.len() > 40 {
        errors.push("Declarative plugin view has more than 40 elements.".into());
    }
    if let Some(layout) = &ui.layout {
        if !matches!(layout.as_str(), "stack" | "row" | "grid") {
            errors.push(format!("Unknown plugin view layout '{layout}'."));
        }
    }
    for element in &ui.elements {
        if !matches!(
            element.kind.as_str(),
            "heading" | "text" | "metric" | "clock" | "progress" | "divider" | "badge" | "list"
        ) {
            errors.push(format!(
                "Unknown plugin view element type '{}'.",
                element.kind
            ));
        }
        if let Some(source) = &element.source {
            match source_permission(source) {
                Some("unknown") => errors.push(format!("Unknown data source '{source}'.")),
                Some(permission) if !permissions.iter().any(|item| item == permission) => {
                    errors.push(format!(
                        "View source '{source}' requires permission '{permission}'."
                    ));
                }
                _ => {}
            }
        }
        if let Some(text) = &element.value {
            if text.len() > 240 {
                errors.push("Plugin view text is limited to 240 characters per element.".into());
            }
        }
        if let Some(label) = &element.label {
            if label.len() > 120 {
                warnings.push("Plugin view label is longer than 120 characters.".into());
            }
        }
    }
}

pub fn validate_package_bytes(
    package: &PluginPackage,
    bytes_len: usize,
) -> (Vec<String>, Vec<String>) {
    let (mut errors, warnings) = validate_manifest(&package.manifest);
    if package.package_format != PACKAGE_FORMAT_VERSION {
        errors.push(format!(
            "Unsupported package format {}; expected {}.",
            package.package_format, PACKAGE_FORMAT_VERSION
        ));
    }
    if bytes_len > 8 * 1024 * 1024 {
        errors.push("Package exceeds the 8 MB limit.".into());
    }
    if package.manifest.plugin_type == PluginType::Native {
        errors.push(
            "Native plugins are installed from a local folder only. Marketplace packages cannot ship DLLs."
                .into(),
        );
    }
    let mut paths = HashSet::new();
    let mut total = 0usize;
    let mut entry_found = false;
    for file in &package.files {
        let Some(relative) = safe_relative_path(&file.path) else {
            errors.push(format!("Package file path '{}' is not safe.", file.path));
            continue;
        };
        if !paths.insert(relative.to_string_lossy().to_ascii_lowercase()) {
            errors.push(format!("Duplicate package file '{}'.", file.path));
        }
        if file.content.len() > 2 * 1024 * 1024 {
            errors.push(format!("Package file '{}' exceeds 2 MB.", file.path));
        }
        total += file.content.len();
        if relative.to_string_lossy() == package.manifest.entry_point {
            entry_found = true;
        }
    }
    if total > 6 * 1024 * 1024 {
        errors.push("Package file payload exceeds the 6 MB limit.".into());
    }
    if package.manifest.plugin_type == PluginType::Frontend && !entry_found {
        errors.push(format!(
            "Package does not contain its entryPoint '{}'.",
            package.manifest.entry_point
        ));
    }
    (errors, warnings)
}

/// Reads the declarative view from the package entry point, falling back to the
/// inline manifest view. Returns a validation error for invalid JSON.
pub fn parse_package_ui(package: &PluginPackage) -> Result<PluginUi, String> {
    let entry = package
        .files
        .iter()
        .find(|file| file.path == package.manifest.entry_point)
        .ok_or_else(|| format!("Entry view '{}' is missing.", package.manifest.entry_point))?;
    let ui: PluginUi = serde_json::from_str(&entry.content)
        .map_err(|error| format!("Entry view is not valid JSON: {error}"))?;
    if ui.elements.is_empty() {
        return Err("Entry view has no elements.".into());
    }
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    validate_ui(
        &ui,
        &package.manifest.permissions,
        &mut errors,
        &mut warnings,
    );
    if !errors.is_empty() {
        return Err(errors.join(" "));
    }
    Ok(ui)
}

pub fn check_compatibility(
    manifest: &PluginManifest,
    windows: &WindowsInfo,
) -> Result<(), Vec<String>> {
    let mut errors = Vec::new();
    if !manifest
        .compatibility
        .windows
        .iter()
        .any(|version| version == &windows.version)
    {
        errors.push(format!(
            "Requires Windows {} but this system is Windows {}.",
            manifest.compatibility.windows.join("/"),
            windows.version
        ));
    }
    if let Some(min) = manifest.compatibility.min_build {
        if windows.build < min {
            errors.push(format!(
                "Requires Windows build {min} or newer; this system is build {}.",
                windows.build
            ));
        }
    }
    if let Some(max) = manifest.compatibility.max_build {
        if windows.build > max {
            errors.push(format!(
                "Supports Windows builds up to {max}; this system is build {}.",
                windows.build
            ));
        }
    }
    if !manifest
        .compatibility
        .architectures
        .iter()
        .any(|arch| arch == &windows.architecture)
    {
        errors.push(format!(
            "Supports {} but this system is {}.",
            manifest.compatibility.architectures.join("/"),
            windows.architecture
        ));
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

pub fn check_dependencies(
    manifest: &PluginManifest,
    installed: &[InstalledPlugin],
) -> (Vec<String>, Vec<String>) {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    for dependency in &manifest.dependencies {
        let Some(plugin) = installed
            .iter()
            .find(|item| item.manifest.id == dependency.id)
        else {
            if dependency.optional {
                warnings.push(format!(
                    "Optional dependency '{}' is not installed.",
                    dependency.id
                ));
            } else {
                errors.push(format!(
                    "Missing dependency '{}' ({}).",
                    dependency.id, dependency.version
                ));
            }
            continue;
        };
        let requested = match semver::VersionReq::parse(&dependency.version) {
            Ok(requested) => requested,
            Err(_) => {
                errors.push(format!(
                    "Dependency '{}' has an invalid version requirement.",
                    dependency.id
                ));
                continue;
            }
        };
        let version = match semver::Version::parse(&plugin.manifest.version) {
            Ok(version) => version,
            Err(_) => {
                errors.push(format!(
                    "Installed dependency '{}' has an invalid version.",
                    dependency.id
                ));
                continue;
            }
        };
        if !requested.matches(&version) {
            errors.push(format!(
                "Dependency '{}' requires {}, but {} is installed.",
                dependency.id, dependency.version, plugin.manifest.version
            ));
        }
    }
    (errors, warnings)
}

pub fn validate_settings(
    manifest: &PluginManifest,
    settings: &serde_json::Map<String, Value>,
) -> Result<serde_json::Map<String, Value>, Vec<String>> {
    let mut errors = Vec::new();
    let mut output = manifest.default_settings();
    for field in &manifest.config {
        let Some(value) = settings.get(&field.key) else {
            continue;
        };
        match field.field_type {
            ConfigFieldType::String
            | ConfigFieldType::Textarea
            | ConfigFieldType::Path
            | ConfigFieldType::Color => match value.as_str() {
                Some(text) => {
                    if text.len() > 4096 {
                        errors.push(format!("Configuration '{}' is too long.", field.label));
                    } else if field.field_type == ConfigFieldType::Color
                        && !text.is_empty()
                        && !is_hex_color(text)
                    {
                        errors.push(format!(
                            "Configuration '{}' must be a hex color.",
                            field.label
                        ));
                    } else {
                        output.insert(field.key.clone(), Value::String(text.to_string()));
                    }
                }
                None => errors.push(format!("Configuration '{}' must be text.", field.label)),
            },
            ConfigFieldType::Number => match value.as_f64() {
                Some(number) => {
                    let min = field.min.unwrap_or(f64::MIN);
                    let max = field.max.unwrap_or(f64::MAX);
                    if !number.is_finite() || number < min || number > max {
                        errors.push(format!(
                            "Configuration '{}' must be between {min} and {max}.",
                            field.label
                        ));
                    } else {
                        output.insert(field.key.clone(), value.clone());
                    }
                }
                None => errors.push(format!("Configuration '{}' must be a number.", field.label)),
            },
            ConfigFieldType::Boolean => match value.as_bool() {
                Some(boolean) => {
                    output.insert(field.key.clone(), Value::Bool(boolean));
                }
                None => errors.push(format!(
                    "Configuration '{}' must be true or false.",
                    field.label
                )),
            },
            ConfigFieldType::Select => match value.as_str() {
                Some(choice) if field.options.iter().any(|option| option.value == choice) => {
                    output.insert(field.key.clone(), Value::String(choice.to_string()));
                }
                _ => errors.push(format!(
                    "Configuration '{}' must be one of the declared options.",
                    field.label
                )),
            },
        }
    }
    if errors.is_empty() {
        Ok(output)
    } else {
        Err(errors)
    }
}

pub fn is_hex_color(value: &str) -> bool {
    let value = value.trim();
    value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

pub fn verify_ed25519(
    public_key_hex: &str,
    signature_hex: &str,
    digest: &[u8],
) -> Result<(), String> {
    let public_key = hex::decode(public_key_hex.trim())
        .map_err(|_| "Trusted public key is not valid hex.".to_string())?;
    let signature = hex::decode(signature_hex.trim())
        .map_err(|_| "Package signature is not valid hex.".to_string())?;
    if public_key.len() != 32 {
        return Err("Trusted Ed25519 public key must be 32 bytes.".into());
    }
    if signature.len() != 64 {
        return Err("Ed25519 signature must be 64 bytes.".into());
    }
    UnparsedPublicKey::new(&ED25519, public_key.as_slice())
        .verify(digest, signature.as_slice())
        .map_err(|_| "Package signature verification failed.".to_string())
}

/// Minimal PE header inspection. We never load a DLL at this point; this only
/// identifies its machine type so the UI can reject an architecture mismatch.
pub fn pe_machine(bytes: &[u8]) -> Result<&'static str, String> {
    if bytes.len() < 0x40 || &bytes[0..2] != b"MZ" {
        return Err("File is not a PE module (missing MZ header).".into());
    }
    let offset = u32::from_le_bytes([bytes[0x3c], bytes[0x3d], bytes[0x3e], bytes[0x3f]]) as usize;
    if offset + 6 > bytes.len() || &bytes[offset..offset + 4] != b"PE\0\0" {
        return Err("File is not a PE module (missing PE signature).".into());
    }
    let machine = u16::from_le_bytes([bytes[offset + 4], bytes[offset + 5]]);
    match machine {
        0x8664 => Ok("x64"),
        0x014c => Ok("x86"),
        0xaa64 => Ok("arm64"),
        other => Err(format!("Unsupported PE machine type 0x{other:04x}.")),
    }
}

pub fn module_architecture(path: &Path) -> Result<&'static str, String> {
    let bytes =
        std::fs::read(path).map_err(|error| format!("Could not read native module: {error}"))?;
    if bytes.len() > 64 * 1024 * 1024 {
        return Err("Native module exceeds the 64 MB validation limit.".into());
    }
    pe_machine(&bytes[..bytes.len().min(4096)])
}

pub fn is_allowed_target_name(executable: &str) -> bool {
    let lower = executable.trim().to_ascii_lowercase();
    if !lower.ends_with(".exe")
        || lower.contains('*')
        || lower.contains('\\')
        || lower.contains('/')
    {
        return false;
    }
    if lower == "explorer.exe" {
        return true;
    }
    if RESERVED_PROCESSES.iter().any(|item| *item == lower) {
        return false;
    }
    lower
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_' | ' '))
        && !lower.trim().is_empty()
}

pub fn windows_info() -> WindowsInfo {
    let mut info = WindowsInfo {
        version: "10".into(),
        build: 0,
        ubr: 0,
        display_version: "Unknown".into(),
        product_name: "Windows".into(),
        architecture: std::env::consts::ARCH
            .replace("x86_64", "x64")
            .replace("aarch64", "arm64")
            .replace("x86", "x86"),
    };
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_LOCAL_MACHINE;
        use winreg::RegKey;
        if let Ok(key) = RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion")
        {
            if let Ok(build) = key.get_value::<String, _>("CurrentBuildNumber") {
                info.build = build.parse().unwrap_or(0);
            }
            if let Ok(ubr) = key.get_value::<u32, _>("UBR") {
                info.ubr = ubr;
            }
            if let Ok(display) = key.get_value::<String, _>("DisplayVersion") {
                info.display_version = display;
            }
            if let Ok(product) = key.get_value::<String, _>("ProductName") {
                info.product_name = product;
            }
        }
        info.version = if info.build >= 22000 {
            "11".into()
        } else if info.build >= 10240 {
            "10".into()
        } else {
            "other".into()
        };
    }
    info
}

pub fn semver_satisfies(version: &str, requirement: &str) -> bool {
    let Ok(version) = semver::Version::parse(version) else {
        return false;
    };
    let Ok(requirement) = semver::VersionReq::parse(requirement) else {
        return false;
    };
    requirement.matches(&version)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    hex::encode(digest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::Digest;

    fn sample_manifest() -> PluginManifest {
        PluginManifest {
            schema_version: PLUGIN_SCHEMA_VERSION,
            id: "labs.test-widget".into(),
            name: "Test widget".into(),
            description: "A test plugin.".into(),
            version: "1.0.0".into(),
            author: "Lucent Labs".into(),
            homepage: None,
            license: Some("MIT".into()),
            category: PluginCategory::DesktopWidget,
            plugin_type: PluginType::Frontend,
            compatibility: Compatibility {
                windows: vec!["10".into(), "11".into()],
                min_build: Some(19041),
                max_build: None,
                architectures: vec!["x64".into()],
            },
            permissions: vec!["read:system-metrics".into()],
            dependencies: vec![],
            config: vec![ConfigField {
                key: "accent".into(),
                label: "Accent".into(),
                field_type: ConfigFieldType::Color,
                default: Value::String("#B6F09C".into()),
                description: None,
                options: vec![],
                min: None,
                max: None,
                step: None,
                placeholder: None,
            }],
            entry_point: "view.json".into(),
            ui: Some(PluginUi {
                layout: Some("stack".into()),
                elements: vec![UiElement {
                    kind: "metric".into(),
                    label: Some("CPU".into()),
                    value: None,
                    source: Some("system.metrics.cpu".into()),
                    format: Some("percent".into()),
                    max: None,
                    icon: None,
                }],
            }),
            native: None,
            effects: None,
            screenshots: vec![],
            changelog: None,
            tags: vec![],
        }
    }

    #[test]
    fn valid_manifest_passes() {
        let (errors, _) = validate_manifest(&sample_manifest());
        assert!(errors.is_empty(), "{errors:?}");
    }

    #[test]
    fn rejects_bad_ids_and_paths() {
        let mut manifest = sample_manifest();
        manifest.id = "../evil".into();
        manifest.entry_point = "../outside.json".into();
        let (errors, _) = validate_manifest(&manifest);
        assert!(errors.iter().any(|error| error.contains("Plugin id")));
        assert!(errors.iter().any(|error| error.contains("entryPoint")));
    }

    #[test]
    fn rejects_unknown_permission_and_bad_source() {
        let mut manifest = sample_manifest();
        manifest.permissions = vec!["read:everything".into()];
        let (errors, _) = validate_manifest(&manifest);
        assert!(errors
            .iter()
            .any(|error| error.contains("Unknown permission")));
        assert!(errors
            .iter()
            .any(|error| error.contains("requires permission 'read:system-metrics'")));
    }

    #[test]
    fn compatibility_checks_build_and_arch() {
        let manifest = sample_manifest();
        let win = WindowsInfo {
            version: "11".into(),
            build: 22631,
            ubr: 1,
            display_version: "23H2".into(),
            product_name: "Windows 11".into(),
            architecture: "x64".into(),
        };
        assert!(check_compatibility(&manifest, &win).is_ok());
        let old = WindowsInfo {
            build: 17763,
            ..win.clone()
        };
        assert!(check_compatibility(&manifest, &old).is_err());
        let arm = WindowsInfo {
            architecture: "arm64".into(),
            ..win
        };
        assert!(check_compatibility(&manifest, &arm).is_err());
    }

    #[test]
    fn dependency_requirements_are_enforced() {
        let mut manifest = sample_manifest();
        manifest.dependencies = vec![PluginDependency {
            id: "labs.shared".into(),
            version: "^1.2.0".into(),
            optional: false,
        }];
        let mut dependency = InstalledPlugin {
            manifest: sample_manifest(),
            enabled: true,
            settings: Default::default(),
            installed_at: now_iso(),
            updated_at: now_iso(),
            source: "test".into(),
            source_url: None,
            package_sha256: "0".into(),
            signature: None,
            verified: true,
            payload_dir: "test".into(),
            files: vec![],
            status: PluginStatus::Ready,
            status_detail: None,
            previous_version: None,
        };
        dependency.manifest.id = "labs.shared".into();
        dependency.manifest.version = "1.1.0".into();
        let (errors, _) = check_dependencies(&manifest, &[dependency.clone()]);
        assert!(errors.iter().any(|error| error.contains("requires ^1.2.0")));
        dependency.manifest.version = "1.3.0".into();
        let (errors, _) = check_dependencies(&manifest, &[dependency]);
        assert!(errors.is_empty());
    }

    #[test]
    fn settings_are_typed_and_bounded() {
        let mut manifest = sample_manifest();
        manifest.config.push(ConfigField {
            key: "opacity".into(),
            label: "Opacity".into(),
            field_type: ConfigFieldType::Number,
            default: Value::from(0.8),
            description: None,
            options: vec![],
            min: Some(0.2),
            max: Some(1.0),
            step: Some(0.05),
            placeholder: None,
        });
        let mut settings = serde_json::Map::new();
        settings.insert("accent".into(), Value::String("#123456".into()));
        settings.insert("opacity".into(), Value::from(0.4));
        let saved = validate_settings(&manifest, &settings).unwrap();
        assert_eq!(saved["accent"], "#123456");
        assert_eq!(saved["opacity"], 0.4);
        settings.insert("opacity".into(), Value::from(4.0));
        assert!(validate_settings(&manifest, &settings).is_err());
        settings.insert("accent".into(), Value::String("red".into()));
        assert!(validate_settings(&manifest, &settings).is_err());
    }

    #[test]
    fn signature_round_trip_and_tamper_rejection() {
        use ring::rand::SystemRandom;
        use ring::signature::{Ed25519KeyPair, KeyPair};
        let rng = SystemRandom::new();
        let document = Ed25519KeyPair::generate_pkcs8(&rng).unwrap();
        let pair = Ed25519KeyPair::from_pkcs8(document.as_ref()).unwrap();
        let digest = sha2::Sha256::digest(b"package-bytes");
        let signature = pair.sign(&digest);
        let public = hex::encode(pair.public_key().as_ref());
        assert!(verify_ed25519(&public, &hex::encode(signature.as_ref()), &digest).is_ok());
        let tampered = sha2::Sha256::digest(b"other-bytes");
        assert!(verify_ed25519(&public, &hex::encode(signature.as_ref()), &tampered).is_err());
    }

    #[test]
    fn native_targets_are_explicit_and_protected_processes_are_rejected() {
        assert!(is_allowed_target_name("explorer.exe"));
        assert!(is_allowed_target_name("Notepad.exe"));
        assert!(!is_allowed_target_name("*.exe"));
        assert!(!is_allowed_target_name("lsass.exe"));
        assert!(!is_allowed_target_name("C:\\Windows\\explorer.exe"));
    }

    #[test]
    fn pe_machine_detection() {
        let mut bytes = vec![0u8; 0x100];
        bytes[0] = b'M';
        bytes[1] = b'Z';
        bytes[0x3c..0x40].copy_from_slice(&0x80u32.to_le_bytes());
        bytes[0x80..0x84].copy_from_slice(b"PE\0\0");
        bytes[0x84..0x86].copy_from_slice(&0x8664u16.to_le_bytes());
        assert_eq!(pe_machine(&bytes).unwrap(), "x64");
        bytes[0x84..0x86].copy_from_slice(&0x014cu16.to_le_bytes());
        assert_eq!(pe_machine(&bytes).unwrap(), "x86");
    }
}

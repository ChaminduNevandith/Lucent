//! Domain types for the Lucent plugin platform.
//!
//! The manifest is deliberately data-first. A frontend plugin ships a
//! declarative view description instead of executable JavaScript, so installing
//! a plugin never grants it the Tauri command surface. Native plugins declare
//! explicit process targets and are treated as privileged code.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const PLUGIN_SCHEMA_VERSION: u32 = 1;
pub const STATE_SCHEMA_VERSION: u32 = 1;
pub const PACKAGE_FORMAT_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PluginCategory {
    DesktopWidget,
    Theme,
    Taskbar,
    FileExplorer,
    WindowAppearance,
    WindowAnimation,
    StartMenu,
    SystemMonitor,
}

impl PluginCategory {
    #[allow(dead_code)]
    pub fn all() -> [PluginCategory; 8] {
        [
            PluginCategory::DesktopWidget,
            PluginCategory::Theme,
            PluginCategory::Taskbar,
            PluginCategory::FileExplorer,
            PluginCategory::WindowAppearance,
            PluginCategory::WindowAnimation,
            PluginCategory::StartMenu,
            PluginCategory::SystemMonitor,
        ]
    }

    #[allow(dead_code)]
    pub fn label(self) -> &'static str {
        match self {
            PluginCategory::DesktopWidget => "Desktop widget",
            PluginCategory::Theme => "Theme",
            PluginCategory::Taskbar => "Taskbar",
            PluginCategory::FileExplorer => "File Explorer",
            PluginCategory::WindowAppearance => "Window appearance",
            PluginCategory::WindowAnimation => "Window animation",
            PluginCategory::StartMenu => "Start menu",
            PluginCategory::SystemMonitor => "System monitoring",
        }
    }

    #[allow(dead_code)]
    pub fn key(self) -> &'static str {
        match self {
            PluginCategory::DesktopWidget => "desktop-widget",
            PluginCategory::Theme => "theme",
            PluginCategory::Taskbar => "taskbar",
            PluginCategory::FileExplorer => "file-explorer",
            PluginCategory::WindowAppearance => "window-appearance",
            PluginCategory::WindowAnimation => "window-animation",
            PluginCategory::StartMenu => "start-menu",
            PluginCategory::SystemMonitor => "system-monitor",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PluginType {
    Frontend,
    Native,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Compatibility {
    #[serde(default)]
    pub windows: Vec<String>,
    #[serde(default)]
    pub min_build: Option<u32>,
    #[serde(default)]
    pub max_build: Option<u32>,
    #[serde(default)]
    pub architectures: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDependency {
    pub id: String,
    pub version: String,
    #[serde(default)]
    pub optional: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ConfigFieldType {
    #[default]
    String,
    Number,
    Boolean,
    Select,
    Color,
    Textarea,
    Path,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigOption {
    pub value: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigField {
    pub key: String,
    pub label: String,
    #[serde(default, rename = "type")]
    pub field_type: ConfigFieldType,
    #[serde(default)]
    pub default: Value,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub options: Vec<ConfigOption>,
    #[serde(default)]
    pub min: Option<f64>,
    #[serde(default)]
    pub max: Option<f64>,
    #[serde(default)]
    pub step: Option<f64>,
    #[serde(default)]
    pub placeholder: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginScreenshot {
    pub title: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub accent: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PluginUi {
    #[serde(default)]
    pub layout: Option<String>,
    #[serde(default)]
    pub elements: Vec<UiElement>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiElement {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub value: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub max: Option<f64>,
    #[serde(default)]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeTarget {
    pub executable: String,
    pub architecture: String,
    #[serde(default)]
    pub optional: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeSpec {
    pub targets: Vec<NativeTarget>,
    #[serde(default)]
    pub requires_elevation: bool,
    #[serde(default)]
    pub api_version: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
}

/// Registry value types that the safe effects engine can write.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RegValueKind {
    Dword,
    String,
}

/// A single, reversible HKCU registry write declared by a plugin.
///
/// `key` is always relative to `HKEY_CURRENT_USER`; the hive cannot be chosen by
/// the plugin. The host validates `key` and `value` against a fixed allowlist, so
/// a manifest cannot write arbitrary registry locations.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryEffect {
    pub key: String,
    pub value: String,
    pub kind: RegValueKind,
    /// Literal data. A number for `dword`, a string for `string`.
    #[serde(default)]
    pub data: Option<Value>,
    /// Alternative to `data`: resolve the value from this configuration field at
    /// apply time, so changing settings updates the effect.
    #[serde(default)]
    pub config_key: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
}

/// Declarative Windows effects applied when a plugin is enabled and reverted
/// when it is disabled or uninstalled. Only HKCU allowlisted values are allowed.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginEffects {
    #[serde(default)]
    pub restart_explorer: bool,
    #[serde(default)]
    pub registry: Vec<RegistryEffect>,
}

/// Live status of a plugin's Windows effects.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectState {
    pub applied: bool,
    pub count: usize,
    pub restart_explorer: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub author: String,
    #[serde(default)]
    pub homepage: Option<String>,
    #[serde(default)]
    pub license: Option<String>,
    pub category: PluginCategory,
    #[serde(rename = "type")]
    pub plugin_type: PluginType,
    pub compatibility: Compatibility,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub dependencies: Vec<PluginDependency>,
    #[serde(default)]
    pub config: Vec<ConfigField>,
    pub entry_point: String,
    #[serde(default)]
    pub ui: Option<PluginUi>,
    #[serde(default)]
    pub native: Option<NativeSpec>,
    #[serde(default)]
    pub effects: Option<PluginEffects>,
    #[serde(default)]
    pub screenshots: Vec<PluginScreenshot>,
    #[serde(default)]
    pub changelog: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
}

impl PluginManifest {
    pub fn default_settings(&self) -> Map<String, Value> {
        let mut map = Map::new();
        for field in &self.config {
            map.insert(field.key.clone(), field.default.clone());
        }
        map
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageFile {
    pub path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginPackage {
    pub package_format: u32,
    pub manifest: PluginManifest,
    #[serde(default)]
    pub files: Vec<PackageFile>,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignatureInfo {
    pub algorithm: String,
    pub key_id: String,
    pub value: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PluginStatus {
    Ready,
    Disabled,
    Incompatible,
    MissingDependency,
    Error,
    NativeRuntimeUnavailable,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledFile {
    pub path: String,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPlugin {
    pub manifest: PluginManifest,
    pub enabled: bool,
    pub settings: Map<String, Value>,
    pub installed_at: String,
    pub updated_at: String,
    pub source: String,
    #[serde(default)]
    pub source_url: Option<String>,
    pub package_sha256: String,
    #[serde(default)]
    pub signature: Option<SignatureInfo>,
    pub verified: bool,
    pub payload_dir: String,
    #[serde(default)]
    pub files: Vec<InstalledFile>,
    pub status: PluginStatus,
    #[serde(default)]
    pub status_detail: Option<String>,
    #[serde(default)]
    pub previous_version: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HistoryAction {
    Install,
    Update,
    Uninstall,
    Enable,
    Disable,
    Configure,
    Rollback,
    Repair,
    Verify,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub plugin_id: String,
    pub plugin_name: String,
    pub action: HistoryAction,
    pub version: String,
    pub at: String,
    pub success: bool,
    #[serde(default)]
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SnapshotKind {
    Package,
    Settings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSnapshot {
    pub id: String,
    pub plugin_id: String,
    pub kind: SnapshotKind,
    pub created_at: String,
    pub reason: String,
    pub plugin: InstalledPlugin,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSnapshotView {
    pub id: String,
    pub plugin_id: String,
    pub kind: SnapshotKind,
    pub created_at: String,
    pub reason: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginStoreState {
    pub schema_version: u32,
    pub native_runtime_consent: bool,
    pub allow_unsigned: bool,
    pub installed: Vec<InstalledPlugin>,
    pub history: Vec<HistoryEntry>,
    #[serde(default)]
    pub catalogue_url: Option<String>,
    #[serde(default)]
    pub updated_at: String,
}

impl Default for PluginStoreState {
    fn default() -> Self {
        Self {
            schema_version: STATE_SCHEMA_VERSION,
            native_runtime_consent: false,
            allow_unsigned: false,
            installed: Vec::new(),
            history: Vec::new(),
            catalogue_url: None,
            updated_at: now_iso(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogueVersion {
    pub version: String,
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub signature: Option<String>,
    #[serde(default)]
    pub key_id: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub published_at: Option<String>,
    #[serde(default)]
    pub min_app_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogueEntry {
    pub manifest: PluginManifest,
    #[serde(default)]
    pub versions: Vec<CatalogueVersion>,
    #[serde(default)]
    pub featured: bool,
    #[serde(default)]
    pub downloads: Option<u64>,
    #[serde(default)]
    pub rating: Option<f64>,
    #[serde(default)]
    pub changelog: Option<String>,
}

impl CatalogueEntry {
    pub fn latest_version(&self) -> Option<&CatalogueVersion> {
        self.versions
            .iter()
            .filter(|version| semver::Version::parse(&version.version).is_ok())
            .max_by(|a, b| {
                let a = semver::Version::parse(&a.version).ok();
                let b = semver::Version::parse(&b.version).ok();
                a.cmp(&b)
            })
    }

    pub fn version(&self, version: &str) -> Option<&CatalogueVersion> {
        self.versions.iter().find(|item| item.version == version)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalogue {
    pub schema_version: u32,
    pub name: String,
    pub generated_at: String,
    #[serde(default)]
    pub notices: Vec<String>,
    #[serde(default)]
    pub plugins: Vec<CatalogueEntry>,
}

impl Catalogue {
    pub fn entry(&self, id: &str) -> Option<&CatalogueEntry> {
        self.plugins.iter().find(|entry| entry.manifest.id == id)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogueCache {
    pub fetched_at: String,
    pub source: String,
    pub etag: Option<String>,
    pub catalogue: Catalogue,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsInfo {
    pub version: String,
    pub build: u32,
    pub ubr: u32,
    pub display_version: String,
    pub product_name: String,
    pub architecture: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeRuntimeInfo {
    pub consented: bool,
    pub runtime_available: bool,
    pub injection_supported: bool,
    pub detail: String,
    pub policy: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeTargetReport {
    pub executable: String,
    pub architecture: String,
    pub running_pid: Option<u32>,
    pub allowed: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePreflightReport {
    pub plugin_id: String,
    pub manifest_architecture: String,
    pub module_architecture: Option<String>,
    pub module_sha256: Option<String>,
    pub runtime_available: bool,
    pub ready_for_injection: bool,
    pub targets: Vec<NativeTargetReport>,
    pub blockers: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableUpdate {
    pub version: String,
    pub size: Option<u64>,
    pub published_at: Option<String>,
    pub changelog: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPluginView {
    pub manifest: PluginManifest,
    pub enabled: bool,
    pub settings: Map<String, Value>,
    pub installed_at: String,
    pub updated_at: String,
    pub source: String,
    pub source_url: Option<String>,
    pub package_sha256: String,
    pub signature: Option<SignatureInfo>,
    pub verified: bool,
    pub status: PluginStatus,
    pub status_detail: Option<String>,
    pub previous_version: Option<String>,
    pub update: Option<AvailableUpdate>,
    pub snapshots: Vec<PluginSnapshotView>,
    pub native_preflight: Option<NativePreflightReport>,
    pub ui: Option<PluginUi>,
    pub effects_state: Option<EffectState>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSnapshotState {
    pub installed: Vec<InstalledPluginView>,
    pub catalogue: Catalogue,
    pub catalogue_source: String,
    pub catalogue_fetched_at: Option<String>,
    pub catalogue_error: Option<String>,
    pub windows: WindowsInfo,
    pub native_runtime: NativeRuntimeInfo,
    pub updates_available: usize,
    pub history: Vec<HistoryEntry>,
    pub allow_unsigned: bool,
    pub trusted_keys: Vec<TrustedKeyView>,
    pub plugin_root: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustedKeyView {
    pub key_id: String,
    pub name: String,
    pub built_in: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustedKey {
    pub key_id: String,
    pub name: String,
    /// Hex-encoded Ed25519 public key (32 bytes).
    pub public_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationReport {
    pub valid: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    pub manifest: Option<PluginManifest>,
    pub package_sha256: Option<String>,
    pub package_bytes: u64,
    pub signature: Option<SignatureInfo>,
    pub signature_valid: Option<bool>,
    pub compatibility: Option<String>,
    pub dependency_issues: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct VerifiedPackage {
    pub bytes: Vec<u8>,
    pub sha256: String,
    pub package: PluginPackage,
    pub source: String,
    pub source_url: Option<String>,
    pub signature: Option<SignatureInfo>,
    pub verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    pub state: PluginSnapshotState,
    pub installed: Vec<String>,
    pub warnings: Vec<String>,
}

/// Permission-gated data returned to a declarative plugin view. The frontend
/// only ever receives the values for sources that the installed, enabled plugin
/// declared and that the host approved.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRuntimeData {
    pub plugin_id: String,
    pub generated_at: String,
    pub values: Map<String, Value>,
}

pub fn now_iso() -> String {
    chrono::Local::now().to_rfc3339()
}

pub fn now_id() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    format!("{now}")
}

pub fn permission_known(permission: &str) -> bool {
    matches!(
        permission,
        "read:system-metrics"
            | "read:media"
            | "read:audio"
            | "read:display"
            | "read:apps"
            | "ui:widget"
            | "system:registry-hkcu"
            | "native:process-target"
            | "native:registry-hkcu"
    )
}

pub fn source_permission(source: &str) -> Option<&'static str> {
    match source {
        "time.now" => None,
        "system.metrics.cpu"
        | "system.metrics.ram"
        | "system.metrics.gpu"
        | "system.metrics.network"
        | "system.metrics.disk" => Some("read:system-metrics"),
        "media.now-playing" => Some("read:media"),
        "system.volume" => Some("read:audio"),
        "system.brightness" => Some("read:display"),
        "system.apps" => Some("read:apps"),
        _ => Some("unknown"),
    }
}

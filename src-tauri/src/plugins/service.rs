//! Plugin lifecycle service: install, configure, enable, update, roll back and
//! uninstall. The service owns a persisted registry and a cache of the
//! catalogue. Network operations happen before the registry lock is taken.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Map, Value};
use sha2::Digest;
use tauri::AppHandle;

use super::catalogue;
use super::effects;
use super::native;
use super::store;
use super::types::*;
use super::validate::*;

pub const DEFAULT_CATALOGUE_URL: &str =
    "https://raw.githubusercontent.com/ChaminduNevandith/Lucent/main/catalogue/index.json";

struct CatalogueRuntime {
    catalogue: Catalogue,
    source: String,
    fetched_at: Option<String>,
    error: Option<String>,
}

pub struct PluginService {
    root: PathBuf,
    windows: WindowsInfo,
    trusted_keys: Vec<TrustedKey>,
    state: Mutex<PluginStoreState>,
    catalogue: Mutex<CatalogueRuntime>,
}

impl PluginService {
    pub fn new(app: &AppHandle) -> Self {
        let root = store::plugin_root(app);
        let windows = windows_info();
        let trusted_keys = store::load_trusted_keys(&root);
        let state = store::load_state(&root);
        let bundled = catalogue::bundled_catalogue();
        let runtime = if let Some(cache) = store::load_catalogue_cache(&root) {
            let cache_is_older = bundled
                .as_ref()
                .map(|bundled| {
                    catalogue::is_older_than(&cache.catalogue.generated_at, &bundled.generated_at)
                })
                .unwrap_or(false);
            if cache_is_older {
                // A cache written against an older release can hide modules
                // that this build bundles, so prefer the bundled snapshot
                // until a refresh brings in something newer.
                bundled_runtime(bundled)
            } else {
                CatalogueRuntime {
                    catalogue: cache.catalogue,
                    source: "cache".into(),
                    fetched_at: Some(cache.fetched_at),
                    error: None,
                }
            }
        } else {
            bundled_runtime(bundled)
        };
        let service = Self {
            root,
            windows,
            trusted_keys,
            state: Mutex::new(state),
            catalogue: Mutex::new(runtime),
        };
        {
            let mut state = service.state.lock().unwrap();
            service.reconcile(&mut state);
            if let Err(error) = store::save_state(&service.root, &state) {
                eprintln!("lucent: could not persist plugin registry: {error}");
            }
        }
        service
    }

    #[cfg(test)]
    pub fn for_test(root: PathBuf) -> Self {
        let windows = WindowsInfo {
            version: "11".into(),
            build: 22631,
            ubr: 1,
            display_version: "23H2".into(),
            product_name: "Windows 11".into(),
            architecture: "x64".into(),
        };
        let catalogue = catalogue::bundled_catalogue().expect("bundled catalogue");
        // Test services reload the on-disk registry so persistence is exercised.
        let state = store::load_state(&root);
        Self {
            root,
            windows,
            trusted_keys: super::trusted_keys::built_in_keys(),
            state: Mutex::new(state),
            catalogue: Mutex::new(CatalogueRuntime {
                catalogue,
                source: "bundled".into(),
                fetched_at: None,
                error: None,
            }),
        }
    }

    pub fn snapshot_state(&self) -> PluginSnapshotState {
        let state = self.state.lock().unwrap().clone();
        let (catalogue, source, fetched_at, error) = {
            let runtime = self.catalogue.lock().unwrap();
            (
                runtime.catalogue.clone(),
                runtime.source.clone(),
                runtime.fetched_at.clone(),
                runtime.error.clone(),
            )
        };
        let mut installed = Vec::new();
        let mut updates_available = 0usize;
        for plugin in &state.installed {
            let update = update_for(&catalogue, plugin);
            if update.is_some() {
                updates_available += 1;
            }
            installed.push(InstalledPluginView {
                manifest: plugin.manifest.clone(),
                enabled: plugin.enabled,
                settings: plugin.settings.clone(),
                installed_at: plugin.installed_at.clone(),
                updated_at: plugin.updated_at.clone(),
                source: plugin.source.clone(),
                source_url: plugin.source_url.clone(),
                package_sha256: plugin.package_sha256.clone(),
                signature: plugin.signature.clone(),
                verified: plugin.verified,
                status: plugin.status,
                status_detail: plugin.status_detail.clone(),
                previous_version: plugin.previous_version.clone(),
                update,
                snapshots: store::list_snapshots(&self.root, &plugin.manifest.id),
                native_preflight: native::preflight(plugin, &self.root, &self.windows),
                ui: load_installed_ui(plugin, &self.root).ok(),
                effects_state: effects::state(&self.root, plugin),
            });
        }
        installed.sort_by(|a, b| {
            a.manifest
                .name
                .to_ascii_lowercase()
                .cmp(&b.manifest.name.to_ascii_lowercase())
        });
        PluginSnapshotState {
            installed,
            catalogue,
            catalogue_source: source,
            catalogue_fetched_at: fetched_at,
            catalogue_error: error,
            windows: self.windows.clone(),
            native_runtime: native::runtime_info(state.native_runtime_consent),
            updates_available,
            history: state.history.clone(),
            allow_unsigned: state.allow_unsigned,
            trusted_keys: self
                .trusted_keys
                .iter()
                .map(|key| TrustedKeyView {
                    key_id: key.key_id.clone(),
                    name: key.name.clone(),
                    built_in: super::trusted_keys::built_in_keys()
                        .iter()
                        .any(|builtin| builtin.key_id == key.key_id),
                })
                .collect(),
            plugin_root: self.root.to_string_lossy().into_owned(),
        }
    }

    pub async fn refresh_catalogue(&self) -> Result<PluginSnapshotState, String> {
        let url = self
            .state
            .lock()
            .unwrap()
            .catalogue_url
            .clone()
            .unwrap_or_else(|| DEFAULT_CATALOGUE_URL.to_string());
        let result = catalogue::fetch_catalogue(&url).await;
        match result {
            Ok(next) => {
                // Refuse to replace the catalogue shipped with this build with
                // an older published copy. Without this a lagging GitHub
                // catalogue hides modules (for example the skin packs) that
                // the installed app already bundles.
                if let Ok(bundled) = catalogue::bundled_catalogue() {
                    if catalogue::is_older_than(&next.generated_at, &bundled.generated_at) {
                        let message = format!(
                            "The published catalogue is older than the copy bundled with this build ({} < {}). Keeping the bundled catalogue so shipped modules stay visible.",
                            next.generated_at, bundled.generated_at
                        );
                        self.catalogue.lock().unwrap().error = Some(message.clone());
                        return Err(message);
                    }
                }
                let fetched_at = now_iso();
                {
                    let mut runtime = self.catalogue.lock().unwrap();
                    runtime.catalogue = next.clone();
                    runtime.source = "github".into();
                    runtime.fetched_at = Some(fetched_at.clone());
                    runtime.error = None;
                }
                if let Err(error) = store::save_catalogue_cache(
                    &self.root,
                    &CatalogueCache {
                        fetched_at,
                        source: "github".into(),
                        etag: None,
                        catalogue: next,
                    },
                ) {
                    eprintln!("lucent: could not cache plugin catalogue: {error}");
                }
                Ok(self.snapshot_state())
            }
            Err(error) => {
                let message = format!("Catalogue refresh failed: {error}");
                self.catalogue.lock().unwrap().error = Some(message.clone());
                Err(message)
            }
        }
    }

    pub fn set_allow_unsigned(&self, allow: bool) -> Result<PluginSnapshotState, String> {
        let mut state = self.state.lock().unwrap();
        state.allow_unsigned = allow;
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        drop(state);
        Ok(self.snapshot_state())
    }

    pub fn set_native_consent(&self, consented: bool) -> Result<PluginSnapshotState, String> {
        let mut state = self.state.lock().unwrap();
        state.native_runtime_consent = consented;
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        drop(state);
        Ok(self.snapshot_state())
    }

    pub async fn install_from_catalogue(
        &self,
        id: &str,
        version: Option<&str>,
    ) -> Result<InstallResult, String> {
        let allow_unsigned = self.state.lock().unwrap().allow_unsigned;
        let (plan, warnings) = self.prepare_install(id, version, allow_unsigned).await?;
        self.apply_plan(plan, warnings)
    }

    pub fn set_enabled(&self, id: &str, enabled: bool) -> Result<PluginSnapshotState, String> {
        let mut state = self.state.lock().unwrap();
        let installed_snapshot = state.installed.clone();
        let index = state
            .installed
            .iter()
            .position(|plugin| plugin.manifest.id == id)
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        let current = state.installed[index].clone();
        let mut detail: Option<String> = None;

        if enabled {
            if current.manifest.plugin_type == PluginType::Native {
                return Err(
                    "Native plugins cannot be enabled: this build does not include an injection runtime."
                        .into(),
                );
            }
            let (status, status_detail) =
                evaluate(&current, &installed_snapshot, &self.windows, &self.root);
            if !matches!(status, PluginStatus::Ready | PluginStatus::Disabled) {
                return Err(status_detail
                    .unwrap_or_else(|| format!("Plugin '{id}' is not in an enable-able state.")));
            }
            if current.manifest.effects.is_some() {
                let conflicts =
                    effects::active_conflicts(&self.root, &installed_snapshot, &current.manifest);
                if !conflicts.is_empty() {
                    return Err(format!(
                        "Cannot enable '{}': {}. Disable the conflicting plugin first.",
                        current.manifest.name,
                        conflicts.join("; ")
                    ));
                }
                let report = effects::apply(
                    &self.root,
                    &current.manifest.id,
                    &current.manifest,
                    &current.settings,
                )?;
                if report.applied > 0 {
                    detail = Some(format!(
                        "Applied {} Windows registry effect(s){}.",
                        report.applied,
                        if report.restart_explorer {
                            "; restart Explorer to finish"
                        } else {
                            ""
                        }
                    ));
                }
            }
            let plugin = &mut state.installed[index];
            plugin.enabled = true;
            plugin.status = PluginStatus::Ready;
            plugin.status_detail = detail.clone();
        } else {
            // Restore before marking disabled so a failed restore leaves the
            // plugin enabled and the UI honest.
            if effects::revert(&self.root, &current.manifest.id)? {
                detail = Some("Restored previous Windows registry values.".into());
            }
            let plugin = &mut state.installed[index];
            plugin.enabled = false;
            plugin.status_detail = detail.clone();
            if matches!(plugin.status, PluginStatus::Ready) {
                plugin.status = PluginStatus::Disabled;
            }
        }
        let plugin = &mut state.installed[index];
        plugin.updated_at = now_iso();
        let record = plugin.clone();
        push_history(
            &mut state,
            &record,
            if enabled {
                HistoryAction::Enable
            } else {
                HistoryAction::Disable
            },
            true,
            detail,
        );
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        drop(state);
        Ok(self.snapshot_state())
    }

    pub fn save_settings(
        &self,
        id: &str,
        settings: Map<String, Value>,
    ) -> Result<PluginSnapshotState, String> {
        let mut state = self.state.lock().unwrap();
        let index = state
            .installed
            .iter()
            .position(|plugin| plugin.manifest.id == id)
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        let current = state.installed[index].clone();
        let saved =
            validate_settings(&current.manifest, &settings).map_err(|errors| errors.join(" "))?;
        if saved == current.settings {
            drop(state);
            return Ok(self.snapshot_state());
        }
        // Re-apply allowlisted registry effects with the new settings before we
        // commit, so a rejected value leaves the stored configuration untouched.
        if current.enabled && current.manifest.effects.is_some() {
            effects::apply(&self.root, &current.manifest.id, &current.manifest, &saved)?;
        }
        let snapshot = PluginSnapshot {
            id: format!("settings-{}", now_id()),
            plugin_id: current.manifest.id.clone(),
            kind: SnapshotKind::Settings,
            created_at: now_iso(),
            reason: "Configuration backup before saving changes".into(),
            plugin: current,
        };
        store::write_snapshot(&self.root, &snapshot)?;
        let plugin = &mut state.installed[index];
        plugin.settings = saved;
        plugin.updated_at = now_iso();
        let record = plugin.clone();
        push_history(&mut state, &record, HistoryAction::Configure, true, None);
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        store::prune_snapshots(&self.root, id, 10);
        drop(state);
        Ok(self.snapshot_state())
    }

    pub fn rollback(&self, id: &str, snapshot_id: &str) -> Result<PluginSnapshotState, String> {
        let mut state = self.state.lock().unwrap();
        let current = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == id)
            .cloned()
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        let snapshot = store::read_snapshot(&self.root, id, snapshot_id)
            .ok_or_else(|| "Snapshot was not found.".to_string())?;
        if snapshot.plugin.manifest.id != id {
            return Err("Snapshot does not belong to this plugin.".into());
        }
        // Rewind any applied registry effects before swapping payload/settings;
        // they are re-applied below from the restored state.
        if effects::is_applied(&self.root, id) {
            effects::revert(&self.root, id)?;
        }
        match snapshot.kind {
            SnapshotKind::Settings => {
                let settings = validate_settings(&current.manifest, &snapshot.plugin.settings)
                    .map_err(|errors| errors.join(" "))?;
                let plugin = state
                    .installed
                    .iter_mut()
                    .find(|plugin| plugin.manifest.id == id)
                    .unwrap();
                plugin.settings = settings;
                plugin.updated_at = now_iso();
                let record = plugin.clone();
                push_history(
                    &mut state,
                    &record,
                    HistoryAction::Rollback,
                    true,
                    Some("Restored configuration snapshot".into()),
                );
            }
            SnapshotKind::Package => {
                let payload = self.root.join(&snapshot.plugin.payload_dir);
                if !payload.is_dir() {
                    return Err(format!(
                        "Snapshot payload is missing at {}.",
                        payload.display()
                    ));
                }
                let before = current.clone();
                if let Some(current_plugin) =
                    state.installed.iter_mut().find(|p| p.manifest.id == id)
                {
                    *current_plugin = snapshot.plugin.clone();
                }
                let plugin = state
                    .installed
                    .iter_mut()
                    .find(|plugin| plugin.manifest.id == id)
                    .unwrap();
                plugin.enabled = snapshot.plugin.enabled;
                plugin.updated_at = now_iso();
                let restored_version = plugin.manifest.version.clone();
                let record = plugin.clone();
                let backup = PluginSnapshot {
                    id: format!("package-{}", now_id()),
                    plugin_id: id.to_string(),
                    kind: SnapshotKind::Package,
                    created_at: now_iso(),
                    reason: format!(
                        "Before rollback from {} to {}",
                        before.manifest.version, restored_version
                    ),
                    plugin: before,
                };
                store::write_snapshot(&self.root, &backup)?;
                push_history(
                    &mut state,
                    &record,
                    HistoryAction::Rollback,
                    true,
                    Some(format!("Restored version {restored_version}")),
                );
            }
        }
        let installed_snapshot = state.installed.clone();
        for plugin in &mut state.installed {
            if plugin.manifest.id == id {
                let (status, detail) =
                    evaluate(plugin, &installed_snapshot, &self.windows, &self.root);
                plugin.status = status;
                plugin.status_detail = detail;
                if matches!(
                    plugin.status,
                    PluginStatus::Error
                        | PluginStatus::Incompatible
                        | PluginStatus::MissingDependency
                        | PluginStatus::NativeRuntimeUnavailable
                ) {
                    plugin.enabled = false;
                }
            }
        }
        // Re-apply effects from the restored state if the plugin is still on.
        if let Some(plugin) = state.installed.iter().find(|item| item.manifest.id == id) {
            if plugin.enabled && plugin.manifest.effects.is_some() {
                let snapshot = plugin.clone();
                if let Err(error) = effects::apply(
                    &self.root,
                    &snapshot.manifest.id,
                    &snapshot.manifest,
                    &snapshot.settings,
                ) {
                    if let Some(plugin) = state
                        .installed
                        .iter_mut()
                        .find(|item| item.manifest.id == id)
                    {
                        plugin.enabled = false;
                        plugin.status = PluginStatus::Disabled;
                        plugin.status_detail =
                            Some(format!("Windows effects could not be re-applied: {error}"));
                    }
                }
            }
        }
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        drop(state);
        Ok(self.snapshot_state())
    }

    pub fn uninstall(&self, id: &str, force: bool) -> Result<PluginSnapshotState, String> {
        let mut state = self.state.lock().unwrap();
        let plugin = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == id)
            .cloned()
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        let dependents: Vec<String> = state
            .installed
            .iter()
            .filter(|candidate| candidate.manifest.id != id)
            .filter(|candidate| {
                candidate
                    .manifest
                    .dependencies
                    .iter()
                    .any(|dependency| dependency.id == id && !dependency.optional)
            })
            .map(|candidate| candidate.manifest.id.clone())
            .collect();
        if !dependents.is_empty() && !force {
            return Err(format!(
                "Cannot uninstall '{}': required by {}.",
                plugin.manifest.name,
                dependents.join(", ")
            ));
        }
        let mut removed = vec![id.to_string()];
        if force {
            removed.extend(dependents.clone());
            for dependent in &dependents {
                if let Some(item) = state
                    .installed
                    .iter()
                    .find(|plugin| &plugin.manifest.id == dependent)
                    .cloned()
                {
                    push_history(
                        &mut state,
                        &item,
                        HistoryAction::Uninstall,
                        true,
                        Some(format!("Removed because it depends on {id}")),
                    );
                }
            }
        }
        for remove_id in &removed {
            // Restore any allowlisted registry values before the payload and
            // backup are deleted. Best-effort: uninstall must still succeed.
            let _ = effects::revert(&self.root, remove_id);
            state
                .installed
                .retain(|plugin| &plugin.manifest.id != remove_id);
            let _ = store::remove_dir_if_exists(&self.root.join("installed").join(remove_id));
            let _ = store::remove_dir_if_exists(&self.root.join("snapshots").join(remove_id));
        }
        let _ = store::remove_dir_if_exists(&self.root.join("installed").join(id));
        push_history(
            &mut state,
            &plugin,
            HistoryAction::Uninstall,
            true,
            Some(if force && !dependents.is_empty() {
                format!("Removed with dependents: {}", dependents.join(", "))
            } else {
                "Removed from this device".into()
            }),
        );
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        drop(state);
        Ok(self.snapshot_state())
    }

    pub fn verify_installed(&self, id: &str) -> Result<ValidationReport, String> {
        let mut state = self.state.lock().unwrap();
        let plugin = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == id)
            .cloned()
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        let mut errors = Vec::new();
        let mut warnings = Vec::new();
        let (manifest_errors, manifest_warnings) = validate_manifest(&plugin.manifest);
        errors.extend(manifest_errors);
        warnings.extend(manifest_warnings);
        for file in &plugin.files {
            let path = self.root.join(&plugin.payload_dir).join(&file.path);
            match std::fs::read(&path) {
                Ok(bytes) => {
                    if sha256_hex(&bytes) != file.sha256 {
                        errors.push(format!("File checksum mismatch: {}", file.path));
                    }
                }
                Err(error) => errors.push(format!("Missing file {}: {error}", file.path)),
            }
        }
        if let Err(message) = check_compatibility(&plugin.manifest, &self.windows) {
            errors.extend(message);
        }
        let (dependency_errors, dependency_warnings) =
            check_dependencies(&plugin.manifest, &state.installed);
        errors.extend(dependency_errors);
        warnings.extend(dependency_warnings);
        if plugin.manifest.plugin_type == PluginType::Frontend {
            if let Err(error) = load_installed_ui(&plugin, &self.root) {
                errors.push(error);
            }
        }
        push_history(
            &mut state,
            &plugin,
            HistoryAction::Verify,
            errors.is_empty(),
            if errors.is_empty() {
                Some("File hashes and manifest verified".into())
            } else {
                Some(errors.join(" "))
            },
        );
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        let compatibility = if check_compatibility(&plugin.manifest, &self.windows).is_ok() {
            "Compatible".to_string()
        } else {
            "Incompatible".to_string()
        };
        let signature_valid = plugin.signature.as_ref().map(|_| plugin.verified);
        Ok(ValidationReport {
            valid: errors.is_empty(),
            errors,
            warnings,
            manifest: Some(plugin.manifest.clone()),
            package_sha256: Some(plugin.package_sha256),
            package_bytes: 0,
            signature: plugin.signature,
            signature_valid,
            compatibility: Some(compatibility),
            dependency_issues: Vec::new(),
        })
    }

    pub fn native_preflight(&self, id: &str) -> Result<NativePreflightReport, String> {
        let state = self.state.lock().unwrap();
        let plugin = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == id)
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        native::preflight(plugin, &self.root, &self.windows)
            .ok_or_else(|| "Plugin is not a native plugin.".to_string())
    }

    pub fn runtime_sources(&self, id: &str) -> Result<Vec<String>, String> {
        let state = self.state.lock().unwrap();
        let plugin = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == id)
            .ok_or_else(|| format!("Plugin '{id}' is not installed."))?;
        if !plugin.enabled {
            return Err("Plugin is disabled.".into());
        }
        if plugin.manifest.plugin_type != PluginType::Frontend {
            return Err("Native plugins do not expose frontend data sources.".into());
        }
        let ui = load_installed_ui(plugin, &self.root)?;
        let mut sources = Vec::new();
        for element in &ui.elements {
            let Some(source) = element.source.clone() else {
                continue;
            };
            match source_permission(&source) {
                Some("unknown") => return Err(format!("Unknown data source '{source}'.")),
                Some(permission)
                    if !plugin
                        .manifest
                        .permissions
                        .iter()
                        .any(|item| item == permission) =>
                {
                    return Err(format!(
                        "Plugin did not declare permission '{permission}' for source '{source}'."
                    ));
                }
                _ => {}
            }
            if !sources.contains(&source) {
                sources.push(source);
            }
        }
        Ok(sources)
    }

    pub async fn install_local(
        &self,
        path: &str,
        confirm_unsigned: bool,
    ) -> Result<InstallResult, String> {
        let allow_unsigned = self.state.lock().unwrap().allow_unsigned;
        let path = PathBuf::from(path);
        if path.is_dir() {
            let manifest_path = path.join("manifest.json");
            let raw = std::fs::read_to_string(&manifest_path)
                .map_err(|error| format!("Could not read manifest.json: {error}"))?;
            let manifest: PluginManifest = serde_json::from_str(&raw)
                .map_err(|error| format!("manifest.json is not valid: {error}"))?;
            if manifest.plugin_type == PluginType::Native {
                self.apply_native_folder(&path, manifest)
            } else {
                let package = collect_frontend_folder(&path, manifest)?;
                let bytes = serde_json::to_vec_pretty(&package)
                    .map_err(|error| format!("Could not encode local package: {error}"))?;
                let verified = self.local_verified(
                    bytes,
                    package,
                    "folder",
                    allow_unsigned,
                    confirm_unsigned,
                )?;
                self.apply_plan(vec![verified], vec![])
                    .map_err(|error| error)
            }
        } else if path.is_file() {
            let bytes = std::fs::read(&path)
                .map_err(|error| format!("Could not read local package: {error}"))?;
            let package: PluginPackage = serde_json::from_slice(&bytes)
                .map_err(|error| format!("Local package is not valid JSON: {error}"))?;
            let verified =
                self.local_verified(bytes, package, "file", allow_unsigned, confirm_unsigned)?;
            self.apply_plan(vec![verified], vec![])
        } else {
            Err("Choose an existing package file or plugin folder.".into())
        }
    }

    fn local_verified(
        &self,
        bytes: Vec<u8>,
        package: PluginPackage,
        source: &str,
        allow_unsigned: bool,
        confirm_unsigned: bool,
    ) -> Result<VerifiedPackage, String> {
        let (errors, _warnings) = validate_package_bytes(&package, bytes.len());
        if !errors.is_empty() {
            return Err(errors.join(" "));
        }
        if !allow_unsigned && !confirm_unsigned {
            return Err(
                "Local packages are unsigned. Confirm that you trust this package or enable unsigned packages in security settings."
                    .into(),
            );
        }
        if let Err(errors) = check_compatibility(&package.manifest, &self.windows) {
            return Err(errors.join(" "));
        }
        if package.manifest.plugin_type == PluginType::Frontend {
            parse_package_ui(&package)?;
        }
        Ok(VerifiedPackage {
            sha256: sha256_hex(&bytes),
            bytes,
            package,
            source: source.into(),
            source_url: None,
            signature: None,
            verified: false,
        })
    }

    fn apply_native_folder(
        &self,
        folder: &Path,
        manifest: PluginManifest,
    ) -> Result<InstallResult, String> {
        let (errors, warnings) = validate_manifest(&manifest);
        if !errors.is_empty() {
            return Err(errors.join(" "));
        }
        if manifest.plugin_type != PluginType::Native {
            return Err("Expected a native plugin manifest.".into());
        }
        if let Err(errors) = check_compatibility(&manifest, &self.windows) {
            return Err(errors.join(" "));
        }
        let entry_path = folder.join(&manifest.entry_point);
        if !entry_path.is_file() {
            return Err(format!(
                "Native entryPoint '{}' is missing.",
                manifest.entry_point
            ));
        }
        let architecture = module_architecture(&entry_path)?;
        if !manifest
            .compatibility
            .architectures
            .iter()
            .any(|arch| arch == architecture)
        {
            return Err(format!(
                "Native module is {architecture} but compatibility advertises {}.",
                manifest.compatibility.architectures.join("/")
            ));
        }
        let files = collect_folder(folder, 64 * 1024 * 1024, 128)?;
        let mut state = self.state.lock().unwrap();
        let installed_snapshot = state.installed.clone();
        let (dependency_errors, _) = check_dependencies(&manifest, &installed_snapshot);
        if !dependency_errors.is_empty() {
            return Err(dependency_errors.join(" "));
        }
        let combined_hash = folder_hash(&files);
        let payload_dir = format!("installed/{}/{}", manifest.id, manifest.version);
        let staging = staged_dir(&self.root, &manifest.id, &manifest.version);
        let _ = store::remove_dir_if_exists(&staging);
        std::fs::create_dir_all(&staging)
            .map_err(|error| format!("Could not create staging folder: {error}"))?;
        for (relative, source) in &files {
            let target = staging.join(relative);
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|error| format!("Could not create package folder: {error}"))?;
            }
            std::fs::copy(source, &target)
                .map_err(|error| format!("Could not copy {}: {error}", relative.display()))?;
        }
        let manifest_json = serde_json::to_vec_pretty(&manifest)
            .map_err(|error| format!("Could not encode manifest: {error}"))?;
        store::atomic_write(&staging.join("manifest.json"), &manifest_json)?;
        // Hash the staged payload, not the source folder. The manifest is
        // rewritten as canonical JSON during staging, so hashing the source
        // bytes here would make verify_installed report a false mismatch.
        let file_records: Vec<InstalledFile> = files
            .iter()
            .map(|(relative, _source)| {
                let relative_text = relative.to_string_lossy().replace('\\', "/");
                let bytes = std::fs::read(staging.join(relative)).map_err(|error| {
                    format!("Could not hash staged file '{relative_text}': {error}")
                })?;
                Ok(InstalledFile {
                    path: relative_text,
                    sha256: sha256_hex(&bytes),
                    bytes: bytes.len() as u64,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let target = self.root.join(&payload_dir);
        replace_payload(&staging, &target)?;
        let previous = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == manifest.id)
            .cloned();
        if let Some(previous) = &previous {
            let snapshot = PluginSnapshot {
                id: format!("package-{}", now_id()),
                plugin_id: id_of(&manifest),
                kind: SnapshotKind::Package,
                created_at: now_iso(),
                reason: format!("Before installing native {}", manifest.version),
                plugin: previous.clone(),
            };
            store::write_snapshot(&self.root, &snapshot)?;
        }
        let settings = previous
            .as_ref()
            .and_then(|plugin| validate_settings(&manifest, &plugin.settings).ok())
            .unwrap_or_else(|| manifest.default_settings());
        let record = InstalledPlugin {
            manifest: manifest.clone(),
            enabled: false,
            settings,
            installed_at: previous
                .as_ref()
                .map(|plugin| plugin.installed_at.clone())
                .unwrap_or_else(now_iso),
            updated_at: now_iso(),
            source: "local".into(),
            source_url: Some(folder.to_string_lossy().into_owned()),
            package_sha256: combined_hash,
            signature: None,
            verified: false,
            payload_dir,
            files: file_records,
            status: PluginStatus::NativeRuntimeUnavailable,
            status_detail: Some(
                "Installed as trusted native metadata. No injection runtime is shipped in this build."
                    .into(),
            ),
            previous_version: previous.as_ref().map(|p| p.manifest.version.clone()),
        };
        let action = if previous.is_some() {
            HistoryAction::Update
        } else {
            HistoryAction::Install
        };
        state
            .installed
            .retain(|plugin| plugin.manifest.id != manifest.id);
        state.installed.push(record.clone());
        push_history(
            &mut state,
            &record,
            action,
            true,
            Some("Native folder install".into()),
        );
        let installed_snapshot = state.installed.clone();
        for plugin in &mut state.installed {
            let (status, detail) = evaluate(plugin, &installed_snapshot, &self.windows, &self.root);
            plugin.status = status;
            plugin.status_detail = detail;
            if matches!(
                plugin.status,
                PluginStatus::Error
                    | PluginStatus::Incompatible
                    | PluginStatus::MissingDependency
                    | PluginStatus::NativeRuntimeUnavailable
            ) {
                plugin.enabled = false;
            }
        }
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        drop(state);
        Ok(InstallResult {
            state: self.snapshot_state(),
            installed: vec![manifest.id],
            warnings: warnings
                .into_iter()
                .chain(vec![
                    "Native plugin installed disabled. This build has no native runtime.".into(),
                ])
                .collect(),
        })
    }

    async fn prepare_install(
        &self,
        id: &str,
        version: Option<&str>,
        allow_unsigned: bool,
    ) -> Result<(Vec<VerifiedPackage>, Vec<String>), String> {
        let catalogue = self.catalogue.lock().unwrap().catalogue.clone();
        let installed = self.state.lock().unwrap().installed.clone();
        let root_entry = catalogue
            .entry(id)
            .cloned()
            .ok_or_else(|| format!("Plugin '{id}' is not in the catalogue."))?;
        if root_entry.manifest.plugin_type == PluginType::Native {
            return Err(
                "Native plugins are installed from a local folder and require a separate native runtime."
                    .into(),
            );
        }
        if let Some(existing) = installed.iter().find(|plugin| plugin.manifest.id == id) {
            if version
                .map(|value| value == existing.manifest.version)
                .unwrap_or(true)
            {
                return Err(format!(
                    "'{}' {} is already installed. Use update or repair instead.",
                    existing.manifest.name, existing.manifest.version
                ));
            }
        }

        let mut queue: Vec<(String, Option<String>, bool, Option<String>)> =
            vec![(id.to_string(), version.map(str::to_string), false, None)];
        let mut selected: HashMap<String, VerifiedPackage> = HashMap::new();
        let mut selected_versions: HashMap<String, String> = HashMap::new();
        let mut dependencies: HashMap<String, Vec<String>> = HashMap::new();
        let mut warnings = Vec::new();
        let mut iterations = 0usize;

        while let Some((current_id, requested, is_dependency, parent)) = queue.pop() {
            iterations += 1;
            if iterations > 100 {
                return Err("Dependency resolution exceeded the 100-plugin safety limit.".into());
            }
            let entry = catalogue
                .entry(&current_id)
                .cloned()
                .ok_or_else(|| format!("Dependency '{current_id}' is not in the catalogue."))?;
            if entry.manifest.plugin_type == PluginType::Native {
                return Err(format!(
                    "Dependency '{current_id}' is native and cannot be installed from the catalogue."
                ));
            }
            let already_installed = installed
                .iter()
                .find(|plugin| plugin.manifest.id == current_id);
            if is_dependency {
                if let Some(existing) = already_installed {
                    if requested
                        .as_deref()
                        .map(|requirement| {
                            semver_satisfies(&existing.manifest.version, requirement)
                        })
                        .unwrap_or(true)
                        && !selected_versions.contains_key(&current_id)
                    {
                        continue;
                    }
                }
            }
            if let Some(existing_selected) = selected_versions.get(&current_id) {
                if let Some(requirement) = requested.as_deref() {
                    if !semver_satisfies(existing_selected, requirement) {
                        return Err(format!(
                            "Dependency conflict for '{current_id}': selected {existing_selected}, but {requirement} is also required."
                        ));
                    }
                }
                if let Some(parent) = &parent {
                    dependencies
                        .entry(parent.clone())
                        .or_default()
                        .push(current_id.clone());
                }
                continue;
            }
            let chosen = if is_dependency {
                let requirement = requested.as_deref().ok_or_else(|| {
                    format!("Dependency '{current_id}' has no version requirement.")
                })?;
                let requirement = semver::VersionReq::parse(requirement).map_err(|_| {
                    format!("Dependency '{current_id}' has an invalid version requirement.")
                })?;
                entry
                    .versions
                    .iter()
                    .filter(|version| {
                        semver::Version::parse(&version.version)
                            .map(|parsed| requirement.matches(&parsed))
                            .unwrap_or(false)
                    })
                    .max_by(|a, b| {
                        semver::Version::parse(&a.version)
                            .ok()
                            .cmp(&semver::Version::parse(&b.version).ok())
                    })
                    .cloned()
                    .ok_or_else(|| {
                        format!(
                            "No published version of dependency '{current_id}' satisfies {requirement}."
                        )
                    })?
            } else if let Some(requested) = requested.as_deref() {
                entry.version(requested).cloned().ok_or_else(|| {
                    format!("Version {requested} of '{current_id}' is not published.")
                })?
            } else {
                entry
                    .latest_version()
                    .cloned()
                    .ok_or_else(|| format!("Plugin '{current_id}' has no installable versions."))?
            };
            if !entry
                .versions
                .iter()
                .any(|candidate| candidate.version == chosen.version)
            {
                return Err(format!("Version {} is not published.", chosen.version));
            }
            let prepared = self
                .download_and_verify(&entry, &chosen, allow_unsigned)
                .await?;
            let (mut package_errors, package_warnings) =
                validate_package_bytes(&prepared.package, prepared.bytes.len());
            if let Err(error) = parse_package_ui(&prepared.package) {
                package_errors.push(error);
            }
            if !package_errors.is_empty() {
                return Err(package_errors.join(" "));
            }
            warnings.extend(package_warnings);
            if let Err(errors) = check_compatibility(&prepared.package.manifest, &self.windows) {
                return Err(errors.join(" "));
            }
            selected_versions.insert(current_id.clone(), chosen.version.clone());
            let mut edges = Vec::new();
            for dependency in &prepared.package.manifest.dependencies {
                let installed_ok = installed
                    .iter()
                    .find(|plugin| plugin.manifest.id == dependency.id)
                    .map(|plugin| semver_satisfies(&plugin.manifest.version, &dependency.version))
                    .unwrap_or(false);
                if installed_ok && !selected_versions.contains_key(&dependency.id) {
                    continue;
                }
                if !catalogue.entry(&dependency.id).is_some() {
                    if dependency.optional {
                        warnings.push(format!(
                            "Optional dependency '{}' is not in the catalogue.",
                            dependency.id
                        ));
                        continue;
                    }
                    return Err(format!(
                        "Missing dependency '{}' ({}) for '{}'.",
                        dependency.id, dependency.version, current_id
                    ));
                }
                if dependency.optional && !installed_ok {
                    warnings.push(format!(
                        "Optional dependency '{}' will not be installed automatically.",
                        dependency.id
                    ));
                    continue;
                }
                edges.push(dependency.id.clone());
                queue.push((
                    dependency.id.clone(),
                    Some(dependency.version.clone()),
                    true,
                    Some(current_id.clone()),
                ));
            }
            if let Some(parent) = &parent {
                dependencies
                    .entry(parent.clone())
                    .or_default()
                    .push(current_id.clone());
            }
            dependencies
                .entry(current_id.clone())
                .or_default()
                .extend(edges);
            selected.insert(current_id, prepared);
        }

        let ordered = topological_order(&selected, &dependencies)?;
        let mut plan = Vec::new();
        for id in ordered {
            if let Some(package) = selected.remove(&id) {
                plan.push(package);
            }
        }
        if plan.is_empty() {
            return Err("No installable packages were resolved.".into());
        }
        Ok((plan, warnings))
    }

    async fn download_and_verify(
        &self,
        entry: &CatalogueEntry,
        version: &CatalogueVersion,
        allow_unsigned: bool,
    ) -> Result<VerifiedPackage, String> {
        let bytes = self.fetch_package(entry, version).await?;
        if bytes.len() > 8 * 1024 * 1024 {
            return Err("Package exceeds the 8 MB limit.".into());
        }
        let digest = sha2::Sha256::digest(&bytes);
        let sha256 = hex::encode(digest);
        if sha256.to_ascii_lowercase() != version.sha256.to_ascii_lowercase() {
            return Err(format!(
                "Package hash mismatch for {} {}. The catalogue may be tampered with.",
                entry.manifest.name, version.version
            ));
        }
        let signature = match (&version.signature, &version.key_id) {
            (Some(signature), Some(key_id)) => {
                let key = self
                    .trusted_keys
                    .iter()
                    .find(|key| &key.key_id == key_id)
                    .ok_or_else(|| format!("Package is signed by unknown key '{key_id}'."))?;
                verify_ed25519(&key.public_key, signature, digest.as_slice())?;
                Some(SignatureInfo {
                    algorithm: "ed25519".into(),
                    key_id: key_id.clone(),
                    value: signature.clone(),
                })
            }
            (None, None) => {
                if !allow_unsigned {
                    return Err(format!(
                        "Package for '{}' is unsigned. Enable signed/unsigned policy in Marketplace settings only if you trust the publisher.",
                        entry.manifest.name
                    ));
                }
                None
            }
            _ => return Err("Package signature metadata is incomplete.".into()),
        };
        let package: PluginPackage = serde_json::from_slice(&bytes)
            .map_err(|error| format!("Downloaded package is not valid JSON: {error}"))?;
        if package.manifest.id != entry.manifest.id || package.manifest.version != version.version {
            return Err("Package identity does not match the catalogue entry.".into());
        }
        if package.manifest.name != entry.manifest.name
            || package.manifest.author != entry.manifest.author
            || package.manifest.plugin_type != entry.manifest.plugin_type
            || package.manifest.category != entry.manifest.category
        {
            return Err(
                "Package metadata does not match the catalogue listing. Installation was blocked."
                    .into(),
            );
        }
        Ok(VerifiedPackage {
            bytes,
            sha256,
            package,
            source: "catalogue".into(),
            source_url: Some(version.url.clone()),
            signature,
            verified: true,
        })
    }

    async fn fetch_package(
        &self,
        entry: &CatalogueEntry,
        version: &CatalogueVersion,
    ) -> Result<Vec<u8>, String> {
        let bundled = catalogue::bundled_package(&entry.manifest.id, &version.version)
            .map(|raw| raw.as_bytes().to_vec());
        if version.url.starts_with("bundled:") {
            return bundled.ok_or_else(|| {
                format!(
                    "Bundled package for {} {} is missing.",
                    entry.manifest.id, version.version
                )
            });
        }
        if !(version.url.starts_with("https://") || version.url.starts_with("http://localhost")) {
            return Err("Package URL must use HTTPS.".into());
        }
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(30))
            .user_agent("Lucent-Plugin-Engine/0.2")
            .build()
            .map_err(|error| format!("Could not create HTTP client: {error}"))?;
        match client.get(&version.url).send().await {
            Ok(response) if response.status().is_success() => {
                let bytes = response
                    .bytes()
                    .await
                    .map_err(|error| format!("Could not download package: {error}"))?;
                Ok(bytes.to_vec())
            }
            Ok(response) => {
                if let Some(fallback) = bundled {
                    eprintln!(
                        "lucent: package download returned HTTP {}; using matching bundled snapshot",
                        response.status()
                    );
                    return Ok(fallback);
                }
                Err(format!(
                    "Package download returned HTTP {}.",
                    response.status()
                ))
            }
            Err(error) => {
                if let Some(fallback) = bundled {
                    eprintln!("lucent: package download failed ({error}); using bundled snapshot");
                    return Ok(fallback);
                }
                Err(format!("Could not download package: {error}"))
            }
        }
    }

    fn apply_plan(
        &self,
        plan: Vec<VerifiedPackage>,
        mut warnings: Vec<String>,
    ) -> Result<InstallResult, String> {
        let mut state = self.state.lock().unwrap();
        let mut ids = Vec::new();
        for package in plan {
            let id = package.package.manifest.id.clone();
            match install_one(&self.root, &mut state, &package) {
                Ok(installed_warnings) => {
                    warnings.extend(installed_warnings);
                    ids.push(id);
                }
                Err(error) => {
                    let installed_snapshot = state.installed.clone();
                    for plugin in &mut state.installed {
                        let (status, detail) =
                            evaluate(plugin, &installed_snapshot, &self.windows, &self.root);
                        plugin.status = status;
                        plugin.status_detail = detail;
                    }
                    state.updated_at = now_iso();
                    let _ = store::save_state(&self.root, &state);
                    return Err(error);
                }
            }
        }
        self.reconcile(&mut state);
        state.updated_at = now_iso();
        store::save_state(&self.root, &state)?;
        for id in &ids {
            store::prune_snapshots(&self.root, id, 5);
        }
        drop(state);
        Ok(InstallResult {
            state: self.snapshot_state(),
            installed: ids,
            warnings,
        })
    }

    fn reconcile(&self, state: &mut PluginStoreState) {
        let installed = state.installed.clone();
        for plugin in &mut state.installed {
            let (status, detail) = evaluate(plugin, &installed, &self.windows, &self.root);
            plugin.status = status;
            plugin.status_detail = detail;
            if matches!(
                plugin.status,
                PluginStatus::Error
                    | PluginStatus::Incompatible
                    | PluginStatus::MissingDependency
                    | PluginStatus::NativeRuntimeUnavailable
            ) {
                plugin.enabled = false;
            }
        }
    }
}

fn empty_catalogue() -> Catalogue {
    Catalogue {
        schema_version: PLUGIN_SCHEMA_VERSION,
        name: "No catalogue".into(),
        generated_at: now_iso(),
        notices: Vec::new(),
        plugins: Vec::new(),
    }
}

/// Builds the runtime catalogue from the bundled snapshot, falling back to an
/// empty catalogue with a visible error when the embedded copy is unusable.
fn bundled_runtime(bundled: Result<Catalogue, String>) -> CatalogueRuntime {
    match bundled {
        Ok(catalogue) => CatalogueRuntime {
            catalogue,
            source: "bundled".into(),
            fetched_at: None,
            error: None,
        },
        Err(error) => CatalogueRuntime {
            catalogue: empty_catalogue(),
            source: "none".into(),
            fetched_at: None,
            error: Some(error),
        },
    }
}

fn id_of(manifest: &PluginManifest) -> String {
    manifest.id.clone()
}

fn update_for(catalogue: &Catalogue, plugin: &InstalledPlugin) -> Option<AvailableUpdate> {
    let entry = catalogue.entry(&plugin.manifest.id)?;
    let latest = entry.latest_version()?;
    let installed = semver::Version::parse(&plugin.manifest.version).ok()?;
    let latest_version = semver::Version::parse(&latest.version).ok()?;
    if latest_version <= installed {
        return None;
    }
    Some(AvailableUpdate {
        version: latest.version.clone(),
        size: latest.size,
        published_at: latest.published_at.clone(),
        changelog: entry
            .changelog
            .clone()
            .or_else(|| plugin.manifest.changelog.clone()),
    })
}

fn evaluate(
    plugin: &InstalledPlugin,
    installed: &[InstalledPlugin],
    windows: &WindowsInfo,
    root: &Path,
) -> (PluginStatus, Option<String>) {
    let (errors, _) = validate_manifest(&plugin.manifest);
    if !errors.is_empty() {
        return (PluginStatus::Error, Some(errors.join(" ")));
    }
    if let Err(errors) = check_compatibility(&plugin.manifest, windows) {
        return (PluginStatus::Incompatible, Some(errors.join(" ")));
    }
    let (dependency_errors, _) = check_dependencies(&plugin.manifest, installed);
    if !dependency_errors.is_empty() {
        return (
            PluginStatus::MissingDependency,
            Some(dependency_errors.join(" ")),
        );
    }
    if plugin.manifest.plugin_type == PluginType::Native {
        return (
            PluginStatus::NativeRuntimeUnavailable,
            Some(
                "Native plugin is installed as trusted metadata. No injection runtime is shipped."
                    .into(),
            ),
        );
    }
    if let Err(error) = load_installed_ui(plugin, root) {
        return (PluginStatus::Error, Some(error));
    }
    if plugin.enabled {
        (PluginStatus::Ready, None)
    } else {
        (PluginStatus::Disabled, None)
    }
}

fn load_installed_ui(plugin: &InstalledPlugin, root: &Path) -> Result<PluginUi, String> {
    if plugin.manifest.plugin_type != PluginType::Frontend {
        return Err("Not a frontend plugin.".into());
    }
    let path = root
        .join(&plugin.payload_dir)
        .join(&plugin.manifest.entry_point);
    let raw = std::fs::read_to_string(&path)
        .map_err(|error| format!("Could not read plugin view '{}': {error}", path.display()))?;
    let ui: PluginUi = serde_json::from_str(&raw)
        .map_err(|error| format!("Plugin view is not valid JSON: {error}"))?;
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    validate_ui(
        &ui,
        &plugin.manifest.permissions,
        &mut errors,
        &mut warnings,
    );
    if errors.is_empty() {
        Ok(ui)
    } else {
        Err(errors.join(" "))
    }
}

fn push_history(
    state: &mut PluginStoreState,
    plugin: &InstalledPlugin,
    action: HistoryAction,
    success: bool,
    detail: Option<String>,
) {
    state.history.insert(
        0,
        HistoryEntry {
            id: format!("{}-{}", now_id(), state.history.len()),
            plugin_id: plugin.manifest.id.clone(),
            plugin_name: plugin.manifest.name.clone(),
            action,
            version: plugin.manifest.version.clone(),
            at: now_iso(),
            success,
            detail,
        },
    );
    state.history.truncate(500);
}

fn staged_dir(root: &Path, id: &str, version: &str) -> PathBuf {
    root.join(".staging")
        .join(format!("{}-{}-{}", id, version, now_id()))
}

fn replace_payload(staging: &Path, target: &Path) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Could not create plugin directory: {error}"))?;
    }
    let backup = target.with_file_name(format!(
        ".backup-{}-{}",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("plugin"),
        now_id()
    ));
    let had_target = target.exists();
    if had_target {
        std::fs::rename(target, &backup)
            .map_err(|error| format!("Could not stage existing plugin payload: {error}"))?;
    }
    if let Err(error) = std::fs::rename(staging, target) {
        if had_target {
            let _ = std::fs::rename(&backup, target);
        }
        return Err(format!("Could not activate plugin payload: {error}"));
    }
    if had_target {
        let _ = store::remove_dir_if_exists(&backup);
    }
    Ok(())
}

fn install_one(
    root: &Path,
    state: &mut PluginStoreState,
    verified: &VerifiedPackage,
) -> Result<Vec<String>, String> {
    let package = &verified.package;
    let manifest = &package.manifest;
    let (errors, mut warnings) = validate_package_bytes(package, verified.bytes.len());
    if !errors.is_empty() {
        return Err(errors.join(" "));
    }
    let ui = parse_package_ui(package)?;
    let _ = ui;
    let installed_snapshot = state.installed.clone();
    let (dependency_errors, _) = check_dependencies(manifest, &installed_snapshot);
    if !dependency_errors.is_empty() {
        return Err(dependency_errors.join(" "));
    }
    let windows = windows_info();
    if let Err(errors) = check_compatibility(manifest, &windows) {
        return Err(errors.join(" "));
    }
    let previous = state
        .installed
        .iter()
        .find(|plugin| plugin.manifest.id == manifest.id)
        .cloned();
    // Restore the outgoing version's registry values before its payload is
    // replaced. Effects of the incoming version are applied again below.
    if previous
        .as_ref()
        .map(|plugin| plugin.enabled)
        .unwrap_or(false)
    {
        effects::revert(root, &manifest.id)?;
    }
    let staging = staged_dir(root, &manifest.id, &manifest.version);
    let _ = store::remove_dir_if_exists(&staging);
    std::fs::create_dir_all(&staging)
        .map_err(|error| format!("Could not create staging folder: {error}"))?;
    let manifest_json = serde_json::to_vec_pretty(manifest)
        .map_err(|error| format!("Could not encode manifest: {error}"))?;
    store::atomic_write(&staging.join("manifest.json"), &manifest_json)?;
    let package_json = serde_json::to_vec_pretty(package)
        .map_err(|error| format!("Could not encode package: {error}"))?;
    store::atomic_write(&staging.join("package.json"), &package_json)?;
    let mut files = Vec::new();
    for file in &package.files {
        let relative = safe_relative_path(&file.path)
            .ok_or_else(|| format!("Unsafe package path '{}'.", file.path))?;
        let target = staging.join(&relative);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|error| format!("Could not create package folder: {error}"))?;
        }
        store::atomic_write(&target, file.content.as_bytes())?;
        files.push(InstalledFile {
            path: relative.to_string_lossy().replace('\\', "/"),
            sha256: sha256_hex(file.content.as_bytes()),
            bytes: file.content.len() as u64,
        });
    }
    let payload_dir = format!("installed/{}/{}", manifest.id, manifest.version);
    let target = root.join(&payload_dir);
    replace_payload(&staging, &target)?;
    if let Some(previous) = &previous {
        let snapshot = PluginSnapshot {
            id: format!("package-{}", now_id()),
            plugin_id: manifest.id.clone(),
            kind: SnapshotKind::Package,
            created_at: now_iso(),
            reason: format!(
                "Before {} from {} to {}",
                if previous.manifest.version == manifest.version {
                    "repairing"
                } else {
                    "updating"
                },
                previous.manifest.version,
                manifest.version
            ),
            plugin: previous.clone(),
        };
        store::write_snapshot(root, &snapshot)?;
    }
    let settings = previous
        .as_ref()
        .and_then(|plugin| validate_settings(manifest, &plugin.settings).ok())
        .unwrap_or_else(|| manifest.default_settings());
    let enabled = previous
        .as_ref()
        .map(|plugin| plugin.enabled)
        .unwrap_or(false);
    let mut record = InstalledPlugin {
        manifest: manifest.clone(),
        enabled,
        settings,
        installed_at: previous
            .as_ref()
            .map(|plugin| plugin.installed_at.clone())
            .unwrap_or_else(now_iso),
        updated_at: now_iso(),
        source: verified.source.clone(),
        source_url: verified.source_url.clone(),
        package_sha256: verified.sha256.clone(),
        signature: verified.signature.clone(),
        verified: verified.verified,
        payload_dir,
        files,
        status: if enabled {
            PluginStatus::Ready
        } else {
            PluginStatus::Disabled
        },
        status_detail: None,
        previous_version: previous.as_ref().map(|p| p.manifest.version.clone()),
    };
    if record.enabled && record.manifest.effects.is_some() {
        match effects::apply(
            root,
            &record.manifest.id,
            &record.manifest,
            &record.settings,
        ) {
            Ok(report) if report.applied > 0 => {
                record.status_detail = Some(format!(
                    "Applied {} Windows registry effect(s){}.",
                    report.applied,
                    if report.restart_explorer {
                        "; restart Explorer to finish"
                    } else {
                        ""
                    }
                ));
            }
            Ok(_) => {}
            Err(error) => {
                // The payload is installed, but it cannot run safely. Leave it
                // disabled and tell the user instead of silently claiming success.
                warnings.push(format!(
                    "Windows effects could not be applied; the plugin was left disabled: {error}"
                ));
                record.enabled = false;
                record.status = PluginStatus::Disabled;
                record.status_detail =
                    Some(format!("Windows effects could not be applied: {error}"));
            }
        }
    }
    let action = match &previous {
        Some(previous) if previous.manifest.version != manifest.version => HistoryAction::Update,
        Some(_) => HistoryAction::Repair,
        None => HistoryAction::Install,
    };
    let detail = if verified.verified {
        Some("Package hash and Ed25519 signature verified".into())
    } else {
        Some("Package hash verified; unsigned package accepted by explicit policy".into())
    };
    state
        .installed
        .retain(|plugin| plugin.manifest.id != manifest.id);
    state.installed.push(record.clone());
    push_history(state, &record, action, true, detail);
    Ok(warnings)
}

fn topological_order(
    selected: &HashMap<String, VerifiedPackage>,
    dependencies: &HashMap<String, Vec<String>>,
) -> Result<Vec<String>, String> {
    let mut indegree: HashMap<String, usize> = HashMap::new();
    let mut dependents: HashMap<String, Vec<String>> = HashMap::new();
    for id in selected.keys() {
        indegree.insert(id.clone(), 0);
    }
    for (id, deps) in dependencies {
        if !selected.contains_key(id) {
            continue;
        }
        for dep in deps {
            if !selected.contains_key(dep) {
                continue;
            }
            *indegree.entry(id.clone()).or_insert(0) += 1;
            dependents.entry(dep.clone()).or_default().push(id.clone());
        }
    }
    let mut queue: Vec<String> = indegree
        .iter()
        .filter(|(_, count)| **count == 0)
        .map(|(id, _)| id.clone())
        .collect();
    queue.sort();
    let mut ordered = Vec::new();
    while let Some(id) = queue.pop() {
        ordered.push(id.clone());
        if let Some(children) = dependents.get(&id) {
            for child in children {
                if let Some(count) = indegree.get_mut(child) {
                    *count = count.saturating_sub(1);
                    if *count == 0 {
                        queue.push(child.clone());
                    }
                }
            }
        }
    }
    if ordered.len() != selected.len() {
        return Err("Dependency cycle detected. Installation was blocked.".into());
    }
    Ok(ordered)
}

fn collect_frontend_folder(
    folder: &Path,
    manifest: PluginManifest,
) -> Result<PluginPackage, String> {
    if manifest.plugin_type != PluginType::Frontend {
        return Err("Only frontend plugins can be packed from a folder.".into());
    }
    if folder.join(&manifest.entry_point).is_file() == false {
        return Err(format!("entryPoint '{}' is missing.", manifest.entry_point));
    }
    let files = collect_folder(folder, 6 * 1024 * 1024, 64)?;
    let mut package_files = Vec::new();
    for (relative, path) in files {
        let relative_text = relative.to_string_lossy().replace('\\', "/");
        if relative_text == "manifest.json" || relative_text == "package.json" {
            continue;
        }
        let content = std::fs::read_to_string(&path).map_err(|error| {
            format!(
                "Frontend package file '{}' is not UTF-8: {error}",
                relative_text
            )
        })?;
        package_files.push(PackageFile {
            path: relative_text,
            content,
        });
    }
    Ok(PluginPackage {
        package_format: PACKAGE_FORMAT_VERSION,
        manifest,
        files: package_files,
        notes: None,
    })
}

fn collect_folder(
    folder: &Path,
    max_bytes: u64,
    max_files: usize,
) -> Result<Vec<(PathBuf, PathBuf)>, String> {
    let mut files = Vec::new();
    let mut total = 0u64;
    walk_folder(
        folder, folder, &mut files, &mut total, max_bytes, max_files, 0,
    )?;
    files.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(files)
}

fn walk_folder(
    root: &Path,
    folder: &Path,
    files: &mut Vec<(PathBuf, PathBuf)>,
    total: &mut u64,
    max_bytes: u64,
    max_files: usize,
    depth: usize,
) -> Result<(), String> {
    if depth > 5 || files.len() > max_files {
        return Err("Plugin folder exceeds the file/depth limit.".into());
    }
    let read = std::fs::read_dir(folder)
        .map_err(|error| format!("Could not read plugin folder: {error}"))?;
    for entry in read.flatten() {
        let path = entry.path();
        let file_type = entry
            .file_type()
            .map_err(|error| format!("Could not read {}: {error}", path.display()))?;
        if file_type.is_symlink() {
            return Err(format!(
                "Plugin folder contains a symbolic link at {}.",
                path.display()
            ));
        }
        if file_type.is_dir() {
            walk_folder(root, &path, files, total, max_bytes, max_files, depth + 1)?;
            continue;
        }
        let relative = path
            .strip_prefix(root)
            .map_err(|_| "Plugin file escaped its folder.".to_string())?
            .to_path_buf();
        if safe_relative_path(&relative.to_string_lossy()).is_none() {
            return Err(format!("Unsafe plugin file path '{}'.", relative.display()));
        }
        let bytes = std::fs::metadata(&path)
            .map_err(|error| format!("Could not stat {}: {error}", path.display()))?
            .len();
        *total = total.saturating_add(bytes);
        if *total > max_bytes {
            return Err("Plugin folder exceeds the size limit.".into());
        }
        files.push((relative, path));
    }
    Ok(())
}

fn folder_hash(files: &[(PathBuf, PathBuf)]) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    for (relative, path) in files {
        let name = relative.to_string_lossy().replace('\\', "/");
        hasher.update((name.len() as u64).to_le_bytes());
        hasher.update(name.as_bytes());
        if let Ok(bytes) = std::fs::read(path) {
            hasher.update((bytes.len() as u64).to_le_bytes());
            hasher.update(&bytes);
        }
    }
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("lucent-plugin-test-{name}-{stamp}"));
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    fn test_manifest(id: &str, version: &str, deps: Vec<PluginDependency>) -> PluginManifest {
        PluginManifest {
            schema_version: PLUGIN_SCHEMA_VERSION,
            id: id.into(),
            name: id.into(),
            description: "Test plugin".into(),
            version: version.into(),
            author: "Test".into(),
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
            dependencies: deps,
            config: vec![],
            entry_point: "view.json".into(),
            ui: None,
            native: None,
            effects: None,
            screenshots: vec![],
            changelog: None,
            tags: vec![],
        }
    }

    fn test_package(id: &str, version: &str, deps: Vec<PluginDependency>) -> VerifiedPackage {
        let manifest = test_manifest(id, version, deps);
        let ui = r#"{"layout":"stack","elements":[{"type":"metric","label":"CPU","source":"system.metrics.cpu","format":"percent"}]}"#;
        let package = PluginPackage {
            package_format: PACKAGE_FORMAT_VERSION,
            manifest,
            files: vec![PackageFile {
                path: "view.json".into(),
                content: ui.into(),
            }],
            notes: None,
        };
        let bytes = serde_json::to_vec_pretty(&package).unwrap();
        VerifiedPackage {
            sha256: sha256_hex(&bytes),
            bytes,
            package,
            source: "test".into(),
            source_url: None,
            signature: None,
            verified: false,
        }
    }

    #[test]
    fn lifecycle_install_enable_settings_update_rollback_uninstall() {
        let root = temp_root("lifecycle");
        let service = PluginService::for_test(root.clone());
        let result = service
            .apply_plan(vec![test_package("labs.test", "1.0.0", vec![])], vec![])
            .unwrap();
        assert_eq!(result.installed, vec!["labs.test"]);
        let state = service.snapshot_state();
        assert_eq!(state.installed.len(), 1);
        assert!(!state.installed[0].enabled);
        assert_eq!(state.installed[0].status, PluginStatus::Disabled);

        let state = service.set_enabled("labs.test", true).unwrap();
        assert!(state.installed[0].enabled);
        assert_eq!(state.installed[0].status, PluginStatus::Ready);

        // Reload from disk to prove persistence.
        let reloaded = PluginService::for_test(root.clone());
        let state = reloaded.snapshot_state();
        assert!(state.installed[0].enabled);

        let update = test_package("labs.test", "1.1.0", vec![]);
        let result = reloaded.apply_plan(vec![update], vec![]).unwrap();
        assert_eq!(result.installed, vec!["labs.test"]);
        let state = reloaded.snapshot_state();
        assert_eq!(state.installed[0].manifest.version, "1.1.0");
        assert_eq!(state.installed[0].snapshots.len(), 1);

        let snapshot = state.installed[0].snapshots[0].id.clone();
        let state = reloaded.rollback("labs.test", &snapshot).unwrap();
        assert_eq!(state.installed[0].manifest.version, "1.0.0");
        assert!(state.installed[0].enabled);

        let state = reloaded.uninstall("labs.test", false).unwrap();
        assert!(state.installed.is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn invalid_package_does_not_replace_working_plugin() {
        let root = temp_root("invalid");
        let service = PluginService::for_test(root.clone());
        service
            .apply_plan(vec![test_package("labs.stable", "1.0.0", vec![])], vec![])
            .unwrap();
        let mut bad = test_package("labs.stable", "2.0.0", vec![]);
        bad.package.files.clear();
        bad.bytes = serde_json::to_vec(&bad.package).unwrap();
        let error = service.apply_plan(vec![bad], vec![]).unwrap_err();
        assert!(error.contains("entryPoint"));
        let state = service.snapshot_state();
        assert_eq!(state.installed[0].manifest.version, "1.0.0");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn dependency_ordering_and_missing_dependency_are_enforced() {
        let root = temp_root("deps");
        let service = PluginService::for_test(root.clone());
        let dep = PluginDependency {
            id: "labs.base".into(),
            version: "^1.0.0".into(),
            optional: false,
        };
        let error = service
            .apply_plan(
                vec![test_package("labs.child", "1.0.0", vec![dep.clone()])],
                vec![],
            )
            .unwrap_err();
        assert!(error.contains("Missing dependency"));
        let plan = vec![
            test_package("labs.base", "1.0.0", vec![]),
            test_package("labs.child", "1.0.0", vec![dep]),
        ];
        service.apply_plan(plan, vec![]).unwrap();
        let state = service.snapshot_state();
        assert_eq!(state.installed.len(), 2);
        let error = service.uninstall("labs.base", false).unwrap_err();
        assert!(error.contains("required by"));
        service.uninstall("labs.base", true).unwrap();
        let state = service.snapshot_state();
        assert!(state.installed.is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn settings_backup_and_restore() {
        let root = temp_root("settings");
        let service = PluginService::for_test(root.clone());
        let mut package = test_package("labs.settings", "1.0.0", vec![]);
        package.package.manifest.config = vec![ConfigField {
            key: "label".into(),
            label: "Label".into(),
            field_type: ConfigFieldType::String,
            default: Value::String("initial".into()),
            description: None,
            options: vec![],
            min: None,
            max: None,
            step: None,
            placeholder: None,
        }];
        package.package.files = vec![PackageFile {
            path: "view.json".into(),
            content: r#"{"elements":[{"type":"text","value":"hello"}]}"#.into(),
        }];
        service.apply_plan(vec![package], vec![]).unwrap();
        let mut settings = Map::new();
        settings.insert("label".into(), Value::String("changed".into()));
        let state = service.save_settings("labs.settings", settings).unwrap();
        assert_eq!(state.installed[0].settings["label"], "changed");
        let snapshot = state.installed[0].snapshots[0].id.clone();
        let state = service.rollback("labs.settings", &snapshot).unwrap();
        assert_eq!(state.installed[0].settings["label"], "initial");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn incompatible_and_invalid_manifests_are_rejected() {
        let root = temp_root("compat");
        let service = PluginService::for_test(root.clone());
        let mut package = test_package("labs.old", "1.0.0", vec![]);
        package.package.manifest.compatibility.min_build = Some(999999);
        let error = service.apply_plan(vec![package], vec![]).unwrap_err();
        assert!(error.contains("build"));
        let mut package = test_package("labs.bad", "1.0.0", vec![]);
        package.package.manifest.entry_point = "../escape.json".into();
        let error = service.apply_plan(vec![package], vec![]).unwrap_err();
        assert!(error.contains("entryPoint"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn runtime_sources_require_declared_permissions() {
        let root = temp_root("sources");
        let service = PluginService::for_test(root.clone());

        // A view that reads a protected source without declaring permission is
        // rejected before it can ever be installed.
        let mut undeclared = test_package("labs.sources", "1.0.0", vec![]);
        undeclared.package.manifest.permissions.clear();
        undeclared.package.files = vec![PackageFile {
            path: "view.json".into(),
            content: r#"{"elements":[{"type":"metric","source":"system.metrics.cpu"}]}"#.into(),
        }];
        let error = service.apply_plan(vec![undeclared], vec![]).unwrap_err();
        assert!(error.contains("requires permission"));

        // With the permission declared, the host still only releases data while
        // the plugin is enabled.
        let package = test_package("labs.sources-ok", "1.0.0", vec![]);
        service.apply_plan(vec![package], vec![]).unwrap();
        assert!(service.runtime_sources("labs.sources-ok").is_err());
        service.set_enabled("labs.sources-ok", true).unwrap();
        let sources = service.runtime_sources("labs.sources-ok").unwrap();
        assert_eq!(sources, vec!["system.metrics.cpu"]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn state_survives_broken_registry_file() {
        let root = temp_root("broken");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(store::state_path(&root), "{not json").unwrap();
        let service = PluginService::for_test(root.clone());
        assert!(service.snapshot_state().installed.is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    fn fake_pe(machine: u16) -> Vec<u8> {
        let mut bytes = vec![0u8; 0x100];
        bytes[0..2].copy_from_slice(b"MZ");
        bytes[0x3c..0x40].copy_from_slice(&0x40u32.to_le_bytes());
        bytes[0x40..0x44].copy_from_slice(b"PE\0\0");
        bytes[0x44..0x46].copy_from_slice(&machine.to_le_bytes());
        bytes
    }

    #[test]
    fn local_frontend_install_and_native_metadata_lifecycle() {
        let root = temp_root("local");
        let service = PluginService::for_test(root.clone());

        let folder = root.join("frontend");
        std::fs::create_dir_all(&folder).unwrap();
        let manifest = test_manifest("labs.local", "1.0.0", vec![]);
        std::fs::write(
            folder.join("manifest.json"),
            serde_json::to_vec_pretty(&manifest).unwrap(),
        )
        .unwrap();
        std::fs::write(
            folder.join("view.json"),
            r#"{"elements":[{"type":"text","value":"local"}]}"#,
        )
        .unwrap();
        let result =
            futures_lite_block_on(service.install_local(folder.to_string_lossy().as_ref(), true));
        assert!(result.is_ok(), "{result:?}");
        assert_eq!(service.snapshot_state().installed.len(), 1);

        let native_folder = root.join("native");
        std::fs::create_dir_all(&native_folder).unwrap();
        let mut native_manifest = test_manifest("labs.native.local", "0.1.0", vec![]);
        native_manifest.plugin_type = PluginType::Native;
        native_manifest.entry_point = "module.dll".into();
        native_manifest.permissions = vec!["native:process-target".into()];
        native_manifest.native = Some(NativeSpec {
            targets: vec![NativeTarget {
                executable: "explorer.exe".into(),
                architecture: "x64".into(),
                optional: false,
            }],
            requires_elevation: false,
            api_version: Some("1".into()),
            description: Some("Test module".into()),
        });
        // Deliberately write the manifest in a different shape than the host's
        // canonical pretty JSON. Verification must hash the installed payload,
        // not the original source bytes.
        std::fs::write(
            native_folder.join("manifest.json"),
            serde_json::to_vec(&native_manifest).unwrap(),
        )
        .unwrap();
        std::fs::write(native_folder.join("module.dll"), fake_pe(0x8664)).unwrap();

        let result = futures_lite_block_on(
            service.install_local(native_folder.to_string_lossy().as_ref(), true),
        );
        assert!(result.is_ok(), "{result:?}");
        let state = service.snapshot_state();
        let native = state
            .installed
            .iter()
            .find(|plugin| plugin.manifest.id == "labs.native.local")
            .expect("native metadata should be recorded");
        assert!(!native.enabled);
        assert_eq!(native.status, PluginStatus::NativeRuntimeUnavailable);
        assert!(service.set_enabled("labs.native.local", true).is_err());
        let preflight = service.native_preflight("labs.native.local").unwrap();
        assert!(!preflight.runtime_available);
        assert!(!preflight.ready_for_injection);
        let report = service.verify_installed("labs.native.local").unwrap();
        assert!(report.valid, "{:?}", report.errors);
        let _ = std::fs::remove_dir_all(root);
    }

    fn futures_lite_block_on<T>(future: impl std::future::Future<Output = T>) -> T {
        // Tests are synchronous; this tiny executor is enough for futures that
        // never actually await I/O (the local folder path is fully synchronous).
        use std::task::{Context, Poll, RawWaker, RawWakerVTable, Waker};
        fn noop(_: *const ()) {}
        fn clone(_: *const ()) -> RawWaker {
            RawWaker::new(std::ptr::null(), &VTABLE)
        }
        static VTABLE: RawWakerVTable = RawWakerVTable::new(clone, noop, noop, noop);
        let waker = unsafe { Waker::from_raw(RawWaker::new(std::ptr::null(), &VTABLE)) };
        let mut context = Context::from_waker(&waker);
        let mut future = Box::pin(future);
        loop {
            match future.as_mut().poll(&mut context) {
                Poll::Ready(value) => return value,
                Poll::Pending => std::thread::yield_now(),
            }
        }
    }
}

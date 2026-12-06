//! Optional native-plugin preflight.
//!
//! Lucent ships no system-wide injector. This module exists so native plugins
//! can still be installed, inspected, compatibility-checked and explicitly
//! disabled without pretending that code injection is happening. The preflight
//! checks explicit target names, protects critical Windows processes, reads the
//! DLL machine type and reports whether a target is currently running.

use std::path::Path;

use super::types::*;
use super::validate::{is_allowed_target_name, module_architecture};

pub fn runtime_info(consented: bool) -> NativeRuntimeInfo {
    NativeRuntimeInfo {
        consented,
        runtime_available: false,
        injection_supported: false,
        detail: if consented {
            "Native runtime consent is recorded, but this build does not include an injector. Native plugins remain installed and disabled as trusted metadata.".into()
        } else {
            "Native plugin execution is opt-in and no injector is included in this build. Native plugins are never loaded automatically.".into()
        },
        policy:
            "Explicit process targets only; wildcard, unknown and protected processes are rejected."
                .into(),
    }
}

pub fn preflight(
    plugin: &InstalledPlugin,
    root: &Path,
    windows: &WindowsInfo,
) -> Option<NativePreflightReport> {
    let native = plugin.manifest.native.as_ref()?;
    let mut blockers = Vec::new();
    let mut warnings = Vec::new();

    let module_path = root
        .join(&plugin.payload_dir)
        .join(&plugin.manifest.entry_point);
    let module_architecture = module_architecture(&module_path).ok();
    let module_sha256 = std::fs::read(&module_path)
        .ok()
        .map(|bytes| super::validate::sha256_hex(&bytes));

    match &module_architecture {
        Some(arch) if arch != &windows.architecture => blockers.push(format!(
            "Native module is {arch}, but this Lucent process is {}.",
            windows.architecture
        )),
        None => blockers.push(format!(
            "Native module '{}' could not be read or validated.",
            plugin.manifest.entry_point
        )),
        _ => {}
    }

    let mut targets = Vec::new();
    for target in &native.targets {
        let allowed = is_allowed_target_name(&target.executable);
        let target_arch_ok = target.architecture == windows.architecture;
        let pid = running_pid(&target.executable);
        let mut reason = String::new();
        if !allowed {
            reason.push_str("Target is not on the explicit-target allowlist. ");
            blockers.push(format!(
                "Target '{}' is not allowed by the native target policy.",
                target.executable
            ));
        }
        if !target_arch_ok {
            reason.push_str("Declared architecture differs from the current host. ");
            blockers.push(format!(
                "Target '{}' declares {} but the host is {}.",
                target.executable, target.architecture, windows.architecture
            ));
        }
        if pid.is_none() {
            if target.optional {
                warnings.push(format!(
                    "Optional target '{}' is not currently running.",
                    target.executable
                ));
            } else {
                reason.push_str("Target is not running. ");
            }
        }
        targets.push(NativeTargetReport {
            executable: target.executable.clone(),
            architecture: target.architecture.clone(),
            running_pid: pid,
            allowed,
            reason: reason.trim().to_string(),
        });
    }

    if !native.requires_elevation {
        // Nothing to add; elevation is rejected, not silently attempted.
    } else {
        warnings.push(
            "This plugin requests elevation. Lucent will not elevate its main process.".into(),
        );
    }
    if plugin.signature.is_none() {
        warnings.push("Native module is unsigned. Treat it as privileged third-party code.".into());
    }

    blockers.push("Native injection runtime is not available in this build.".into());

    Some(NativePreflightReport {
        plugin_id: plugin.manifest.id.clone(),
        manifest_architecture: plugin.manifest.compatibility.architectures.join("/"),
        module_architecture: module_architecture.map(|arch| arch.to_string()),
        module_sha256,
        runtime_available: false,
        ready_for_injection: false,
        targets,
        blockers,
        warnings,
    })
}

#[cfg(windows)]
pub fn running_pid(executable: &str) -> Option<u32> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    let target = executable.trim().to_ascii_lowercase();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut found = None;
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let name = String::from_utf16_lossy(&entry.szExeFile)
                    .trim_matches('\0')
                    .to_ascii_lowercase();
                if name == target {
                    found = Some(entry.th32ProcessID);
                    break;
                }
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
        found
    }
}

#[cfg(not(windows))]
pub fn running_pid(_executable: &str) -> Option<u32> {
    None
}

# Lucent Test Report

**Test dates:** 2026-12-05 (automated + browser preview), 2026-12-06 (real Windows desktop app) and 2026-12-07 (skin packs, automated checks)  
**Workspace:** `D:\Lucent`  
**Application:** Lucent 0.1.1 (Tauri 2 + Rust backend, React/TypeScript/Vite control center)  
**Host:** Windows 11, build 26200, x64 (reported by the app's Windows probe as product "Windows 10 Pro", version 11, 25H2)  
**Toolchain:** Node 24.15.0, npm, cargo/rustc 1.100.1  
**Scope:** the new plugin platform (manifest, catalogue, package verification, lifecycle, Marketplace UI, native-plugin safety metadata, allowlisted Windows effects) plus regression checks on the existing app.

> This report supersedes the earlier `D:\windowsCuz` report and the 2026-12-05 draft. It distinguishes clearly between features that were exercised in the running Windows app and features that are not implemented.

## 1. Summary

| Check | Result | Notes |
|---|---|---|
| `npm run typecheck` | FAIL (unrelated file) | Fails only on the untracked, unimported `src/pages/FileBrowser.tsx`, which references commands/types that do not exist yet; the rest of the tree is clean |
| `npx vite build` | PASS | Production bundle built; only the existing >500 kB chunk warning |
| `cargo fmt --all -- --check` | PASS | Clean, including the generated package map |
| `cargo check --all-targets` | PASS | No warnings (`EXIT=0`) |
| `cargo test --lib` | PASS | 26 passed, 0 failed (23 plugin + 3 existing app tests) |
| Real desktop app IPC (not browser preview) | PASS | WebView2 attached over CDP; install, enable, settings, update, rollback, native metadata, uninstall all exercised |
| Marketplace UI against real IPC | PASS | Navigation, tabs, toggle, settings save, details, uninstall |
| Allowlisted HKCU Windows effects | PASS | Taskbar Compact wrote real registry values; settings re-applied them; disable/uninstall restored the originals |
| Windows effects conflict detection | PASS | A second plugin managing the same value was refused with a clear message |
| New skin-pack manifests in the signed catalogue | PASS | Golden Gate installed, enabled, re-applied a settings change and restored the baseline on disable in the real app; Aurora Drift and Solar Flare pass `bundled_catalogue_is_valid` |
| Catalogue refresh from GitHub | PASS (guarded) | GitHub now serves a 10-entry catalogue generated before this build; refresh is refused with a visible message and the bundled 13-entry catalogue stays active |
| Copy an error message | PASS | Error toasts and inline error panels expose a copy action; the real-app test copied the full conflict message to the OS clipboard |
| Frontend plugin visible on desktop / Widget Library | IMPLEMENTED (not re-run 2026-12-07) | `src/widgets/PluginWidgetView.tsx` and the Widgets page render enabled `desktop-widget`/`system-monitor` plugins; the 2026-12-06 run predates this |
| DWM composition / taskbar rendering / Start menu changes | NOT IMPLEMENTED | Beyond the narrow HKCU allowlist |
| Native injection / DLL loading | NOT IMPLEMENTED | No injector ships; enabling native plugins is refused |
| Installer packaging (NSIS/MSI) | NOT RERUN | No installer produced in these runs |
| Production signing key | NOT USED | Demo development key only |

**Bottom line:** the plugin *platform* works in the real Windows app, and seven bundled packages now make real, reversible changes to a small allowlist of per-user registry values. Three of them are skin packs that change only theme/taskbar/motion flags; they are not a macOS shell. Broad shell customisation and native code are not implemented.

## 2. What changed in this work

New, original plugin platform (Windhawk studied for architectural ideas only; no Windhawk source copied):

- Rust modules under `src-tauri/src/plugins/`: `types`, `validate`, `store`, `catalogue`, `trusted_keys`, `bundled_packages`, `native`, `effects`, `service`, `mod.rs`.
- Tauri commands and `AppState.plugins` wiring in `src-tauri/src/lib.rs`, including the single permission-gated data bridge `plugin_runtime_data`.
- A reversible HKCU effects engine with a fixed key/value allowlist, raw-value backups and per-value conflict detection.
- Generated catalogue under `catalogue/`: 13 entries — 11 frontend plugins (16 signed package versions) and 2 browse-only native entries. Seven frontend packages declare Windows effects: Taskbar Compact, Explorer Tidy, Window Glass and Motion Studio at v1.1.0, plus the Golden Gate, Aurora Drift and Solar Flare skin packs at v1.0.0.
- Marketplace UI in `src/pages/Marketplace.tsx` plus `src/components/marketplace/`, `src/stores/plugins.ts`, `src/lib/pluginUi.ts`, `src/lib/demoPlugins.ts`.
- Desktop rendering for enabled declarative widget plugins in `src/widgets/PluginWidgetView.tsx` and `src/pages/Widgets.tsx`.
- Copyable error reporting: `src/lib/clipboard.ts` writes through `tauri-plugin-clipboard-manager` (capability `clipboard-manager:allow-write-text`) with a WebView fallback; `src/components/ui/CopyErrorButton.tsx` is used by error toasts and the main inline error surfaces.
- Catalogue downgrade guard: a refresh older than the bundled catalogue is rejected, and a stale cache is ignored at startup, so a lagging GitHub catalogue cannot hide modules shipped with the app.
- Documentation in `PLUGIN_PLATFORM.md`.

## 3. Automated tests

### Frontend

| Command | Result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | FAIL (2026-12-07) — only the untracked, unimported `src/pages/FileBrowser.tsx` |
| `npx vite build` | PASS (2026-12-07) |
| `npm run build` | Blocked by the same `tsc` errors; the Vite step itself passes |

The 2026-12-06 run had a clean `npm run typecheck` and `npm run build` (2138 modules, ≈696.31 kB JS). On 2026-12-07 `npx vite build` produced 2139 modules and ≈719.95 kB JS (206.01 kB gzip). The chunk warning is pre-existing. The only typecheck failures come from `FileBrowser.tsx`, which references commands and types (`browseDirectory`, `folderBackgrounds`, `setFolderBackground`, `openBrowserFile`, `FileBrowserDirectory`, `FileBrowserEntry`) that do not exist in the backend or `src/types` yet. Nothing imports it, so it does not affect the built app.

### Backend

`cargo fmt --all -- --check` clean. `cargo check --all-targets` finished with `EXIT=0` and no warnings. `cargo test --lib`:

```
running 26 tests
test result: ok. 26 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

Plugin tests (23):

| Module | Test | Covers |
|---|---|---|
| `catalogue.rs` | `bundled_catalogue_is_valid` | Embedded catalogue parses, validates, spans categories |
| `catalogue.rs` | `generated_at_comparison_handles_offsets_and_invalid_values` | Downgrade guard accepts newer catalogues and ignores unparseable timestamps |
| `service.rs` | `lifecycle_install_enable_settings_update_rollback_uninstall` | Full frontend lifecycle |
| `service.rs` | `invalid_package_does_not_replace_working_plugin` | Failed upgrade leaves working version intact |
| `service.rs` | `dependency_ordering_and_missing_dependency_are_enforced` | Topological order; missing dependency blocks |
| `service.rs` | `settings_backup_and_restore` | Typed settings + settings snapshot |
| `service.rs` | `incompatible_and_invalid_manifests_are_rejected` | Compatibility and malformed manifest rejection |
| `service.rs` | `runtime_sources_require_declared_permissions` | Data bridge permission gating |
| `service.rs` | `state_survives_broken_registry_file` | Corrupt registry recovery |
| `service.rs` | `local_frontend_install_and_native_metadata_lifecycle` | Local installs; native disabled + verify + preflight |
| `validate.rs` | `valid_manifest_passes` | Baseline validation |
| `validate.rs` | `rejects_bad_ids_and_paths` | ID and path rules |
| `validate.rs` | `rejects_unknown_permission_and_bad_source` | Unknown permission/source |
| `validate.rs` | `compatibility_checks_build_and_arch` | Build and architecture checks |
| `validate.rs` | `dependency_requirements_are_enforced` | SemVer dependencies |
| `validate.rs` | `settings_are_typed_and_bounded` | Config type/range/option validation |
| `validate.rs` | `signature_round_trip_and_tamper_rejection` | Ed25519 over SHA-256 digest; tamper rejected |
| `validate.rs` | `native_targets_are_explicit_and_protected_processes_are_rejected` | Target policy |
| `validate.rs` | `pe_machine_detection` | PE machine type |
| `effects.rs` | `rejects_undeclared_permission_and_unknown_keys` | Effects require the permission; non-allowlisted paths rejected |
| `effects.rs` | `rejects_bad_values_and_missing_config` | Permitted value sets; unknown config key rejected |
| `effects.rs` | `config_key_resolves_and_validates` | Settings-driven effect resolution |
| `effects.rs` | `apply_and_revert_round_trip` | Real HKCU write, re-apply, revert, and exact restore of a pre-existing REG_BINARY value |

Pre-existing app tests still passing (3): `theme_changes_do_not_trigger_widget_geometry_sync` (`lib.rs`), `older_configs_default_wallpaper_settings` (`models.rs`) and `plugin_widget_round_trips_and_legacy_widgets_default_plugin_id` (`models.rs`).

## 4. Real Windows desktop app validation (2026-12-06)

Method: launched the actual Tauri app (`npm run tauri dev`) with WebView2 remote debugging enabled, attached to the Control Center page over the Chrome DevTools Protocol, and drove the real React UI and Tauri IPC. This is not the browser preview and not a Rust-only test.

### 4.1 Catalogue install, settings, and removal

| Step | Observed |
|---|---|
| Install `lucent.start-pinboard` from catalogue | Installed v1.0.0 disabled, `verified: true`, `source: catalogue`, hash + Ed25519 signature verified |
| Enable + runtime bridge | Enabled; `system.apps` list returned through `plugin_runtime_data` |
| Invalid setting | Rejected: `Configuration 'Maximum apps' must be between 4 and 60.` |
| Valid setting | Saved |
| `verify_plugin` | `valid: true`, `signatureValid: true`, `Compatibility: Compatible` |
| Disable + uninstall | Removed; history recorded install/enable/disable/uninstall |

Package downloads returned `HTTP 404 Not Found` from GitHub raw and the app used the matching bundled snapshot; hash and signature still verified. A catalogue refresh now reaches GitHub, but the published catalogue is an older 10-entry snapshot, so the downgrade guard keeps the bundled 13-entry catalogue active and reports the reason.

### 4.2 Local frontend install and data bridge

| Step | Observed |
|---|---|
| Install unsigned local folder with `confirmUnsigned: true` | Installed disabled, `verified: false`, `source: folder`, history says "unsigned package accepted by explicit policy" |
| Enable and read `time.now` | Returned a live RFC 3339 timestamp |
| Local metrics plugin (`read:system-metrics`) | Returned live values: CPU ≈ 13.2%, RAM ≈ 63.2% |
| Undeclared metrics source | Rejected: requires `read:system-metrics` |
| Typed settings | Invalid value rejected ("must be text"); valid value saved and created a settings snapshot; rollback restored the previous value |

### 4.3 Rejections

| Case | Observed |
|---|---|
| Incompatible Windows build | `Requires Windows build 999999 or newer; this system is build 26200.` |
| Invalid manifest / entry point | Rejected (`entryPoint '../escape.json' is missing.`) |
| Missing required dependency | `Missing dependency 'test.missing.dependency' (^1.0.0).` |
| Native target `lsass.exe` | Rejected as a protected process |
| Native target `*.exe` | Rejected as a wildcard |
| Native plugin from catalogue | Rejected: native plugins install from a local folder only |

### 4.4 Update, notification, and rollback

| Step | Observed |
|---|---|
| Local v1.0.0 → v1.1.0 | Version updated; a `package` snapshot was written with reason "Before updating from 1.0.0 to 1.1.0"; settings preserved |
| Rollback package snapshot | Restored v1.0.0 and its settings; reverse snapshot written |
| Reinstall same local version | Treated as a repair, not an error |
| Catalogue `system-pulse` 1.1.0 → 1.0.0 | `updatesAvailable: 1`, plugin `update.version: 1.1.0`, package snapshot written |
| Update 1.0.0 → 1.1.0 | `updatesAvailable: 0`; settings preserved across both changes |

### 4.5 Native plugin metadata lifecycle

| Step | Observed |
|---|---|
| Install local native folder (fake PE module) | Installed disabled, status `native-runtime-unavailable`; warning: "Native plugin installed disabled. This build has no native runtime." |
| Enable | Refused: "Native plugins cannot be enabled: this build does not include an injection runtime." |
| `plugin_runtime_data` | Refused (plugin disabled; native plugins expose no frontend data) |
| `plugin_native_preflight` | `runtimeAvailable: false`, `readyForInjection: false`, module architecture `x64`, target `explorer.exe` running/allowed, blocker "Native injection runtime is not available in this build." |
| `verify_plugin` after fix | `valid: true` |
| Native consent toggle | Consent recorded; runtime still unavailable and injection unsupported; restored to false |
| Uninstall | Removed |

### 4.6 Marketplace UI against real IPC

| UI action | Observed |
|---|---|
| Open Marketplace | Real state loaded; the amber "Browser preview — read only" banner is absent |
| Installed tab | Cards show the real installed plugins |
| Toggle enable/disable | Backend state changed to `enabled: true` then `false` |
| Settings dialog → change greeting → Save changes | Backend settings became `{ greeting: "ui-saved" }`; one settings snapshot created |
| Details dialog | Opened with permissions/compatibility/diagnostics |
| Uninstall with confirmation | Removed the plugin and closed the dialog |
| Widget Library / Overview | Not present in this run (the 2026-12-06 build predates desktop plugin widgets); current code adds enabled `desktop-widget`/`system-monitor` plugins to the Widget Library and desktop |

The only console message was a benign warning after a deliberate page reload during an async operation: "Couldn't find callback id ... app reloaded while Rust is running an asynchronous operation."

### 4.7 Persistence

State survived multiple full app restarts during testing: installed plugins, versions, enabled flags, settings, history and snapshots were still present after restart. A local plugin uninstalled through the real UI was absent from the backend state immediately afterward.

### 4.8 Bug found and fixed during real-app testing

Native metadata install succeeded, but `verify_plugin` reported `File checksum mismatch: manifest.json`.

- Cause: `apply_native_folder` copied the source `manifest.json`, then overwrote it with canonical pretty JSON, but recorded the hash of the original source bytes.
- Fix: hash the staged payload files after the manifest is rewritten.
- Regression: the native lifecycle test now writes a minified source manifest and asserts `verify_installed(...).valid`.

### 4.9 Windows effects (real registry writes)

Method: captured the pre-test HKCU values with PowerShell, drove the real app over CDP, and read the registry again between steps. The test plugin was `lucent.taskbar-compact` v1.1.0 from the bundled signed catalogue.

| Step | Registry / state observed |
|---|---|
| Baseline | `TaskbarSmallIcons = 0`, `TaskbarAnimations = 1`; no effect backup file |
| Install v1.1.0 | Installed disabled; `effectsState: { applied: false, count: 2, restartExplorer: true }`; package hash + Ed25519 verified |
| Enable | `effectsState.applied: true`; backup written to `plugins/effects/lucent.taskbar-compact.json` with the original raw REG_DWORD values (`0` and `1`) |
| Change settings while enabled (`smallIcons: true`, `taskbarAnimations: false`) | Registry became `TaskbarSmallIcons = 1`, `TaskbarAnimations = 0`; backup still held the original `0`/`1` |
| Disable | Registry restored to `TaskbarSmallIcons = 0`, `TaskbarAnimations = 1`; `effectsState.applied: false` |
| Re-enable | Saved settings re-applied: registry became `1`/`0` again |
| Install a local plugin declaring the same `TaskbarSmallIcons` effect | Install succeeded (disabled) |
| Attempt to enable the conflicting plugin | Refused: `Cannot enable 'Effects Conflict Fixture': Taskbar Compact already manages Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\TaskbarSmallIcons. Disable the conflicting plugin first.` |
| Uninstall both | Registry returned to the original `0`/`1`; the effect backup file was removed |

This is a real, reversible Windows change. It is deliberately narrow: HKCU only, fixed keys/values, raw backup/restore, conflict refusal, and no Explorer process termination. The 2026-12-06 run predates desktop plugin widgets, so that pass observed Marketplace-only previews; the current code also renders eligible widget plugins on the desktop.

### 4.10 Skin packs (2026-12-07)

Three theme presets were added to the signed catalogue: `lucent.macos-golden-gate-skinpack`, `lucent.aurora-drift-skinpack` and `lucent.solar-flare-skinpack`, all v1.0.0 and all declaring `system:registry-hkcu`.

| Check | Observed |
|---|---|
| Catalogue generation | `node catalogue/build-catalogue.mjs` → 13 entries, 16 signed packages |
| Manifest validation | `catalogue::tests::bundled_catalogue_is_valid` passes for all three |
| Golden Gate install | Installed v1.0.0 disabled, hash + Ed25519 verified |
| Golden Gate enable | Enabled; `effectsState: { applied: true, count: 5, restartExplorer: true }`; five HKCU values written |
| Golden Gate settings change | Saved and re-applied the same five values |
| Golden Gate disable | Restored the pre-test baseline: `AppsUseLightTheme=0`, `SystemUsesLightTheme=0`, `TaskbarSmallIcons=0`, `TaskbarAnimations=1`, `MinAnimate=1` |
| Conflict with Window Glass / Motion Studio | Refused with the exact per-value message; the copy action reproduced it to the clipboard |
| Aurora Drift / Solar Flare | Not individually installed; same engine, keys and validation path |

The packs only set app/shell light-dark flags, taskbar size and animation flags, window motion and, for Solar Flare, font smoothing. They do not install a Dock, change DWM rendering, replace the Start menu or emulate macOS. Because Window Glass and the skin packs both manage `AppsUseLightTheme`/`SystemUsesLightTheme`, enabling two of them at once is refused by conflict detection; disable the other plugin first.

Golden Gate was left installed and disabled after the test so the registry stayed at its baseline.

### 4.11 Copyable error messages (2026-12-07)

Every error surface now offers a copy action, and error toasts stay visible for 9 seconds instead of 4.2 seconds so the action is reachable.

| Check | Observed |
|---|---|
| Error toast | Enabling Golden Gate while Window Glass and Motion Studio were active produced a conflict toast with a copy button |
| Copy action | Clicking it changed the label/title to `Copied` |
| Clipboard contents | `Get-Clipboard` returned 407 characters: the toast title, a blank line, then the full per-value conflict message |
| Focus independence | The first implementation used the browser Clipboard API and silently failed while the WebView was unfocused; switching to `tauri-plugin-clipboard-manager` made the same click succeed |
| Inline surfaces | Marketplace store/catalogue errors, plugin verification errors, plugin widget runtime errors and the Settings app-info error use the same button |
| Browser preview fallback | Falls back to `navigator.clipboard` and then a hidden textarea with `execCommand("copy")` |

The copied text is exactly the user-visible title and description, with no extra formatting, so it can be pasted into a bug report.

## 5. What "installing a plugin" actually does (important)

Installing a frontend plugin changes Lucent's plugin registry and Marketplace state. Whether it also changes Windows depends on its manifest:

- **No `effects` block:** no Windows change. No taskbar, File Explorer, Start menu, DWM, registry or process change. An enabled `desktop-widget` or `system-monitor` plugin may still appear in the Widget Library, which is a Lucent surface rather than a Windows change.
- **With an `effects` block:** enabling the plugin writes the declared, allowlisted HKCU values (for the bundled packages: small taskbar buttons/animations, file extensions/launch location, app/system light theme, minimise animation, and font smoothing). Disabling, uninstalling, rolling back or updating restores the raw previous values. HKLM, protected keys, process injection and DWM composition are never touched.

The bundled Taskbar Compact, Explorer Tidy, Window Glass and Motion Studio v1.1.0 packages declare effects, as do the Golden Gate, Aurora Drift and Solar Flare v1.0.0 skin packs. Start Pinboard, Chrono Orb, Palette Weaver and System Pulse still have no Windows effect in this build. The category values remain discovery labels; only the effects block is a capability.

Plugin `view.json` is rendered inside the Marketplace details/preview surface. Enabled `desktop-widget` and `system-monitor` plugins can additionally be placed from the Widget Library and rendered in Lucent's desktop widget windows; their runtime data comes only from `plugin_runtime_data`, which is permission-gated.

Native plugins are the only type that could touch processes, but this build ships no runtime. They install as trusted metadata, stay disabled and cannot be enabled.

The real Marketplace now states that Windows effects are limited to allowlisted per-user settings, and the full allowlist and lifecycle are documented in `PLUGIN_PLATFORM.md`. The browser preview uses demo state and does not write the registry.

## 6. Not tested / not implemented

| Item | Status | Why |
|---|---|---|
| Native DLL loading / injection | NOT IMPLEMENTED | No injector, signer or loader ships; preflight always reports unavailable |
| Native enable | BLOCKED BY DESIGN | `set_enabled` refuses native plugins |
| Broad Windows shell effects (DWM, taskbar rendering, Start menu) | NOT IMPLEMENTED | Only allowlisted HKCU values are written |
| Plugin rendering on desktop / Widget Library | IMPLEMENTED, NOT RE-TESTED | Code renders enabled `desktop-widget`/`system-monitor` plugins; the real-app pass predates it |
| Skin packs (real registry write) | PASS (Golden Gate) | Installed, enabled, settings re-applied and disable restored the baseline; Aurora Drift and Solar Flare validated only |
| TypeScript typecheck | FAIL (unrelated) | Only the untracked, unimported `src/pages/FileBrowser.tsx` fails |
| Explorer restart automation | NOT IMPLEMENTED | UI reports that a restart may be required; Lucent never kills Explorer |
| Remote catalogue at GitHub | PUBLISHED, BUT OLDER | Serves a 10-entry catalogue generated before this build; the downgrade guard keeps the bundled 13-entry catalogue active |
| Production signing key | NOT TESTED | Development demo key only |
| Installer packaging (NSIS/MSI) | NOT RERUN | No bundle produced in these runs |
| Real-DLL architecture mismatch | PARTIAL | PE inspection unit-tested with synthetic bytes |
| Multi-monitor, tray, startup registry, z-order, click-through | NOT TESTED | Requires broader desktop automation |
| Performance/RAM/CPU of the plugin platform | NOT MEASURED | No benchmark run |

## 7. Known limitations

1. Frontend plugin views are declarative data. They render in Marketplace previews and, for enabled `desktop-widget`/`system-monitor` plugins, in Lucent's desktop widget windows. They do not render inside the Windows taskbar or Start menu. Windows effects are separate and limited to the HKCU allowlist.
2. The GitHub catalogue is reachable but currently older than the bundled copy; refreshes are refused until the repository publishes a newer catalogue, and the bundled one stays active.
3. Native plugins are metadata-only; no code runs and enabling is refused.
4. The demo signing key is development-only and gitignored; real distribution needs a new key and out-of-band fingerprint sharing.
5. Settings form controls now carry explicit `aria-label`s (colour, hex, number, select, textarea, text). This was added after the real-app pass; it improves automation and screen-reader use.
6. The >500 kB JS chunk warning remains.
7. Browser preview remains read-only and uses demo state.
8. Registry effects cover a fixed allowlist only and are not a general customization engine. Effect backups preserve the raw value type; a value that cannot be read at all is not silently overwritten (the apply fails instead).
9. Taskbar layout changes may require an Explorer restart that the user must perform; Lucent only broadcasts a best-effort shell notification.

## 8. Suggested next steps

Allowlisted HKCU effects are now implemented, and enabled widget plugins render on the desktop. Remaining directions:

1. **Publish the current 13-entry catalogue to GitHub** (low effort): the app already guards against the older published copy, but refreshing should pick up the skin packs once the repository is updated.
2. **Broaden the effects allowlist carefully** (moderate): add specific keys with explicit permitted values, revert paths and tests. Do not turn it into arbitrary registry editing.
3. **Build a native runtime** (high, security-sensitive): DLL loading/injection with explicit targets and strong consent. This is intentionally absent today and should not be claimed until implemented and audited.

Until a native runtime exists, broad shell customisation should not be claimed. The current effects are real but narrow.

## 9. Overall assessment

- **Plugin platform (lifecycle, validation, signatures, Marketplace, settings, snapshots, rollback, native metadata): WORKING in the real Windows app.**
- **Allowlisted HKCU Windows effects: WORKING and reversible.** Taskbar Compact changed real registry values, settings re-applied them, disable/uninstall restored the originals, and conflicts were refused. The Golden Gate skin pack was also exercised end to end; Aurora Drift and Solar Flare use the same engine and pass manifest validation.
- **Desktop plugin rendering: IMPLEMENTED for enabled `desktop-widget`/`system-monitor` plugins; not re-tested in this run.**
- **Broad shell customisation: NOT IMPLEMENTED.**
- **Native plugin execution: NOT IMPLEMENTED.** Metadata and preflight only; disabled and unenableable.
- **Catalogue refresh: refuses an older published catalogue and keeps the bundled snapshot.** Network failures still fall back to bundled data.
- **Error reporting: copyable.** Error toasts and inline error panels copy the full message through the Tauri clipboard plugin, verified in the running app.

The original symptom "installed packages didn't do any changes" is now addressed for the seven bundled effect packages, within a deliberately narrow and reversible HKCU scope. The skin packs change theme, taskbar and motion preferences; they do not replace the macOS shell.

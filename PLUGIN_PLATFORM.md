# Lucent Plugin Platform

This document describes the plugin system added to Lucent. It is an original,
Lucent-specific design. Windhawk was studied for architectural ideas only; no
Windhawk source code, naming, or runtime machinery was copied.

## Status at a glance

| Area | Status |
|---|---|
| Declarative frontend plugins | Implemented |
| Manifest, package, permission and compatibility validation | Implemented |
| SHA-256 + Ed25519 catalogue verification | Implemented |
| Install, enable, disable, configure, update, rollback, uninstall | Implemented |
| Installation history and configuration/package snapshots | Implemented |
| GitHub-hosted catalogue with bundled offline fallback | Implemented |
| Marketplace UI (browse, installed, updates, history, security) | Implemented |
| Reversible per-user Windows effects on an allowlisted HKCU surface | Implemented |
| Native plugin metadata, preflight and safety policy | Implemented |
| Native plugin loading / DLL injection | **Not implemented and not shipped** |
| DWM composition, taskbar rendering or free-form registry effects | **Not implemented** |
| Rendering enabled declarative widget plugins in the Widget Library / desktop | Implemented |

Native plugins are deliberately metadata-only in this build. The UI reports
`Native runtime unavailable`; it never pretends that injection happened.

## What installing a plugin actually changes

Installing a frontend plugin changes Lucent's plugin registry and Marketplace
state. Enabled frontend plugins in the `desktop-widget` and `system-monitor`
categories with a validated declarative view can also be added from the Widget
Library and rendered in Lucent's desktop widget windows.

Enabling a frontend plugin that declares Windows effects also writes the
**specific, allowlisted HKCU values listed in its manifest**. Each value is
backed up first and restored when the plugin is disabled, uninstalled, rolled
back or replaced by an update. This is real Windows state, but it is narrow:

- Only `HKEY_CURRENT_USER` is used. HKLM is never touched.
- The key and value names must exactly match the host allowlist. A manifest
  cannot invent a path, target a startup key, or write arbitrary registry data.
- Only `REG_DWORD` and `REG_SZ` values are written, and each effect can only
  produce a small set of permitted values.
- The exact previous raw value (including its registry type) is stored before
  the first write, so disabling restores the original bytes or deletes a value
  that did not exist.
- Two enabled plugins cannot manage the same value; the second enable is
  refused with a conflict message.
- Some taskbar changes need an Explorer restart. Lucent notifies the shell
  best-effort and surfaces the restart in the details panel; it never kills or
  restarts Explorer for you.

Enabling a frontend plugin still does **not**:

- change DWM composition, acrylic/Mica materials or window rendering
- add buttons, flyouts or overlays to the taskbar or Start menu
- change the Start menu layout
- modify the Windows shell beyond its explicitly allowlisted effects
- execute plugin-supplied JavaScript or call arbitrary Tauri commands

The category values (`taskbar`, `file-explorer`, `window-appearance`,
`window-animation`, `start-menu`, `theme`, …) are discovery labels. A package
becomes a real Windows change only when its manifest declares allowlisted
`effects`; the bundled Taskbar Compact, Explorer Tidy, Window Glass and Motion
Studio packages do, and so do the Golden Gate, Aurora Drift and Solar Flare
skin-pack presets. Their declarative views are rendered in Marketplace
previews; `desktop-widget` and `system-monitor` plugins can also be placed on
the desktop.

The three skin packs are theme presets, not macOS emulation. They combine
allowlisted app/shell light-dark flags, taskbar size and animation flags, window
motion and (for Solar Flare) font smoothing. They do not install a Dock, change
DWM rendering, replace the Start menu or otherwise make Windows look like macOS.

Native plugins are the only type that could change processes directly, and this
build ships **no injector and no runtime**. Native plugins install as trusted
metadata, stay disabled, and cannot be enabled.

**Bottom line:** install/validation/signatures/lifecycle/Marketplace/snapshots/
rollback are real, and seven bundled packages now make real, reversible HKCU
changes. Declarative plugin widgets render on the desktop; broad shell
customisation and native code are not implemented. See "Making plugins visible"
below for what remains.

## What a plugin is

Lucent supports two plugin types.

### Frontend (declarative)

A frontend plugin ships JSON, not JavaScript:

- `manifest.json` describes identity, compatibility, permissions, configuration
  and the declarative view.
- `view.json` is rendered by the host from a fixed set of elements.
- A plugin can read only the data sources it declared, through one
  permission-gated host bridge (`plugin_runtime_data`).
- Plugin files cannot call Tauri commands, load scripts, inject CSS, or run
  arbitrary code.

This is a deliberate capability boundary, not a claim of a security sandbox.

### Native (privileged metadata)

A native plugin describes a module and explicit process targets. In this build:

- It can be installed only from a **local folder**, never from the marketplace.
- It is marked trusted/privileged, installed disabled, and cannot be enabled.
- Preflight inspects the module architecture and reports whether targets are
  running, but never loads or injects the module.
- No native DLL, signer, loader or injector ships in this repository.

The native design exists so the manifest, policy, UI and preflight surfaces are
ready for a future runtime without overstating current capability.

## Directory layout

The registry lives in the Tauri app config directory, under `plugins/`:

```
plugins/
├── state.json                 # registry, settings, history, policy
├── catalogue-cache.json       # last successful GitHub catalogue fetch
├── trusted-keys.json          # optional user trust anchors
├── installed/
│   └── <plugin-id>/<version>/ # verified payload + manifest
├── snapshots/
│   └── <plugin-id>/           # configuration and package snapshots
├── effects/
│   └── <plugin-id>.json       # raw pre-plugin registry values for revert
└── .staging/                  # temporary staging directories
```

Writes are staged and renamed into place. A failed install does not replace a
working payload.

## Manifest format

`schemaVersion` is currently `1`.

```json
{
  "schemaVersion": 1,
  "id": "acme.example-widget",
  "name": "Example widget",
  "description": "A short description shown in the marketplace.",
  "version": "1.2.0",
  "author": "Acme",
  "homepage": "https://example.com",
  "license": "MIT",
  "category": "desktop-widget",
  "type": "frontend",
  "compatibility": {
    "windows": ["10", "11"],
    "minBuild": 19041,
    "maxBuild": null,
    "architectures": ["x64"]
  },
  "permissions": ["read:system-metrics"],
  "dependencies": [
    { "id": "acme.shared", "version": "^1.0.0", "optional": false }
  ],
  "config": [
    {
      "key": "accent",
      "label": "Accent",
      "type": "color",
      "default": "#B6F09C"
    },
    {
      "key": "smallIcons",
      "label": "Small taskbar buttons",
      "type": "boolean",
      "default": false
    }
  ],
  "entryPoint": "view.json",
  "ui": { "layout": "stack", "elements": [] },
  "native": null,
  "effects": {
    "restartExplorer": true,
    "registry": [
      {
        "key": "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
        "value": "TaskbarSmallIcons",
        "kind": "dword",
        "configKey": "smallIcons",
        "description": "Small taskbar buttons for this user."
      }
    ]
  },
  "screenshots": [{ "title": "Example", "accent": "#B6F09C" }],
  "changelog": "Initial release.",
  "tags": ["example", "desktop"]
}
```

### Field notes

- `id`: lowercase ASCII letters, digits, `.`, `-` and `_`; 2–72 characters; no
  `..`; must start with a letter or digit.
- `category`: one of `desktop-widget`, `theme`, `taskbar`, `file-explorer`,
  `window-appearance`, `window-animation`, `start-menu`, `system-monitor`.
- `type`: `frontend` or `native`.
- `compatibility.windows`: currently `"10"`, `"11"` and `"other"` are understood;
  builds are checked against `minBuild`/`maxBuild`.
- `compatibility.architectures`: `x64`, `x86` or `arm64`.
- `permissions`: must be from the known permission set.
- `dependencies`: SemVer requirements, resolved in dependency order. Required
  missing dependencies block installation; optional dependencies produce
  warnings.
- `config`: typed configuration. Supported types are `string`, `number`,
  `boolean`, `select`, `color`, `textarea` and `path`. Defaults, ranges and
  select options are validated by the Rust host.
- `entryPoint`: safe relative path. Frontend packages must contain it.
- `native`: required for native plugins; must declare at least one explicit
  target. Wildcards, path separators and protected processes are rejected.
  Elevation is never attempted.
- `effects`: optional reversible HKCU changes. Requires the
  `system:registry-hkcu` permission. See below.
- `screenshots`: metadata for the marketplace. A screenshot may use a colour
  placeholder instead of a URL.

### Windows effects

A frontend manifest may declare a small set of registry effects:

```json
"effects": {
  "restartExplorer": true,
  "registry": [
    {
      "key": "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
      "value": "TaskbarSmallIcons",
      "kind": "dword",
      "configKey": "smallIcons",
      "description": "Small taskbar buttons for this user."
    }
  ]
}
```

- `key` is **always relative to HKCU**. The hive is not configurable.
- `key` and `value` must exactly match the host allowlist in
  `src-tauri/src/plugins/effects.rs`. Unknown keys are rejected by validation.
  The allowlist covers a narrow set of taskbar, File Explorer, theme,
  visual-effects, window-metrics and desktop values.
- `kind` is `dword` or `string`, and must match the allowlisted type.
- Each effect supplies either a literal `data` value or a `configKey` that
  resolves from the plugin's settings at apply time.
- Literal and configured values are restricted to the small permitted sets
  (for example `0`/`1`, `1`/`2`). A number field cannot be mapped to an
  arbitrary registry value.
- At most 16 effects per plugin; duplicates are rejected.
- Native plugins cannot declare frontend registry effects.

Effects are applied when the plugin is enabled and re-applied when its settings
change while enabled. They are reverted on disable, uninstall, rollback and
before an update replaces the payload. The previous raw value is stored under
`plugins/effects/<plugin-id>.json`; if the value did not exist, revert deletes
it. If another enabled plugin already manages the same value, enable is refused.

This is a narrow capability boundary, not a sandbox and not a general-purpose
registry editor.

## Declarative view format

`view.json` (or the inline `manifest.ui`) uses a small renderer-owned schema:

```json
{
  "layout": "grid",
  "elements": [
    { "type": "heading", "value": "System Pulse" },
    { "type": "metric", "label": "CPU", "source": "system.metrics.cpu", "format": "percent" },
    { "type": "progress", "label": "Disk", "source": "system.metrics.disk", "max": 100 },
    { "type": "badge", "label": "System monitor" }
  ]
}
```

- Layouts: `stack`, `row`, `grid`.
- Elements: `heading`, `text`, `metric`, `clock`, `progress`, `divider`,
  `badge`, `list`.
- A view may contain at most 40 elements. Text values are limited to 240
  characters per element.
- `source` values are checked against the permission table before installation.
  Unknown sources are rejected.
- The renderer is wrapped in an error boundary. A broken plugin view cannot take
  down the rest of the control center.

### Data source permissions

| Source | Required permission |
|---|---|
| `time.now` | none |
| `system.metrics.cpu`, `.ram`, `.gpu`, `.network`, `.disk` | `read:system-metrics` |
| `media.now-playing` | `read:media` |
| `system.volume` | `read:audio` |
| `system.brightness` | `read:display` |
| `system.apps` | `read:apps` |

`plugin_runtime_data` returns values only when the plugin is a frontend plugin,
is enabled, and declared the matching permission. Native plugins cannot expose
frontend data sources.

## Package format

Marketplace and local packages are transparent JSON documents:

```json
{
  "packageFormat": 1,
  "manifest": { "...": "..." },
  "files": [
    { "path": "view.json", "content": "{\"elements\":[...]}" }
  ],
  "notes": null
}
```

Validation limits:

- package JSON: 8 MB
- individual file: 2 MB
- combined file payload: 6 MB
- safe relative paths only; duplicate paths, traversal and unsafe names rejected
- frontend packages must contain their `entryPoint`
- native packages are rejected through the catalogue/package path; native
  installs use a local folder with a real module file

### Hash and signature

1. The exact package bytes are hashed with SHA-256.
2. The catalogue records that hash and an Ed25519 signature.
3. The signature is signed over the **SHA-256 digest bytes**, not over the raw
   JSON.
4. The Rust host verifies the digest against the public key for the catalogue
   entry's `keyId`.
5. The package is rejected if the hash, signature, key, manifest, compatibility,
   dependencies, file layout or view is invalid.

Trusted keys are embedded in the binary and can be extended with
`trusted-keys.json` in the plugin root. The repository's demo key is
development-only. Public publishers must replace it with their own key and share
the fingerprint through a trusted channel.

Unsigned remote packages are rejected unless the user enables
`allowUnsigned`. Unsigned local installs require an explicit confirmation in the
UI; local packages are recorded as unverified.

## Catalogue format

The default catalogue URL is:

```
https://raw.githubusercontent.com/ChaminduNevandith/Lucent/main/catalogue/index.json
```

A catalogue contains `schemaVersion`, `name`, `generatedAt`, `notices` and a
`plugins` array. Each entry has a manifest plus versions:

```json
{
  "manifest": { "...": "..." },
  "versions": [
    {
      "version": "1.0.0",
      "url": "https://raw.githubusercontent.com/.../package.json",
      "sha256": "...",
      "signature": "...",
      "keyId": "lucent-labs-2026",
      "size": 12345,
      "publishedAt": "2026-12-05T00:00:00Z",
      "minAppVersion": null
    }
  ],
  "featured": true,
  "downloads": 1200,
  "rating": 4.8,
  "changelog": "Release notes"
}
```

The app validates the catalogue before use. If GitHub cannot be reached, the
bundled offline catalogue remains available and is still verified at install
time. Native catalogue entries have empty `versions` and are browse-only.

Catalogue freshness is guarded in both directions:

- A refresh whose `generatedAt` is older than the bundled catalogue is refused
  with a visible message, and the bundled entries stay active. This prevents a
  lagging GitHub copy from hiding modules that the installed app ships.
- A cache written by an older build is ignored at startup for the same reason.
- A catalogue with an unparseable `generatedAt` is accepted rather than blocked,
  so a malformed timestamp cannot make refresh impossible.

## Lifecycle

1. **Discover** — load the bundled catalogue, then optionally refresh from GitHub.
2. **Validate** — manifest, package, signature, hash, compatibility, permissions,
   dependencies and declarative view.
3. **Install** — resolve dependencies in topological order, stage files, replace
   the payload, write the registry. New plugins start disabled.
4. **Configure** — validate typed settings, write a settings snapshot, persist.
5. **Enable** — re-check compatibility, dependencies and package state; refuse
   native plugins and effects conflicts; apply allowlisted HKCU effects.
6. **Disable** — restore backed-up registry values, keep settings and payload.
7. **Update** — keep a package snapshot of the previous version, revert outgoing
   effects, write the new payload, preserve compatible settings, re-apply effects
   if the plugin stays enabled.
8. **Rollback** — restore a settings snapshot or a previous package payload,
   reverting and re-applying effects around the restore.
9. **Uninstall** — restore effects, remove payload and effect backups, remove
   snapshots; required dependents block the operation unless force-removal is
   confirmed.

History records install, update, uninstall, enable, disable, configure, rollback
and verification actions, including success/failure detail. The registry is
repaired on load; a corrupt registry is backed up and reset rather than crashing
the app.

## Security model

Implemented protections:

- frontend plugins are data, not executable JavaScript
- plugin views cannot call Tauri commands directly
- one permission-gated runtime data bridge
- manifest, path, package, view, config and dependency validation
- SHA-256 and Ed25519 verification before installation
- signed catalogue packages by default; unsigned remote packages opt-in only
- explicit confirmation for unsigned local packages
- staged, atomic installs with payload backup and rollback
- snapshots for configuration and package state
- native target allowlist that rejects wildcards, paths, unknown names and
  protected Windows processes
- native architecture checks and no automatic elevation
- native plugins disabled by default and never loaded
- view error boundary so a broken plugin view cannot crash the app
- malformed registry recovery
- registry effects restricted to HKCU and a fixed key/value allowlist
- raw pre-plugin registry values backed up before the first write and restored
  on disable, uninstall, rollback and update
- per-value conflict detection between enabled plugins
- effect failures leave the plugin disabled with a visible error instead of
  silently claiming success

Explicit non-claims:

- This is **not** a security sandbox. Process isolation is an engineering
  boundary, not a security guarantee.
- A native plugin, if a runtime were added, would run with the privileges of the
  Lucent process.
- Lucent does not modify protected Windows files or bypass OS security.
- Registry effects are limited to the built-in HKCU allowlist. They cannot
  express arbitrary registry edits, HKLM changes, file writes or process
  changes, and they are not a general customization engine.
- Effects that need an Explorer restart are not applied by killing Explorer;
  the user is told that a restart may be required.
- Lucent does not inject into all processes and does not use wildcard targets.
- No native injector is included.
- The demo signing key is not suitable for public distribution.
- Remote catalogue availability is a hosting dependency; offline fallback keeps
  the bundled catalogue usable but does not make GitHub highly available.

## Native runtime limitations

- No DLL is loaded or injected.
- `native_preflight` reports `runtimeAvailable: false`,
  `readyForInjection: false` and a blocker in every build.
- Native plugins can be installed from a local folder as metadata, inspected,
  preflighted and uninstalled. They cannot be enabled.
- `native:process-target` and `native:registry-hkcu` are policy markers for a
  future runtime; they do not grant any current capability.
- Native catalogue entries are shown for discovery only.

## Authoring and publishing

1. Create a plugin folder with `manifest.json` and `view.json`.
2. Validate locally with the app's local-folder installer.
3. For catalogue distribution, add the plugin definition to
   `catalogue/build-catalogue.mjs` and run:

   ```bash
   node catalogue/build-catalogue.mjs
   ```

4. The build script writes `catalogue/index.json`, `catalogue/trusted-keys.json`,
   package JSON files and the embedded Rust catalogue/trust anchors.
5. Keep `catalogue/keys/*.private.pem` out of version control. The provided key
   is a development key. Replace it for real publishing and distribute the
   fingerprint out of band.

## Making plugins visible

Allowlisted HKCU effects are implemented and are used by seven bundled packages,
including the macOS-inspired Golden Gate, Aurora Drift and Solar Flare skin
presets. What remains:

1. **Broaden the effects surface carefully** (moderate effort). Any new key must
   be added to the built-in allowlist, with permitted values and an explicit
   revert path. Do not turn this into a general registry editor.
2. **DWM/taskbar composition changes** (high effort). Real Mica/acrylic and
   taskbar layout changes need native Windows APIs and careful process targeting.
   They are not implemented.
3. **Build a native runtime** (high effort, security-sensitive). DLL
   loading/injection with explicit targets and strong consent. This is
   intentionally absent today and must not be claimed until implemented and
   audited.

Categories such as `start-menu`, `theme`, `taskbar` and `desktop-widget` do not
by themselves change Windows. Desktop widget rendering is a Lucent surface;
Windows modifications still require the allowlisted effects block described
above.

## Error reporting

Errors are shown as toasts and inline panels. Every error surface has a copy
action that places the exact visible title and description on the system
clipboard, which makes support reports practical without screenshots.

- `src/lib/clipboard.ts` writes through `tauri-plugin-clipboard-manager`
  (`clipboard-manager:allow-write-text`) so it works even when the WebView is
  not focused. In the browser preview it falls back to `navigator.clipboard`
  and then a hidden textarea with `execCommand("copy")`.
- `src/components/ui/CopyErrorButton.tsx` is the shared button. It shows a check
  for a moment after a successful copy.
- Error toasts stay visible for 9 seconds instead of 4.2 seconds so the action
  is reachable.
- The same button is used for marketplace store/catalogue errors, plugin
  verification 
  
  errors, plugin widget runtime errors and the Settings app-info
  error.

## Relevant source files

- `src-tauri/src/plugins/types.rs` — manifests, packages, catalogue, permissions
- `src-tauri/src/plugins/validate.rs` — manifest/package/view/settings/signature validation
- `src-tauri/src/plugins/store.rs` — registry, snapshots, cache and atomic writes
- `src-tauri/src/plugins/catalogue.rs` — bundled and GitHub catalogue loading with freshness guard
- `src-tauri/src/plugins/service.rs` — lifecycle, dependency resolution, rollback
- `src-tauri/src/plugins/effects.rs` — HKCU allowlist, apply/revert/backup and tests
- `src-tauri/src/plugins/native.rs` — preflight and process-target policy
- `src-tauri/src/plugins/trusted_keys.rs` — embedded and user trust anchors
- `src/pages/Marketplace.tsx` — marketplace UI
- `src/widgets/PluginWidgetView.tsx` — safe declarative rendering for desktop plugin widgets
- `src/pages/Widgets.tsx` — built-in and installed plugin Widget Library
- `src/components/marketplace/*` — plugin details, settings and preview renderer
- `src/lib/pluginUi.ts` — category, permission, status and version helpers
- `src/lib/clipboard.ts` — clipboard helper for copyable errors
- `src/components/ui/CopyErrorButton.tsx` — shared copy-error button
- `catalogue/build-catalogue.mjs` — demo catalogue and signature generator

/**
 * Browser-preview demo data.
 *
 * The control center can be opened with `npm run dev` in a normal browser,
 * where Tauri IPC is unavailable. This module turns the real signed catalogue
 * that ships with the repository into a read-only preview so the Marketplace
 * UI can be inspected. Every mutating action stays disabled in preview mode;
 * nothing here pretends to install or execute a plugin.
 */

import catalogueJson from "../../catalogue/index.json";
import type {
  InstalledPluginView,
  PluginCatalogue,
  PluginConfigField,
  PluginHistoryEntry,
  PluginManifest,
  PluginSnapshotState,
} from "../types";

export const previewCatalogue = catalogueJson as unknown as PluginCatalogue;

export function defaultsFor(manifest: PluginManifest): Record<string, unknown> {
  return Object.fromEntries(
    (manifest.config ?? []).map((field: PluginConfigField) => [field.key, field.default]),
  );
}

export function parseVersion(value: string): number[] {
  return value.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function entry(id: string) {
  return previewCatalogue.plugins.find((plugin) => plugin.manifest.id === id);
}

function latestVersion(id: string): string | null {
  const versions = entry(id)?.versions ?? [];
  if (versions.length === 0) return null;
  const sorted = [...versions]
    .map((version) => version.version)
    .sort(compareVersions);
  return sorted[sorted.length - 1] ?? null;
}

function installedPreview(
  id: string,
  version: string,
  overrides: Partial<InstalledPluginView> = {},
): InstalledPluginView | null {
  const catalogueEntry = entry(id);
  if (!catalogueEntry) return null;
  const manifest: PluginManifest = {
    ...catalogueEntry.manifest,
    version,
  };
  return {
    manifest,
    enabled: false,
    settings: defaultsFor(manifest),
    installedAt: "2026-11-20T10:12:00Z",
    updatedAt: "2026-11-28T18:04:00Z",
    source: "bundled",
    sourceUrl: null,
    packageSha256: "preview".padEnd(64, "0"),
    signature: {
      algorithm: "ed25519",
      keyId: "lucent-labs-2026",
      value: "preview",
    },
    verified: true,
    status: "disabled",
    statusDetail: null,
    previousVersion: null,
    update: null,
    snapshots: [],
    nativePreflight: null,
    ui: catalogueEntry.manifest.ui ?? null,
    effectsState: null,
    ...overrides,
  };
}

function updateFor(id: string, current: string) {
  const latest = latestVersion(id);
  if (!latest || compareVersions(latest, current) <= 0) return null;
  const catalogueEntry = entry(id);
  return {
    version: latest,
    changelog: catalogueEntry?.changelog ?? null,
    publishedAt:
      catalogueEntry?.versions.find((version) => version.version === latest)?.publishedAt ?? null,
    size: catalogueEntry?.versions.find((version) => version.version === latest)?.size ?? null,
  };
}

const systemPulse = installedPreview("lucent.system-pulse", "1.0.0", {
  enabled: true,
  status: "ready",
  settings: {
    ...defaultsFor(entry("lucent.system-pulse")!.manifest),
    density: "compact",
  },
});
if (systemPulse) {
  systemPulse.update = updateFor("lucent.system-pulse", "1.0.0");
}

const paletteWeaver = installedPreview("lucent.palette-weaver", "1.0.0", {
  enabled: true,
  status: "ready",
  snapshots: [
    {
      id: "preview-settings-1",
      pluginId: "lucent.palette-weaver",
      kind: "settings",
      createdAt: "2026-11-27T16:40:00Z",
      reason: "Configuration backup before saving changes",
      version: "1.0.0",
    },
  ],
});

const taskbarCompact = installedPreview("lucent.taskbar-compact", "1.1.0", {
  enabled: true,
  status: "ready",
  statusDetail: "Applied 2 Windows registry effect(s); restart Explorer to finish.",
  effectsState: {
    applied: true,
    count: 2,
    restartExplorer: true,
  },
  settings: {
    ...defaultsFor(entry("lucent.taskbar-compact")!.manifest),
    smallIcons: true,
  },
});

const taskbarLab = installedPreview("lucent.native.taskbar-lab", "0.1.0", {
  enabled: false,
  status: "native-runtime-unavailable",
  statusDetail:
    "Installed as trusted native metadata. No injection runtime is shipped in this build.",
  verified: false,
  signature: null,
  packageSha256: "preview".padEnd(64, "0"),
  nativePreflight: {
    pluginId: "lucent.native.taskbar-lab",
    manifestArchitecture: "x64",
    moduleArchitecture: null,
    moduleSha256: null,
    runtimeAvailable: false,
    readyForInjection: false,
    targets: [
      {
        executable: "explorer.exe",
        architecture: "x64",
        runningPid: null,
        allowed: true,
        reason: "",
      },
    ],
    blockers: ["Native injection runtime is not available in this build."],
    warnings: ["Native module is unsigned. Treat it as privileged third-party code."],
  },
});

const installed = [systemPulse, paletteWeaver, taskbarCompact, taskbarLab].filter(
  (plugin): plugin is InstalledPluginView => plugin !== null,
);

const history: PluginHistoryEntry[] = [
  {
    id: "preview-history-1",
    pluginId: "lucent.system-pulse",
    pluginName: "System Pulse",
    action: "update",
    version: "1.1.0",
    at: "2026-11-28T18:04:00Z",
    success: true,
    detail: "Preview entry — update is available but not applied.",
  },
  {
    id: "preview-history-2",
    pluginId: "lucent.palette-weaver",
    pluginName: "Palette Weaver",
    action: "enable",
    version: "1.0.0",
    at: "2026-11-27T16:42:00Z",
    success: true,
  },
  {
    id: "preview-history-3",
    pluginId: "lucent.system-pulse",
    pluginName: "System Pulse",
    action: "install",
    version: "1.0.0",
    at: "2026-11-20T10:12:00Z",
    success: true,
    detail: "Package hash and Ed25519 signature verified",
  },
  {
    id: "preview-history-4",
    pluginId: "lucent.native.taskbar-lab",
    pluginName: "Taskbar Lab (Native)",
    action: "install",
    version: "0.1.0",
    at: "2026-11-19T09:30:00Z",
    success: true,
    detail: "Native plugin installed disabled. This build has no native runtime.",
  },
];

export const previewPluginState: PluginSnapshotState = {
  installed,
  catalogue: previewCatalogue,
  catalogueSource: "bundled (preview)",
  catalogueFetchedAt: null,
  catalogueError: null,
  windows: {
    version: "11",
    build: 22631,
    ubr: 4317,
    displayVersion: "23H2",
    productName: "Windows 11 Pro",
    architecture: "x64",
  },
  nativeRuntime: {
    consented: false,
    runtimeAvailable: false,
    injectionSupported: false,
    detail:
      "Browser preview: native execution is never available. The desktop build records consent but ships no injector.",
    policy: "Explicit process targets only; wildcard, unknown and protected processes are rejected.",
  },
  updatesAvailable: 1,
  history,
  allowUnsigned: false,
  trustedKeys: [
    {
      keyId: "lucent-labs-2026",
      name: "Lucent Labs catalogue",
      builtIn: true,
    },
  ],
  pluginRoot: "C:\\Users\\you\\AppData\\Roaming\\Lucent\\plugins",
};

export function previewRuntimeValues(): Record<string, unknown> {
  return {
    "time.now": new Date().toISOString(),
    "system.metrics.cpu": 24,
    "system.metrics.ram": 58,
    "system.metrics.gpu": 12,
    "system.metrics.disk": 63,
    "system.metrics.network": { downloadBps: 184_000, uploadBps: 22_000 },
    "media.now-playing": {
      available: true,
      title: "Night Drive",
      artist: "Lucent",
      album: "Signals",
      status: "playing",
      artwork: null,
      appId: "preview",
      positionMs: 42_000,
      durationMs: 214_000,
    },
    "system.volume": { volume: 0.42, muted: false, available: true },
    "system.brightness": { brightness: 70, available: true },
    "system.apps": [
      "Files",
      "Terminal",
      "Browser",
      "Notes",
      "Photos",
      "Settings",
      "Weather",
      "Music",
    ],
  };
}

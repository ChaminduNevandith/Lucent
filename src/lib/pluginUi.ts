import type {
  PluginCategory,
  PluginCompatibility,
  PluginManifest,
  PluginStatus,
  WindowsInfo,
} from "../types";

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

export const PLUGIN_CATEGORIES: {
  id: PluginCategory;
  label: string;
  blurb: string;
  accent: string;
}[] = [
  {
    id: "desktop-widget",
    label: "Desktop widgets",
    blurb: "Ambient surfaces for the desktop",
    accent: "#B6F09C",
  },
  {
    id: "theme",
    label: "Themes",
    blurb: "Colour, material and surface layers",
    accent: "#E8D48B",
  },
  {
    id: "taskbar",
    label: "Taskbar",
    blurb: "Additions that sit beside the shell",
    accent: "#8FB8FF",
  },
  {
    id: "file-explorer",
    label: "File Explorer",
    blurb: "Layout and navigation refinements",
    accent: "#E8B98B",
  },
  {
    id: "window-appearance",
    label: "Window appearance",
    blurb: "Frames, glass and tint",
    accent: "#C9A7FF",
  },
  {
    id: "window-animation",
    label: "Window animation",
    blurb: "Open, close and flyout motion",
    accent: "#F0A6CA",
  },
  {
    id: "start-menu",
    label: "Start menu",
    blurb: "Launchers and pinned app surfaces",
    accent: "#7FE0D0",
  },
  {
    id: "system-monitor",
    label: "System monitor",
    blurb: "Live telemetry and status readouts",
    accent: "#A7D8F0",
  },
];

const CATEGORY_MAP = new Map(PLUGIN_CATEGORIES.map((category) => [category.id, category]));

export function categoryLabel(id: PluginCategory): string {
  return CATEGORY_MAP.get(id)?.label ?? id;
}

export function categoryBlurb(id: PluginCategory): string {
  return CATEGORY_MAP.get(id)?.blurb ?? "Customization module";
}

export function categoryAccent(id: PluginCategory): string {
  return CATEGORY_MAP.get(id)?.accent ?? "#B6F09C";
}

/* -------------------------------------------------------------------------- */
/* Permissions                                                                */
/* -------------------------------------------------------------------------- */

export type PermissionLevel = "low" | "medium" | "high";

export interface PermissionMeta {
  label: string;
  detail: string;
  level: PermissionLevel;
}

const PERMISSION_MAP: Record<string, PermissionMeta> = {
  "read:system-metrics": {
    label: "Read system metrics",
    detail: "CPU, memory, GPU, network and disk counters from the shared monitor.",
    level: "low",
  },
  "read:media": {
    label: "Read now playing",
    detail: "The current Windows media session and playback state.",
    level: "low",
  },
  "read:audio": {
    label: "Read volume",
    detail: "The current system volume level and mute state.",
    level: "low",
  },
  "read:display": {
    label: "Read brightness",
    detail: "The current display brightness level.",
    level: "low",
  },
  "read:apps": {
    label: "Read installed apps",
    detail: "The Start menu application list used by launcher surfaces.",
    level: "low",
  },
  "ui:widget": {
    label: "Render a widget surface",
    detail: "Contribute a declarative view that the host renders.",
    level: "low",
  },
  "system:registry-hkcu": {
    label: "Apply Windows effects",
    detail:
      "Write a small set of allowlisted per-user (HKCU) settings when the plugin is enabled. Lucent backs up each value and restores it on disable or uninstall. The registry hive and the writable keys cannot be chosen by the plugin.",
    level: "high",
  },
  "native:process-target": {
    label: "Target a process",
    detail: "Name an explicit process for native integration. Never a wildcard.",
    level: "high",
  },
  "native:registry-hkcu": {
    label: "Write HKCU registry",
    detail: "Write per-user registry settings for the targeted integration.",
    level: "high",
  },
};

export function permissionMeta(permission: string): PermissionMeta {
  return (
    PERMISSION_MAP[permission] ?? {
      label: permission,
      detail: "Unknown permission. A valid manifest would be rejected by the host.",
      level: "high",
    }
  );
}

/* -------------------------------------------------------------------------- */
/* Status                                                                     */
/* -------------------------------------------------------------------------- */

export type StatusTone = "ok" | "muted" | "warn" | "danger";

export interface StatusMeta {
  label: string;
  tone: StatusTone;
  description: string;
}

const STATUS_MAP: Record<PluginStatus, StatusMeta> = {
  ready: {
    label: "Ready",
    tone: "ok",
    description: "Enabled and passing the host compatibility checks.",
  },
  disabled: {
    label: "Disabled",
    tone: "muted",
    description: "Installed but not currently contributing to Lucent.",
  },
  incompatible: {
    label: "Incompatible",
    tone: "danger",
    description: "The current Windows build or architecture is not supported.",
  },
  "missing-dependency": {
    label: "Missing dependency",
    tone: "warn",
    description: "A required plugin dependency is not installed.",
  },
  error: {
    label: "Error",
    tone: "danger",
    description: "The installed package failed validation. Disable or repair it.",
  },
  "native-runtime-unavailable": {
    label: "Native runtime unavailable",
    tone: "warn",
    description:
      "Native metadata is installed, but this build ships no injection runtime.",
  },
};

export function statusMeta(status: PluginStatus): StatusMeta {
  return STATUS_MAP[status] ?? STATUS_MAP.error;
}

/* -------------------------------------------------------------------------- */
/* Versions and compatibility                                                 */
/* -------------------------------------------------------------------------- */

export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const right = b.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function evaluateCompatibility(
  manifest: PluginManifest,
  windows: WindowsInfo,
): { compatible: boolean; issues: string[] } {
  const issues: string[] = [];
  const compatibility: PluginCompatibility = manifest.compatibility;

  if (!compatibility.windows.includes(windows.version)) {
    issues.push(
      `Requires Windows ${compatibility.windows.join(" or ")}, but this device reports Windows ${windows.version}.`,
    );
  }
  if (compatibility.minBuild != null && windows.build < compatibility.minBuild) {
    issues.push(
      `Requires build ${compatibility.minBuild} or newer; this device is build ${windows.build}.`,
    );
  }
  if (compatibility.maxBuild != null && windows.build > compatibility.maxBuild) {
    issues.push(
      `Requires build ${compatibility.maxBuild} or older; this device is build ${windows.build}.`,
    );
  }
  if (
    compatibility.architectures.length > 0 &&
    !compatibility.architectures.includes(windows.architecture)
  ) {
    issues.push(
      `Requires ${compatibility.architectures.join(" / ")}; this device is ${windows.architecture}.`,
    );
  }

  return { compatible: issues.length === 0, issues };
}

/**
 * A deliberately conservative client-side check used only for display. The
 * backend performs the authoritative dependency check before installation.
 */
export function dependencySatisfied(
  installedVersion: string | undefined,
  requirement: string,
): boolean {
  if (!installedVersion) return false;
  const base = requirement.replace(/^[\^~>=<\s]+/, "");
  return compareVersions(installedVersion, base) >= 0;
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDownloads(value?: number | null): string {
  if (value == null || !Number.isFinite(value)) return "New";
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function shortHash(value?: string | null): string {
  if (!value) return "—";
  if (value.length <= 20) return value;
  return `${value.slice(0, 12)}…${value.slice(-8)}`;
}

export function accentFor(
  manifest: PluginManifest,
  settings?: Record<string, unknown>,
): string {
  const configured = settings?.accent;
  if (typeof configured === "string" && /^#[0-9a-fA-F]{6}$/.test(configured)) {
    return configured;
  }
  const screenshot = manifest.screenshots.find((item) => item.accent)?.accent;
  if (screenshot && /^#[0-9a-fA-F]{6}$/.test(screenshot)) return screenshot;
  return categoryAccent(manifest.category);
}

export function actionLabel(action: string): string {
  switch (action) {
    case "install":
      return "Installed";
    case "update":
      return "Updated";
    case "uninstall":
      return "Uninstalled";
    case "enable":
      return "Enabled";
    case "disable":
      return "Disabled";
    case "configure":
      return "Configured";
    case "rollback":
      return "Rolled back";
    case "repair":
      return "Repaired";
    case "verify":
      return "Verified";
    default:
      return action;
  }
}

#!/usr/bin/env node
/**
 * Build the Lucent demo catalogue.
 *
 * The catalogue is intentionally transparent: every package is a JSON document
 * whose exact bytes are hashed (SHA-256) and signed with Ed25519. The app
 * verifies the hash and the signature against a trusted key before installing.
 *
 * The private key in `catalogue/keys/` is a DEVELOPMENT key. It is generated on
 * first run and ignored by git. Real publishers must use their own key and ask
 * users to trust its fingerprint out of band.
 *
 * Usage:
 *   node catalogue/build-catalogue.mjs
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const packagesDir = join(here, "packages");
const keysDir = join(here, "keys");
const KEY_ID = "lucent-labs-2026";
const KEY_NAME = "Lucent Labs catalogue";
const REPO_RAW =
  "https://raw.githubusercontent.com/ChaminduNevandith/Lucent/main/catalogue";
const GENERATED_AT = new Date().toISOString();

mkdirSync(packagesDir, { recursive: true });
mkdirSync(keysDir, { recursive: true });

/* ------------------------------------------------------------------ */
/* Signing key                                                        */
/* ------------------------------------------------------------------ */

const privateKeyPath = join(keysDir, `${KEY_ID}.private.pem`);
const publicKeyPath = join(keysDir, `${KEY_ID}.public.pem`);

if (!existsSync(privateKeyPath)) {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  writeFileSync(
    privateKeyPath,
    privateKey.export({ type: "pkcs8", format: "pem" }),
    { mode: 0o600 },
  );
  writeFileSync(
    publicKeyPath,
    publicKey.export({ type: "spki", format: "pem" }),
  );
  console.log(`generated a new development signing key at ${privateKeyPath}`);
}

const privateKey = createPrivateKey(readFileSync(privateKeyPath));
const publicKey = createPublicKey(privateKey);
const spki = publicKey.export({ type: "spki", format: "der" });
const publicKeyHex = Buffer.from(spki).subarray(-32).toString("hex");

/* ------------------------------------------------------------------ */
/* Shared helpers                                                     */
/* ------------------------------------------------------------------ */

const sha256 = (bytes) => createHash("sha256").update(bytes).digest();
const digestHex = (bytes) => sha256(bytes).toString("hex");
const signDigest = (digest) => sign(null, digest, privateKey).toString("hex");

function semverTuple(version) {
  return version.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

function compareVersions(a, b) {
  const left = semverTuple(a);
  const right = semverTuple(b);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

function compatibility(overrides = {}) {
  return {
    windows: ["10", "11"],
    minBuild: 19041,
    maxBuild: null,
    architectures: ["x64"],
    ...overrides,
  };
}

function screenshots(items) {
  return items.map(([title, accent]) => ({ title, accent }));
}

function field(definition) {
  return {
    description: null,
    options: [],
    min: null,
    max: null,
    step: null,
    placeholder: null,
    ...definition,
  };
}

function makeManifest(plugin, version, changelog) {
  const type = plugin.type ?? "frontend";
  return {
    schemaVersion: 1,
    id: plugin.id,
    name: plugin.name,
    description: plugin.description,
    version,
    author: "Lucent Labs",
    homepage: "https://github.com/ChaminduNevandith/Lucent",
    license: "MIT",
    category: plugin.category,
    type,
    compatibility: compatibility(plugin.compatibility),
    permissions: plugin.permissions,
    dependencies: plugin.dependencies ?? [],
    config: plugin.config,
    entryPoint: plugin.entryPoint ?? "view.json",
    ui: type === "frontend" ? plugin.ui : null,
    native: plugin.native ?? null,
    effects: plugin.effects ?? null,
    screenshots: screenshots(plugin.shots),
    changelog,
    tags: plugin.tags,
  };
}

/* ------------------------------------------------------------------ */
/* Plugin definitions                                                 */
/* ------------------------------------------------------------------ */

const plugins = [
  {
    id: "lucent.chrono-orb",
    name: "Chrono Orb",
    description:
      "A calm clock and date surface for the desktop, with optional seconds, a compact badge and an accent you control.",
    category: "desktop-widget",
    permissions: [],
    tags: ["clock", "time", "desktop", "minimal"],
    featured: true,
    downloads: 18420,
    rating: 4.8,
    config: [
      field({ key: "showSeconds", label: "Show seconds", type: "boolean", default: true }),
      field({
        key: "dateFormat",
        label: "Date style",
        type: "select",
        default: "long",
        options: [
          { value: "long", label: "Long — Monday, 1 January" },
          { value: "short", label: "Short — 01/01" },
        ],
      }),
      field({ key: "accent", label: "Accent", type: "color", default: "#B6F09C" }),
      field({ key: "caption", label: "Caption", type: "string", default: "Local time" }),
    ],
    ui: {
      layout: "stack",
      elements: [
        { type: "clock", label: "Local time", format: "time" },
        { type: "divider" },
        { type: "text", label: "Today", value: "A calm clock for the desktop." },
        { type: "badge", label: "Desktop widget" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-04T09:00:00Z",
        changelog: "First release: clock, date styles, accent colour and a compact badge.",
      },
    ],
    shots: [
      ["Chrono Orb on glass", "#B6F09C"],
      ["Compact badge layout", "#8fb8ff"],
    ],
  },
  {
    id: "lucent.palette-weaver",
    name: "Palette Weaver",
    description:
      "A theme layer that carries one accent through Lucent surfaces, with glass, solid and outline materials.",
    category: "theme",
    permissions: [],
    tags: ["theme", "colour", "material"],
    featured: true,
    downloads: 12760,
    rating: 4.7,
    config: [
      field({ key: "accent", label: "Accent", type: "color", default: "#B6F09C" }),
      field({
        key: "surface",
        label: "Surface",
        type: "select",
        default: "glass",
        options: [
          { value: "glass", label: "Glass" },
          { value: "solid", label: "Solid" },
          { value: "outline", label: "Outline" },
        ],
      }),
      field({
        key: "saturation",
        label: "Saturation",
        type: "number",
        default: 62,
        min: 0,
        max: 100,
        step: 1,
      }),
    ],
    ui: {
      layout: "grid",
      elements: [
        { type: "heading", value: "Palette Weaver" },
        { type: "text", label: "Material", value: "Glass with a restrained accent edge." },
        { type: "badge", label: "Theme" },
        { type: "divider" },
        { type: "text", label: "Tip", value: "Preview changes before applying them." },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-06T09:00:00Z",
        changelog: "First release: accent, material and saturation controls.",
      },
    ],
    shots: [
      ["Lime glass surfaces", "#B6F09C"],
      ["Outline material", "#e8d48b"],
    ],
  },
  {
    id: "lucent.taskbar-compact",
    name: "Taskbar Compact",
    description:
      "A taskbar companion that surfaces the metric you care about without covering the clock or tray.",
    category: "taskbar",
    permissions: ["read:system-metrics", "system:registry-hkcu"],
    tags: ["taskbar", "metrics", "compact"],
    featured: false,
    downloads: 9310,
    rating: 4.5,
    config: [
      field({
        key: "primaryMetric",
        label: "Primary metric",
        type: "select",
        default: "cpu",
        options: [
          { value: "cpu", label: "CPU" },
          { value: "ram", label: "Memory" },
          { value: "gpu", label: "GPU" },
        ],
      }),
      field({ key: "showLabels", label: "Show labels", type: "boolean", default: true }),
      field({ key: "accent", label: "Accent", type: "color", default: "#B6F09C" }),
      field({
        key: "smallIcons",
        label: "Small taskbar buttons",
        type: "boolean",
        default: false,
        description: "Writes TaskbarSmallIcons for the current user.",
      }),
      field({
        key: "taskbarAnimations",
        label: "Taskbar animations",
        type: "boolean",
        default: true,
        description: "Writes TaskbarAnimations for the current user.",
      }),
    ],
    effects: {
      restartExplorer: true,
      registry: [
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarSmallIcons",
          kind: "dword",
          configKey: "smallIcons",
          description: "Switches the per-user taskbar between small and normal buttons.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarAnimations",
          kind: "dword",
          configKey: "taskbarAnimations",
          description: "Turns taskbar button animations on or off.",
        },
      ],
    },
    ui: {
      layout: "row",
      elements: [
        { type: "metric", label: "CPU", source: "system.metrics.cpu", format: "percent", max: 100 },
        { type: "metric", label: "RAM", source: "system.metrics.ram", format: "percent", max: 100 },
        { type: "metric", label: "GPU", source: "system.metrics.gpu", format: "percent", max: 100 },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-08T09:00:00Z",
        changelog: "First release: CPU, memory and GPU readouts.",
      },
      {
        version: "1.1.0",
        publishedAt: "2026-12-06T09:00:00Z",
        changelog:
          "Adds reversible Windows effects: small taskbar buttons and taskbar animations, written to HKCU and restored on disable.",
      },
    ],
    shots: [["Taskbar readout", "#8fb8ff"]],
  },
  {
    id: "lucent.explorer-tidy",
    name: "Explorer Tidy",
    description:
      "A calmer File Explorer layout: a compact ribbon, clearer selection and a quieter status bar.",
    category: "file-explorer",
    permissions: ["system:registry-hkcu"],
    tags: ["explorer", "files", "layout"],
    featured: false,
    downloads: 7460,
    rating: 4.4,
    config: [
      field({ key: "compactRibbon", label: "Compact ribbon", type: "boolean", default: true }),
      field({ key: "showStatus", label: "Show status bar", type: "boolean", default: true }),
      field({
        key: "density",
        label: "Density",
        type: "select",
        default: "comfortable",
        options: [
          { value: "comfortable", label: "Comfortable" },
          { value: "compact", label: "Compact" },
        ],
      }),
      field({
        key: "hideExtensions",
        label: "Hide known file extensions",
        type: "boolean",
        default: false,
        description: "Writes HideFileExt for the current user.",
      }),
      field({
        key: "openTo",
        label: "Open File Explorer to",
        type: "select",
        default: "1",
        options: [
          { value: "1", label: "This PC" },
          { value: "2", label: "Quick access" },
        ],
        description: "Writes LaunchTo for the current user.",
      }),
    ],
    effects: {
      restartExplorer: true,
      registry: [
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "HideFileExt",
          kind: "dword",
          configKey: "hideExtensions",
          description: "Shows or hides known file extensions in File Explorer.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "LaunchTo",
          kind: "dword",
          configKey: "openTo",
          description: "Chooses whether File Explorer opens to This PC or Quick access.",
        },
      ],
    },
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "Explorer Tidy" },
        { type: "text", value: "A calmer navigation pane and details layout." },
        {
          type: "list",
          label: "Planned changes",
          value: "Compact ribbon|Clearer selection|Quieter status bar",
        },
        { type: "badge", label: "File Explorer" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-10T09:00:00Z",
        changelog: "First release: compact ribbon and density controls.",
      },
      {
        version: "1.1.0",
        publishedAt: "2026-12-06T09:00:00Z",
        changelog:
          "Adds reversible Windows effects: show file extensions and the File Explorer launch location, written to HKCU.",
      },
    ],
    shots: [["Explorer navigation", "#e8d48b"]],
  },
  {
    id: "lucent.window-glass",
    name: "Window Glass",
    description:
      "Mica-like window surfaces with a controlled tint and border, built on top of Palette Weaver.",
    category: "window-appearance",
    permissions: ["system:registry-hkcu"],
    dependencies: [{ id: "lucent.palette-weaver", version: "^1.0.0", optional: false }],
    tags: ["windows", "glass", "mica", "appearance"],
    featured: true,
    downloads: 11040,
    rating: 4.6,
    config: [
      field({
        key: "opacity",
        label: "Surface opacity",
        type: "number",
        default: 0.86,
        min: 0.2,
        max: 1,
        step: 0.02,
      }),
      field({ key: "tint", label: "Tint", type: "color", default: "#B6F09C" }),
      field({ key: "border", label: "Accent border", type: "boolean", default: true }),
      field({
        key: "appTheme",
        label: "Appearance",
        type: "select",
        default: "0",
        options: [
          { value: "0", label: "Dark" },
          { value: "1", label: "Light" },
        ],
        description: "Writes the per-user app and system light-theme flags.",
      }),
    ],
    effects: {
      restartExplorer: false,
      registry: [
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "AppsUseLightTheme",
          kind: "dword",
          configKey: "appTheme",
          description: "Switches apps between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "SystemUsesLightTheme",
          kind: "dword",
          configKey: "appTheme",
          description: "Switches the Windows shell between the light and dark theme.",
        },
      ],
    },
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "Window Glass" },
        { type: "progress", label: "Surface opacity", value: "86", max: 100 },
        { type: "text", value: "Mica-like surfaces with a restrained accent edge." },
        { type: "badge", label: "Window appearance" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-12T09:00:00Z",
        changelog: "First release: opacity, tint and optional accent border.",
      },
      {
        version: "1.1.0",
        publishedAt: "2026-12-06T09:00:00Z",
        changelog:
          "Adds a reversible light/dark Windows effect for apps and the system shell, written to HKCU.",
      },
    ],
    shots: [["Glass window frame", "#B6F09C"]],
  },
  {
    id: "lucent.motion-studio",
    name: "Motion Studio",
    description:
      "A tuned open and close curve for windows and flyouts, with a reduce-motion switch.",
    category: "window-animation",
    permissions: ["system:registry-hkcu"],
    tags: ["animation", "motion", "windows"],
    featured: false,
    downloads: 6880,
    rating: 4.3,
    config: [
      field({
        key: "curve",
        label: "Curve",
        type: "select",
        default: "smooth",
        options: [
          { value: "smooth", label: "Smooth" },
          { value: "snappy", label: "Snappy" },
          { value: "soft", label: "Soft" },
        ],
      }),
      field({
        key: "duration",
        label: "Duration (ms)",
        type: "number",
        default: 220,
        min: 80,
        max: 800,
        step: 10,
      }),
      field({ key: "reduceMotion", label: "Reduce motion", type: "boolean", default: false }),
      field({
        key: "minAnimate",
        label: "Window minimise/maximise animation",
        type: "select",
        default: "1",
        options: [
          { value: "1", label: "Animate" },
          { value: "0", label: "No animation" },
        ],
        description: "Writes the per-user MinAnimate preference.",
      }),
    ],
    effects: {
      restartExplorer: false,
      registry: [
        {
          key: "Control Panel\\Desktop\\WindowMetrics",
          value: "MinAnimate",
          kind: "string",
          configKey: "minAnimate",
          description: "Turns the minimise and maximise animation on or off.",
        },
      ],
    },
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "Motion Studio" },
        { type: "text", value: "A tuned open/close curve for windows and flyouts." },
        { type: "badge", label: "Window animation" },
        { type: "divider" },
        { type: "text", label: "Curve", value: "cubic-bezier(0.22, 1, 0.36, 1)" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-14T09:00:00Z",
        changelog: "First release: three curves, duration and reduce motion.",
      },
      {
        version: "1.1.0",
        publishedAt: "2026-12-06T09:00:00Z",
        changelog:
          "Adds a reversible Windows effect for the minimise/maximise animation, written to HKCU.",
      },
    ],
    shots: [["Motion curve", "#c9a7ff"]],
  },
  {
    id: "lucent.start-pinboard",
    name: "Start Pinboard",
    description:
      "Keep the apps you actually open close at hand with a focused Start menu list.",
    category: "start-menu",
    permissions: ["read:apps"],
    tags: ["start", "apps", "launcher"],
    featured: false,
    downloads: 8120,
    rating: 4.5,
    config: [
      field({
        key: "maxApps",
        label: "Maximum apps",
        type: "number",
        default: 16,
        min: 4,
        max: 60,
        step: 1,
      }),
      field({ key: "showGroups", label: "Group apps", type: "boolean", default: true }),
      field({ key: "accent", label: "Accent", type: "color", default: "#B6F09C" }),
    ],
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "Start Pinboard" },
        { type: "text", value: "Pin the apps you actually open." },
        { type: "list", label: "Installed apps", source: "system.apps" },
        { type: "badge", label: "Start menu" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-16T09:00:00Z",
        changelog: "First release: app list, grouping and a configurable limit.",
      },
    ],
    shots: [["Start menu list", "#B6F09C"]],
  },
  {
    id: "lucent.system-pulse",
    name: "System Pulse",
    description:
      "A compact system monitor for CPU, memory, GPU, disk and network, with configurable density.",
    category: "system-monitor",
    permissions: ["read:system-metrics"],
    tags: ["monitor", "metrics", "cpu", "memory", "disk"],
    featured: true,
    downloads: 22750,
    rating: 4.9,
    config: [
      field({ key: "accent", label: "Accent", type: "color", default: "#B6F09C" }),
      field({
        key: "refreshSeconds",
        label: "Refresh (seconds)",
        type: "number",
        default: 2,
        min: 1,
        max: 30,
        step: 1,
      }),
      field({ key: "showGpu", label: "Show GPU", type: "boolean", default: true }),
      field({
        key: "density",
        label: "Density",
        type: "select",
        default: "comfortable",
        options: [
          { value: "comfortable", label: "Comfortable" },
          { value: "compact", label: "Compact" },
        ],
      }),
    ],
    ui: {
      layout: "grid",
      elements: [
        { type: "heading", value: "System Pulse" },
        { type: "metric", label: "CPU", source: "system.metrics.cpu", format: "percent", max: 100 },
        {
          type: "metric",
          label: "Memory",
          source: "system.metrics.ram",
          format: "percent",
          max: 100,
        },
        {
          type: "metric",
          label: "GPU",
          source: "system.metrics.gpu",
          format: "percent",
          max: 100,
        },
        {
          type: "progress",
          label: "Disk used",
          source: "system.metrics.disk",
          format: "percent",
          max: 100,
        },
        {
          type: "text",
          label: "Network",
          source: "system.metrics.network",
          format: "bytes",
        },
        { type: "badge", label: "System monitor" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-11-18T09:00:00Z",
        changelog: "First release: CPU, memory, GPU and network readouts.",
      },
      {
        version: "1.1.0",
        publishedAt: "2026-11-28T09:00:00Z",
        changelog:
          "Adds a disk usage bar, compact density and a configurable sampling interval.",
      },
    ],
    shots: [
      ["System Pulse grid", "#B6F09C"],
      ["Compact density", "#8fb8ff"],
    ],
  },
  {
    id: "lucent.macos-golden-gate-skinpack",
    name: "macOS 27 Golden Gate SkinPack",
    description:
      "A macOS-inspired theme preset for Windows 10 and 11. Applies a light or dark app/shell theme, taskbar size and animation preferences, and window motion through Lucent's allowlisted HKCU effects. It does not install macOS, change DWM rendering or add a Dock.",
    category: "theme",
    permissions: ["system:registry-hkcu"],
    tags: ["macos", "skin", "theme", "golden-gate", "windows-10", "windows-11"],
    featured: true,
    downloads: 24180,
    rating: 4.7,
    config: [
      field({
        key: "appearance",
        label: "Appearance",
        type: "select",
        default: "1",
        options: [
          { value: "1", label: "Light" },
          { value: "0", label: "Dark" },
        ],
        description: "Writes the per-user app and shell light-theme flags.",
      }),
      field({
        key: "smallIcons",
        label: "Small taskbar buttons",
        type: "boolean",
        default: false,
        description: "Writes TaskbarSmallIcons for the current user.",
      }),
      field({
        key: "taskbarAnimations",
        label: "Taskbar animations",
        type: "boolean",
        default: true,
        description: "Writes TaskbarAnimations for the current user.",
      }),
      field({
        key: "windowAnimation",
        label: "Window minimise/maximise animation",
        type: "select",
        default: "1",
        options: [
          { value: "1", label: "Animate" },
          { value: "0", label: "No animation" },
        ],
        description: "Writes the per-user MinAnimate preference.",
      }),
      field({ key: "accent", label: "Preview accent", type: "color", default: "#8FB8FF" }),
    ],
    effects: {
      restartExplorer: true,
      registry: [
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "AppsUseLightTheme",
          kind: "dword",
          configKey: "appearance",
          description: "Switches apps between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "SystemUsesLightTheme",
          kind: "dword",
          configKey: "appearance",
          description: "Switches the Windows shell between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarSmallIcons",
          kind: "dword",
          configKey: "smallIcons",
          description: "Switches the per-user taskbar between small and normal buttons.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarAnimations",
          kind: "dword",
          configKey: "taskbarAnimations",
          description: "Turns taskbar button animations on or off.",
        },
        {
          key: "Control Panel\\Desktop\\WindowMetrics",
          value: "MinAnimate",
          kind: "string",
          configKey: "windowAnimation",
          description: "Turns the minimise and maximise animation on or off.",
        },
      ],
    },
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "macOS 27 Golden Gate SkinPack" },
        {
          type: "text",
          value: "A macOS-inspired preset built from Windows settings, not a shell replacement.",
        },
        {
          type: "list",
          label: "Reversible Windows effects",
          value: "App and shell light/dark theme|Taskbar button size|Taskbar animations|Window motion",
        },
        { type: "badge", label: "Skin pack · Windows 10/11" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-12-07T09:00:00Z",
        changelog:
          "First release: macOS-inspired light/dark theme, taskbar and window-motion preset. Uses only allowlisted HKCU effects.",
      },
    ],
    shots: [
      ["Golden Gate light theme", "#8fb8ff"],
      ["Golden Gate dark theme", "#5b6c8f"],
      ["Taskbar and motion preset", "#e8d48b"],
    ],
  },
  {
    id: "lucent.aurora-drift-skinpack",
    name: "Aurora Drift SkinPack",
    description:
      "A dark aurora-inspired palette preset for Windows 10 and 11: dark app/shell theme, compact taskbar buttons, taskbar animations off and reduced window motion. Reversible through Lucent's HKCU effects.",
    category: "theme",
    permissions: ["system:registry-hkcu"],
    tags: ["aurora", "skin", "theme", "dark", "windows-10", "windows-11"],
    featured: false,
    downloads: 9360,
    rating: 4.4,
    config: [
      field({
        key: "appearance",
        label: "Appearance",
        type: "select",
        default: "0",
        options: [
          { value: "0", label: "Dark" },
          { value: "1", label: "Light" },
        ],
        description: "Writes the per-user app and shell light-theme flags.",
      }),
      field({
        key: "smallIcons",
        label: "Small taskbar buttons",
        type: "boolean",
        default: true,
        description: "Writes TaskbarSmallIcons for the current user.",
      }),
      field({
        key: "taskbarAnimations",
        label: "Taskbar animations",
        type: "boolean",
        default: false,
        description: "Writes TaskbarAnimations for the current user.",
      }),
      field({
        key: "windowAnimation",
        label: "Window minimise/maximise animation",
        type: "select",
        default: "0",
        options: [
          { value: "0", label: "No animation" },
          { value: "1", label: "Animate" },
        ],
        description: "Writes the per-user MinAnimate preference.",
      }),
      field({ key: "accent", label: "Preview accent", type: "color", default: "#7BE0D1" }),
    ],
    effects: {
      restartExplorer: true,
      registry: [
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "AppsUseLightTheme",
          kind: "dword",
          configKey: "appearance",
          description: "Switches apps between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "SystemUsesLightTheme",
          kind: "dword",
          configKey: "appearance",
          description: "Switches the Windows shell between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarSmallIcons",
          kind: "dword",
          configKey: "smallIcons",
          description: "Switches the per-user taskbar between small and normal buttons.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarAnimations",
          kind: "dword",
          configKey: "taskbarAnimations",
          description: "Turns taskbar button animations on or off.",
        },
        {
          key: "Control Panel\\Desktop\\WindowMetrics",
          value: "MinAnimate",
          kind: "string",
          configKey: "windowAnimation",
          description: "Turns the minimise and maximise animation on or off.",
        },
      ],
    },
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "Aurora Drift SkinPack" },
        { type: "text", value: "Cool dark surfaces with a teal edge and quieter motion." },
        {
          type: "list",
          label: "Reversible Windows effects",
          value: "Dark app and shell theme|Small taskbar buttons|Taskbar animations off|Window motion off",
        },
        { type: "badge", label: "Skin pack · Windows 10/11" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-12-07T09:10:00Z",
        changelog:
          "First release: dark aurora palette with compact taskbar and reduced motion, applied through allowlisted HKCU effects.",
      },
    ],
    shots: [
      ["Aurora dark surface", "#7be0d1"],
      ["Taskbar preset", "#3f7f8a"],
    ],
  },
  {
    id: "lucent.solar-flare-skinpack",
    name: "Solar Flare SkinPack",
    description:
      "A warm light-theme preset for Windows 10 and 11: light app/shell theme, normal taskbar buttons, animated taskbar and windows, and ClearType font smoothing. Reversible through Lucent's HKCU effects.",
    category: "theme",
    permissions: ["system:registry-hkcu"],
    tags: ["solar", "flare", "skin", "theme", "light", "windows-10", "windows-11"],
    featured: false,
    downloads: 7140,
    rating: 4.3,
    config: [
      field({
        key: "appearance",
        label: "Appearance",
        type: "select",
        default: "1",
        options: [
          { value: "1", label: "Light" },
          { value: "0", label: "Dark" },
        ],
        description: "Writes the per-user app and shell light-theme flags.",
      }),
      field({
        key: "smallIcons",
        label: "Small taskbar buttons",
        type: "boolean",
        default: false,
        description: "Writes TaskbarSmallIcons for the current user.",
      }),
      field({
        key: "taskbarAnimations",
        label: "Taskbar animations",
        type: "boolean",
        default: true,
        description: "Writes TaskbarAnimations for the current user.",
      }),
      field({
        key: "windowAnimation",
        label: "Window minimise/maximise animation",
        type: "select",
        default: "1",
        options: [
          { value: "1", label: "Animate" },
          { value: "0", label: "No animation" },
        ],
        description: "Writes the per-user MinAnimate preference.",
      }),
      field({
        key: "fontSmoothing",
        label: "Font smoothing",
        type: "select",
        default: "2",
        options: [
          { value: "2", label: "ClearType" },
          { value: "1", label: "Standard" },
          { value: "0", label: "Off" },
        ],
        description: "Writes the per-user FontSmoothing preference.",
      }),
      field({ key: "accent", label: "Preview accent", type: "color", default: "#F2B36B" }),
    ],
    effects: {
      restartExplorer: true,
      registry: [
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "AppsUseLightTheme",
          kind: "dword",
          configKey: "appearance",
          description: "Switches apps between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
          value: "SystemUsesLightTheme",
          kind: "dword",
          configKey: "appearance",
          description: "Switches the Windows shell between the light and dark theme.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarSmallIcons",
          kind: "dword",
          configKey: "smallIcons",
          description: "Switches the per-user taskbar between small and normal buttons.",
        },
        {
          key: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
          value: "TaskbarAnimations",
          kind: "dword",
          configKey: "taskbarAnimations",
          description: "Turns taskbar button animations on or off.",
        },
        {
          key: "Control Panel\\Desktop\\WindowMetrics",
          value: "MinAnimate",
          kind: "string",
          configKey: "windowAnimation",
          description: "Turns the minimise and maximise animation on or off.",
        },
        {
          key: "Control Panel\\Desktop",
          value: "FontSmoothing",
          kind: "string",
          configKey: "fontSmoothing",
          description: "Selects the per-user font smoothing mode.",
        },
      ],
    },
    ui: {
      layout: "stack",
      elements: [
        { type: "heading", value: "Solar Flare SkinPack" },
        { type: "text", value: "Warm light surfaces with animated window transitions." },
        {
          type: "list",
          label: "Reversible Windows effects",
          value: "Light app and shell theme|Normal taskbar buttons|Taskbar animations on|Window motion on|ClearType",
        },
        { type: "badge", label: "Skin pack · Windows 10/11" },
      ],
    },
    releases: [
      {
        version: "1.0.0",
        publishedAt: "2026-12-07T09:20:00Z",
        changelog:
          "First release: warm light palette with animated windows and ClearType, applied through allowlisted HKCU effects.",
      },
    ],
    shots: [
      ["Solar light surface", "#f2b36b"],
      ["ClearType preset", "#ffd9a8"],
    ],
  },
  {
    id: "lucent.native.taskbar-lab",
    name: "Taskbar Lab (Native)",
    description:
      "Experimental native taskbar composition module. Browse-only in this build: native plugins are installable from a local folder and no injector is shipped.",
    category: "taskbar",
    type: "native",
    permissions: ["native:process-target"],
    tags: ["native", "taskbar", "experimental"],
    featured: false,
    downloads: 3120,
    rating: 3.9,
    entryPoint: "taskbar-lab.dll",
    native: {
      targets: [{ executable: "explorer.exe", architecture: "x64", optional: false }],
      requiresElevation: false,
      apiVersion: "1",
      description:
        "An explicit explorer.exe target. Protected processes and wildcard targets are rejected.",
    },
    config: [
      field({
        key: "density",
        label: "Density",
        type: "select",
        default: "compact",
        options: [
          { value: "compact", label: "Compact" },
          { value: "regular", label: "Regular" },
        ],
      }),
    ],
    releases: [],
    shots: [["Native taskbar concept", "#8fb8ff"]],
    notice:
      "Native modules run privileged code. This repository intentionally ships no DLL, signer or injector for native plugins.",
  },
  {
    id: "lucent.native.start-tuner",
    name: "Start Tuner (Native)",
    description:
      "Prototype Start menu layout helper with explicit targets only. Browse-only: no native runtime is included in this build.",
    category: "start-menu",
    type: "native",
    permissions: ["native:process-target", "native:registry-hkcu"],
    tags: ["native", "start", "prototype"],
    featured: false,
    downloads: 2210,
    rating: 3.6,
    entryPoint: "start-tuner.dll",
    native: {
      targets: [
        { executable: "StartMenuExperienceHost.exe", architecture: "x64", optional: false },
      ],
      requiresElevation: false,
      apiVersion: "1",
      description:
        "Targets the Start menu host explicitly. The plugin is disabled because no runtime is shipped.",
    },
    releases: [],
    shots: [["Start Tuner concept", "#e8d48b"]],
    notice:
      "Native modules run privileged code. This repository intentionally ships no DLL, signer or injector for native plugins.",
  },
];

/* ------------------------------------------------------------------ */
/* Build packages + index                                             */
/* ------------------------------------------------------------------ */

rmSync(packagesDir, { recursive: true, force: true });
mkdirSync(packagesDir, { recursive: true });

const bundledEntries = [];
const entries = [];

for (const plugin of plugins) {
  if (plugin.releases.length === 0) {
    const manifest = makeManifest(
      plugin,
      "0.1.0",
      plugin.notice ?? "Native plugin metadata. No runtime is shipped.",
    );
    entries.push({
      manifest,
      versions: [],
      featured: plugin.featured,
      downloads: plugin.downloads,
      rating: plugin.rating,
      changelog: plugin.notice,
    });
    continue;
  }

  const versions = [];

  for (const release of plugin.releases) {
    const manifest = makeManifest(plugin, release.version, release.changelog);
    const files =
      manifest.type === "frontend"
        ? [{ path: manifest.entryPoint, content: JSON.stringify(plugin.ui, null, 2) }]
        : [];
    const packageDocument = {
      packageFormat: 1,
      manifest,
      files,
      notes: release.notes ?? null,
    };
    const bytes = Buffer.from(`${JSON.stringify(packageDocument, null, 2)}\n`, "utf8");
    const digest = sha256(bytes);
    const fileName = `${plugin.id}-${release.version}.json`;
    writeFileSync(join(packagesDir, fileName), bytes);

    versions.push({
      version: release.version,
      url: `${REPO_RAW}/packages/${fileName}`,
      sha256: digestHex(bytes),
      signature: signDigest(digest),
      keyId: KEY_ID,
      size: bytes.length,
      publishedAt: release.publishedAt,
      minAppVersion: "0.1.0",
    });

    bundledEntries.push({
      id: plugin.id,
      version: release.version,
      file: `catalogue/packages/${fileName}`,
    });
  }

  const latest = [...versions].sort((a, b) =>
    compareVersions(b.version, a.version),
  )[0];
  const latestManifest = JSON.parse(
    readFileSync(join(packagesDir, `${plugin.id}-${latest.version}.json`), "utf8"),
  ).manifest;
  const latestRelease = plugin.releases.find(
    (release) => release.version === latest.version,
  );

  entries.push({
    manifest: latestManifest,
    versions,
    featured: plugin.featured,
    downloads: plugin.downloads,
    rating: plugin.rating,
    changelog: latestRelease.changelog,
  });
}

const catalogue = {
  schemaVersion: 1,
  name: "Lucent Plugin Catalogue",
  generatedAt: GENERATED_AT,
  notices: [
    "Frontend plugins are declarative data rendered by Lucent. They do not execute JavaScript.",
    "Native plugins are browse-only here: install one from a local folder to inspect it. This build ships no injector.",
    "Package hashes and Ed25519 signatures are verified before installation.",
    "The demo signing key is development-only and must be replaced before any public distribution.",
  ],
  plugins: entries,
};

writeFileSync(
  join(here, "index.json"),
  `${JSON.stringify(catalogue, null, 2)}\n`,
  "utf8",
);

/* ------------------------------------------------------------------ */
/* Generate Rust payload map, trust anchor and key reference          */
/* ------------------------------------------------------------------ */

const matchArms = bundledEntries
  .map(
    (entry) =>
      `        (${JSON.stringify(entry.id)}, ${JSON.stringify(entry.version)}) => Some(include_str!("../../../${entry.file}")),`,
  )
  .join("\n");

const bundledRust = `//! Offline package payloads embedded at build time.
//!
//! GENERATED by \`catalogue/build-catalogue.mjs\`. Do not edit by hand. Each
//! payload is the exact byte sequence whose SHA-256 and Ed25519 signature are
//! published in \`catalogue/index.json\`. Bundled copies are used when the
//! GitHub-hosted package cannot be reached, and the hash is verified either way.

#[rustfmt::skip]
pub fn package(id: &str, version: &str) -> Option<&'static str> {
    match (id, version) {
${matchArms}
        _ => None,
    }
}
`;

writeFileSync(
  join(repoRoot, "src-tauri", "src", "plugins", "bundled_packages.rs"),
  bundledRust,
  "utf8",
);

const trustedKeysRust = `//! Built-in package signing trust anchors.
//!
//! GENERATED by \`catalogue/build-catalogue.mjs\`. The demo catalogue in this
//! repository is signed by the Lucent Labs development key. The matching
//! private key is not shipped in the application and is ignored by git; real
//! publishers must publish their own key and have users trust its fingerprint
//! out of band. Additional keys can be added in
//! \`<plugin root>/trusted-keys.json\` after reviewing the fingerprint.

use super::types::TrustedKey;

pub const BUILT_IN_TRUSTED_KEYS: &[(&str, &str, &str)] = &[(
    ${JSON.stringify(KEY_ID)},
    ${JSON.stringify(KEY_NAME)},
    ${JSON.stringify(publicKeyHex)},
)];

pub fn built_in_keys() -> Vec<TrustedKey> {
    BUILT_IN_TRUSTED_KEYS
        .iter()
        .map(|(key_id, name, public_key)| TrustedKey {
            key_id: (*key_id).into(),
            name: (*name).into(),
            public_key: (*public_key).into(),
        })
        .collect()
}
`;

writeFileSync(
  join(repoRoot, "src-tauri", "src", "plugins", "trusted_keys.rs"),
  trustedKeysRust,
  "utf8",
);

writeFileSync(
  join(here, "trusted-keys.json"),
  `${JSON.stringify(
    {
      keys: [{ keyId: KEY_ID, name: KEY_NAME, publicKey: publicKeyHex }],
    },
    null,
    2,
  )}\n`,
  "utf8",
);

console.log(
  `catalogue: ${catalogue.plugins.length} entries, ${bundledEntries.length} signed packages`,
);
console.log(`public key: ${publicKeyHex}`);
console.log(`private key (git-ignored): ${privateKeyPath}`);

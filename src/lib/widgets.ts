import type { AppConfig, ThemePreset, WidgetDefinition, WidgetKind } from "../types";

/**
 * Wireframe for the very first paint (only used before the Rust backend
 * responds). All persisted defaults are owned by the backend.
 */
export const widgetCatalog: WidgetDefinition[] = [
  {
    kind: "clock",
    name: "Tempo",
    tagline: "A quiet point in time",
    description:
      "Large-format clock with optional seconds, date and three typographic treatments.",
    defaultWidth: 380,
    defaultHeight: 200,
    minWidth: 220,
    minHeight: 120,
    category: "time",
    defaultSettings: {
      hour24: true,
      showSeconds: false,
      showDate: true,
      style: "editorial",
      dateStyle: "long",
    },
  },
  {
    kind: "system",
    name: "Vitals",
    tagline: "The pulse of your machine",
    description:
      "Shared, native telemetry for CPU, memory, GPU, network and storage. Sampled once for every widget.",
    defaultWidth: 300,
    defaultHeight: 300,
    minWidth: 240,
    minHeight: 200,
    category: "system",
    defaultSettings: {
      showCpu: true,
      showRam: true,
      showGpu: true,
      showNetwork: true,
      showDisk: true,
      showTemp: false,
    },
  },
  {
    kind: "media",
    name: "Resonance",
    tagline: "Now playing, without the noise",
    description:
      "Reads Windows Global System Media Transport Controls. Artwork, seek state and transport controls.",
    defaultWidth: 400,
    defaultHeight: 170,
    minWidth: 300,
    minHeight: 110,
    category: "media",
    defaultSettings: { showArtwork: true, showProgress: true },
  },
  {
    kind: "weather",
    name: "Atmos",
    tagline: "The sky, at a glance",
    description:
      "Open-Meteo conditions with a short forecast. Requests are cached for 15 minutes and only made when configured.",
    defaultWidth: 320,
    defaultHeight: 260,
    minWidth: 240,
    minHeight: 160,
    category: "ambient",
    defaultSettings: { units: "metric", forecast: true, days: 4, location: null },
  },
  {
    kind: "calendar",
    name: "Almanac",
    tagline: "A minimal month",
    description:
      "A crisp month grid with today clearly marked. Week start is configurable.",
    defaultWidth: 340,
    defaultHeight: 340,
    minWidth: 260,
    minHeight: 260,
    category: "time",
    defaultSettings: { weekStartsMonday: true },
  },
  {
    kind: "launcher",
    name: "Dock",
    tagline: "Your apps, one gesture away",
    description:
      "Pinned Windows Start Menu applications with search, grouping and launch support.",
    defaultWidth: 420,
    defaultHeight: 180,
    minWidth: 300,
    minHeight: 140,
    category: "utility",
    defaultSettings: { shortcutIds: [], columns: 5, showSearch: true, group: "All" },
  },
  {
    kind: "quick",
    name: "Switches",
    tagline: "Small controls, real effects",
    description:
      "Real system volume and brightness where hardware exposes it. Native Windows settings pages for the rest.",
    defaultWidth: 300,
    defaultHeight: 260,
    minWidth: 240,
    minHeight: 200,
    category: "utility",
    defaultSettings: {
      showVolume: true,
      showBrightness: true,
      showLinks: true,
      links: ["network", "bluetooth", "power", "display"],
    },
  },
];

export const widgetDefinition = (kind: WidgetKind): WidgetDefinition =>
  kind === "plugin"
    ? {
        kind: "plugin",
        name: "Plugin widget",
        tagline: "A declarative surface",
        description: "A view supplied as validated plugin data and rendered by Lucent.",
        defaultWidth: 360,
        defaultHeight: 240,
        minWidth: 220,
        minHeight: 120,
        category: "utility",
        defaultSettings: {},
      }
    : widgetCatalog.find((w) => w.kind === kind) ?? widgetCatalog[0];

export const themePresets: ThemePreset[] = [
  {
    key: "lumen",
    name: "Lumen",
    tagline: "Charcoal & phosphor",
    accent: "#B6F09C",
    mode: "dark",
    opacity: 0.62,
    blur: 18,
    widgetStyle: "glass",
    fontFamily: "Segoe UI Variable",
  },
  {
    key: "ion",
    name: "Ion",
    tagline: "Cold light, deep space",
    accent: "#7CC7FF",
    mode: "dark",
    opacity: 0.56,
    blur: 22,
    widgetStyle: "glass",
    fontFamily: "Segoe UI Variable",
  },
  {
    key: "ember",
    name: "Ember",
    tagline: "Warm signal after dark",
    accent: "#FFB27A",
    mode: "dark",
    opacity: 0.58,
    blur: 14,
    widgetStyle: "glass",
    fontFamily: "Segoe UI Variable",
  },
  {
    key: "orchid",
    name: "Orchid",
    tagline: "Soft violet focus",
    accent: "#C2B0FF",
    mode: "dark",
    opacity: 0.6,
    blur: 20,
    widgetStyle: "glass",
    fontFamily: "Segoe UI Variable",
  },
  {
    key: "paper",
    name: "Paper",
    tagline: "Daylight, distilled",
    accent: "#357A5B",
    mode: "light",
    opacity: 0.82,
    blur: 10,
    widgetStyle: "solid",
    fontFamily: "Segoe UI Variable",
  },
  {
    key: "frost",
    name: "Frost",
    tagline: "Glacier glass",
    accent: "#2477A8",
    mode: "light",
    opacity: 0.68,
    blur: 24,
    widgetStyle: "glass",
    fontFamily: "Segoe UI Variable",
  },
];

export const fontOptions = [
  { label: "Segoe UI Variable", value: "Segoe UI Variable", sample: "Aa" },
  { label: "Bahnschrift", value: "Bahnschrift", sample: "Aa" },
  { label: "Cascadia Mono", value: "Cascadia Mono", sample: "Aa" },
  { label: "Consolas", value: "Consolas", sample: "Aa" },
  { label: "Georgia", value: "Georgia", sample: "Aa" },
  { label: "Segoe UI", value: "Segoe UI", sample: "Aa" },
];

const makeWidget = (
  kind: WidgetKind,
  overrides: Partial<AppConfig["widgets"][number]> = {},
): AppConfig["widgets"][number] => {
  const def = widgetDefinition(kind);
  const defaults = {
    clock: { x: 72, y: 64 },
    system: { x: 72, y: 276 },
    media: { x: 72, y: 620 },
    weather: { x: 1300, y: 64 },
    calendar: { x: 1300, y: 324 },
    launcher: { x: 72, y: 620 },
    quick: { x: 1300, y: 64 },
    plugin: { x: 480, y: 64 },
  }[kind];
  return {
    id: `${kind}-1`,
    kind,
    name: def.name,
    enabled: false,
    monitor: 0,
    x: defaults.x,
    y: defaults.y,
    width: def.defaultWidth,
    height: def.defaultHeight,
    desktopLevel: true,
    alwaysOnTop: false,
    clickThrough: false,
    opacity: 1,
    settings: { ...def.defaultSettings },
    ...overrides,
  };
};

export const fallbackConfig: AppConfig = {
  version: 1,
  theme: {
    mode: "dark",
    accent: "#B6F09C",
    opacity: 0.62,
    blur: 18,
    borderOpacity: 0.14,
    radius: 22,
    fontFamily: "Segoe UI Variable",
    fontScale: 1,
    widgetStyle: "glass",
    preset: "lumen",
  },
  settings: {
    startWithWindows: true,
    startMinimized: false,
    runInBackground: true,
    showTrayIcon: true,
    animations: true,
    motionPreset: "smooth",
    motionSpeed: 1,
    dockEnabled: false,
    performanceMode: "balanced",
    batteryFriendly: false,
    confirmQuit: false,
  },
  wallpaper: {
    videoPath: null,
    savedVideos: [],
    enabled: false,
    paused: false,
    restoreOnStartup: true,
  },
  folderBackgrounds: {},
  widgets: [
    makeWidget("clock", { enabled: true }),
    makeWidget("system"),
    makeWidget("media"),
    makeWidget("weather"),
    makeWidget("calendar"),
    makeWidget("launcher"),
    makeWidget("quick"),
  ],
  layouts: [],
  activeLayout: null,
  weather: null,
  shortcuts: [],
  recentThemes: ["lumen"],
  customThemes: [],
  firstRun: true,
};

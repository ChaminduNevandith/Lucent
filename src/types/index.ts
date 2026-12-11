/**
 * Shared domain types. These mirror the serde models in `src-tauri/src/models`.
 * Keep the two in sync — the backend is the source of truth for persisted state.
 */

export type ThemeMode = "dark" | "light";
export type PerformanceMode = "performance" | "balanced" | "visual" | "work" | "gaming";
export type WidgetStyle = "glass" | "solid" | "outline";
export type GlassTreatment = "clear" | "tinted" | "solid";
export type MotionPreset = "off" | "subtle" | "smooth" | "snappy";
export type TaskbarAlignment = "left" | "center";
export type TaskbarSearchMode = "hidden" | "icon" | "box";

export interface WindowsCustomization {
  taskbarAlignment: TaskbarAlignment;
  taskbarAutoHide: boolean;
  taskbarSearch: TaskbarSearchMode;
  taskbarWidgets: boolean;
  taskbarChat: boolean;
  taskbarTaskView: boolean;
  startRecommendations: boolean;
  startRecentApps: boolean;
  transparency: boolean;
  animations: boolean;
  darkMode: boolean;
}

export interface WindowsApplyResult {
  settings: WindowsCustomization;
  /** Values Windows refused to change (usually policy-protected). */
  errors: string[];
}
export type WidgetKind =
  | "clock"
  | "weekday"
  | "macdock"
  | "system"
  | "media"
  | "weather"
  | "calendar"
  | "launcher"
  | "quick"
  | "plugin";

export interface ThemeConfig {
  mode: ThemeMode;
  accent: string;
  /** Panel opacity for widgets / glass surfaces, 0.2 – 1 */
  opacity: number;
  /** Backdrop blur in px, 0 – 24 */
  blur: number;
  /** Border strength, 0 – 1 */
  borderOpacity: number;
  /** Corner radius in px, 8 – 36 */
  radius: number;
  fontFamily: string;
  /** Root font scale, 0.85 – 1.2 */
  fontScale: number;
  widgetStyle: WidgetStyle;
  /** Glass material treatment for Liquid Glass and glass surfaces */
  glassTreatment?: GlassTreatment;
  /** Last applied curated preset key */
  preset: string;
}

export interface SettingsConfig {
  startWithWindows: boolean;
  startMinimized: boolean;
  runInBackground: boolean;
  showTrayIcon: boolean;
  animations: boolean;
  motionPreset: MotionPreset;
  motionSpeed: number;
  dockEnabled: boolean;
  performanceMode: PerformanceMode;
  batteryFriendly: boolean;
  confirmQuit: boolean;
}

export interface WeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
}

export interface Shortcut {
  id: string;
  name: string;
  path: string;
  group: string;
  /** Optional emoji / glyph selected by the user; falls back to a monogram. */
  icon?: string;
}

export interface WidgetInstance {
  id: string;
  kind: WidgetKind;
  pluginId?: string | null;
  name: string;
  enabled: boolean;
  /** Zero-based index into the monitor list returned by `get_monitors`. */
  monitor: number;
  /** Logical position relative to the monitor origin. */
  x: number;
  y: number;
  width: number;
  height: number;
  desktopLevel: boolean;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  opacity: number;
  settings: Record<string, unknown>;
}

export interface Layout {
  id: string;
  name: string;
  createdAt: string;
  widgets: WidgetInstance[];
}

export interface AppConfig {
  version: number;
  theme: ThemeConfig;
  settings: SettingsConfig;
  wallpaper: WallpaperConfig;
  folderBackgrounds: Record<string, string>;
  widgets: WidgetInstance[];
  layouts: Layout[];
  activeLayout: string | null;
  weather: WeatherLocation | null;
  shortcuts: Shortcut[];
  recentThemes: string[];
  customThemes: ThemePreset[];
  firstRun: boolean;
}

export interface FileBrowserEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number | null;
}

export interface FileBrowserDirectory {
  path: string;
  parentPath: string | null;
  entries: FileBrowserEntry[];
}

export interface WallpaperConfig {
  videoPath: string | null;
  savedVideos: string[];
  enabled: boolean;
  paused: boolean;
  restoreOnStartup: boolean;
}

export interface MonitorInfo {
  index: number;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export interface Metrics {
  timestamp: number;
  cpu: number;
  ramUsed: number;
  ramTotal: number;
  ramPercent: number;
  gpu: number | null;
  cpuTemp: number | null;
  gpuTemp: number | null;
  downloadBps: number;
  uploadBps: number;
  diskUsed: number;
  diskTotal: number;
  uptimeSecs: number;
  intervalMs: number;
}

export type PlaybackStatus = "playing" | "paused" | "stopped" | "none";

export interface MediaInfo {
  available: boolean;
  title: string | null;
  artist: string | null;
  album: string | null;
  status: PlaybackStatus;
  artwork: string | null;
  appId: string | null;
  positionMs: number | null;
  durationMs: number | null;
}

export interface WeatherCurrent {
  temperature: number;
  apparent: number;
  humidity: number;
  wind: number;
  code: number;
  description: string;
  isDay: boolean;
}

export interface WeatherDay {
  date: string;
  code: number;
  description: string;
  min: number;
  max: number;
  precipitation: number;
}

export interface WeatherReport {
  location: string;
  units: "metric" | "imperial";
  current: WeatherCurrent;
  daily: WeatherDay[];
  fetchedAt: number;
  stale: boolean;
}

export interface GeoResult {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

export interface AppEntry {
  id: string;
  name: string;
  path: string;
  group: string;
  icon?: string | null;
}

export interface CustomFont {
  id: string;
  name: string;
  dataUrl: string;
}

export interface VolumeInfo {
  volume: number;
  muted: boolean;
  available: boolean;
}

export interface BrightnessInfo {
  brightness: number;
  available: boolean;
}

export interface AppInfo {
  version: string;
  configPath: string;
  logPath: string;
  build: string;
}

export interface WidgetDefinition {
  kind: WidgetKind;
  name: string;
  tagline: string;
  description: string;
  defaultWidth: number;
  defaultHeight: number;
  minWidth: number;
  minHeight: number;
  defaultSettings: Record<string, unknown>;
  category: "time" | "system" | "media" | "ambient" | "utility";
}

export interface ThemePreset {
  key: string;
  name: string;
  tagline: string;
  accent: string;
  mode: ThemeMode;
  opacity: number;
  blur: number;
  widgetStyle: WidgetStyle;
  glassTreatment?: GlassTreatment;
  fontFamily?: string;
}

/* -------------------------------------------------------------------------- */
/* Plugin platform                                                            */
/* -------------------------------------------------------------------------- */

export type PluginCategory =
  | "desktop-widget"
  | "theme"
  | "taskbar"
  | "file-explorer"
  | "window-appearance"
  | "window-animation"
  | "start-menu"
  | "system-monitor";

export type PluginType = "frontend" | "native";

export type PluginStatus =
  | "ready"
  | "disabled"
  | "incompatible"
  | "missing-dependency"
  | "error"
  | "native-runtime-unavailable";

export type ConfigFieldType =
  | "string"
  | "number"
  | "boolean"
  | "select"
  | "color"
  | "textarea"
  | "path";

export type HistoryAction =
  | "install"
  | "update"
  | "uninstall"
  | "enable"
  | "disable"
  | "configure"
  | "rollback"
  | "repair"
  | "verify";

export type SnapshotKind = "package" | "settings";

export interface PluginCompatibility {
  windows: string[];
  minBuild?: number | null;
  maxBuild?: number | null;
  architectures: string[];
}

export interface PluginDependency {
  id: string;
  version: string;
  optional: boolean;
}

export interface PluginConfigOption {
  value: string;
  label: string;
}

export interface PluginConfigField {
  key: string;
  label: string;
  type: ConfigFieldType;
  default?: unknown;
  description?: string | null;
  options?: PluginConfigOption[];
  min?: number | null;
  max?: number | null;
  step?: number | null;
  placeholder?: string | null;
}

export interface PluginScreenshot {
  title: string;
  url?: string | null;
  accent?: string | null;
}

export type PluginUiElementType =
  | "heading"
  | "text"
  | "metric"
  | "clock"
  | "progress"
  | "divider"
  | "badge"
  | "list";

export interface PluginUiElement {
  type: PluginUiElementType;
  label?: string | null;
  value?: string | null;
  source?: string | null;
  format?: string | null;
  max?: number | null;
  icon?: string | null;
}

export interface PluginUi {
  layout?: "stack" | "row" | "grid" | null;
  elements: PluginUiElement[];
}

export interface NativeTarget {
  executable: string;
  architecture: string;
  optional: boolean;
}

export interface NativeSpec {
  targets: NativeTarget[];
  requiresElevation: boolean;
  apiVersion?: string | null;
  description?: string | null;
}

export type RegValueKind = "dword" | "string";

export interface RegistryEffect {
  key: string;
  value: string;
  kind: RegValueKind;
  data?: unknown;
  configKey?: string | null;
  description?: string | null;
}

export interface PluginEffects {
  restartExplorer: boolean;
  registry: RegistryEffect[];
}

export interface EffectState {
  applied: boolean;
  count: number;
  restartExplorer: boolean;
}

export interface PluginManifest {
  schemaVersion: number;
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  homepage?: string | null;
  license?: string | null;
  category: PluginCategory;
  type: PluginType;
  compatibility: PluginCompatibility;
  permissions: string[];
  dependencies: PluginDependency[];
  config: PluginConfigField[];
  entryPoint: string;
  ui?: PluginUi | null;
  native?: NativeSpec | null;
  effects?: PluginEffects | null;
  screenshots: PluginScreenshot[];
  changelog?: string | null;
  tags: string[];
}

export interface SignatureInfo {
  algorithm: string;
  keyId: string;
  value: string;
}

export interface PluginSnapshotView {
  id: string;
  pluginId: string;
  kind: SnapshotKind;
  createdAt: string;
  reason: string;
  version: string;
}

export interface AvailableUpdate {
  version: string;
  size?: number | null;
  publishedAt?: string | null;
  changelog?: string | null;
}

export interface InstalledPluginView {
  manifest: PluginManifest;
  enabled: boolean;
  settings: Record<string, unknown>;
  installedAt: string;
  updatedAt: string;
  source: string;
  sourceUrl?: string | null;
  packageSha256: string;
  signature?: SignatureInfo | null;
  verified: boolean;
  status: PluginStatus;
  statusDetail?: string | null;
  previousVersion?: string | null;
  update?: AvailableUpdate | null;
  snapshots: PluginSnapshotView[];
  nativePreflight?: NativePreflightReport | null;
  ui?: PluginUi | null;
  effectsState?: EffectState | null;
}

export interface PluginCatalogueVersion {
  version: string;
  url: string;
  sha256: string;
  signature?: string | null;
  keyId?: string | null;
  size?: number | null;
  publishedAt?: string | null;
  minAppVersion?: string | null;
}

export interface PluginCatalogueEntry {
  manifest: PluginManifest;
  versions: PluginCatalogueVersion[];
  featured: boolean;
  downloads?: number | null;
  rating?: number | null;
  changelog?: string | null;
}

export interface PluginCatalogue {
  schemaVersion: number;
  name: string;
  generatedAt: string;
  notices: string[];
  plugins: PluginCatalogueEntry[];
}

export interface PluginHistoryEntry {
  id: string;
  pluginId: string;
  pluginName: string;
  action: HistoryAction;
  version: string;
  at: string;
  success: boolean;
  detail?: string | null;
}

export interface WindowsInfo {
  version: string;
  build: number;
  ubr: number;
  displayVersion: string;
  productName: string;
  architecture: string;
}

export interface NativeRuntimeInfo {
  consented: boolean;
  runtimeAvailable: boolean;
  injectionSupported: boolean;
  detail: string;
  policy: string;
}

export interface NativeTargetReport {
  executable: string;
  architecture: string;
  runningPid?: number | null;
  allowed: boolean;
  reason: string;
}

export interface NativePreflightReport {
  pluginId: string;
  manifestArchitecture: string;
  moduleArchitecture?: string | null;
  moduleSha256?: string | null;
  runtimeAvailable: boolean;
  readyForInjection: boolean;
  targets: NativeTargetReport[];
  blockers: string[];
  warnings: string[];
}

export interface TrustedKeyView {
  keyId: string;
  name: string;
  builtIn: boolean;
}

export interface PluginSnapshotState {
  installed: InstalledPluginView[];
  catalogue: PluginCatalogue;
  catalogueSource: string;
  catalogueFetchedAt?: string | null;
  catalogueError?: string | null;
  windows: WindowsInfo;
  nativeRuntime: NativeRuntimeInfo;
  updatesAvailable: number;
  history: PluginHistoryEntry[];
  allowUnsigned: boolean;
  trustedKeys: TrustedKeyView[];
  pluginRoot: string;
}

export interface PluginRuntimeData {
  pluginId: string;
  generatedAt: string;
  values: Record<string, unknown>;
}

export interface InstallResult {
  state: PluginSnapshotState;
  installed: string[];
  warnings: string[];
}

export interface PluginValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  manifest?: PluginManifest | null;
  packageSha256?: string | null;
  packageBytes: number;
  signature?: SignatureInfo | null;
  signatureValid?: boolean | null;
  compatibility?: string | null;
  dependencyIssues: string[];
}

export type PageId =
  | "dashboard"
  | "widgets"
  | "marketplace"
  | "appearance"
  | "windows"
  | "wallpaper"
  | "layouts"
  | "settings";

/**
 * Shared domain types. These mirror the serde models in `src-tauri/src/models`.
 * Keep the two in sync — the backend is the source of truth for persisted state.
 */

export type ThemeMode = "dark" | "light";
export type PerformanceMode = "performance" | "balanced" | "visual" | "work" | "gaming";
export type WidgetStyle = "glass" | "solid" | "outline";
export type WidgetKind =
  | "clock"
  | "system"
  | "media"
  | "weather"
  | "calendar"
  | "launcher"
  | "quick";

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
  /** Last applied curated preset key */
  preset: string;
}

export interface SettingsConfig {
  startWithWindows: boolean;
  startMinimized: boolean;
  runInBackground: boolean;
  showTrayIcon: boolean;
  animations: boolean;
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
  widgets: WidgetInstance[];
  layouts: Layout[];
  activeLayout: string | null;
  weather: WeatherLocation | null;
  shortcuts: Shortcut[];
  recentThemes: string[];
  customThemes: ThemePreset[];
  firstRun: boolean;
}

export interface WallpaperConfig {
  videoPath: string | null;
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
  fontFamily?: string;
}

export type PageId = "dashboard" | "widgets" | "appearance" | "wallpaper" | "layouts" | "settings";

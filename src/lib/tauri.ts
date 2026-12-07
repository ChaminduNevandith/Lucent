import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error("Lucent backend is not available in a browser preview.");
  }
  return invoke<T>(command, args);
}

export async function on<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<T>(event, (e) => handler(e.payload));
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}

export const commands = {
  getConfig: () => call<import("../types").AppConfig>("get_config"),
  saveConfig: (config: import("../types").AppConfig) =>
    call<import("../types").AppConfig>("save_config", { config }),
  resetConfig: () => call<import("../types").AppConfig>("reset_config"),
  getMonitors: () => call<import("../types").MonitorInfo[]>("get_monitors"),
  openMain: () => call<void>("open_main_window"),
  hideMain: () => call<void>("hide_main_window"),
  quit: () => call<void>("quit_app"),
  setAutostart: (enabled: boolean) =>
    call<boolean>("set_start_with_windows", { enabled }),
  getAutostart: () => call<boolean>("get_start_with_windows"),
  getWindowsCustomization: () =>
    call<import("../types").WindowsCustomization>("get_windows_customization"),
  applyWindowsCustomization: (settings: import("../types").WindowsCustomization) =>
    call<import("../types").WindowsApplyResult>("apply_windows_customization", { settings }),
  restartExplorer: () => call<void>("restart_explorer"),
  persistBounds: (label: string) => call<void>("persist_widget_bounds", { label }),
  getMetrics: () => call<import("../types").Metrics>("get_metrics"),
  subscribeMetrics: (enabled: boolean, label = "main") => call<void>("subscribe_metrics", { enabled, label }),
  getMedia: () => call<import("../types").MediaInfo>("get_media"),
  mediaAction: (action: "play_pause" | "next" | "previous") =>
    call<import("../types").MediaInfo>("media_action", { action }),
  getWeather: (widgetId: string, force = false) =>
    call<import("../types").WeatherReport>("get_weather", { widgetId, force }),
  searchLocation: (query: string) =>
    call<import("../types").GeoResult[]>("search_location", { query }),
  listApps: (refresh = false) => call<import("../types").AppEntry[]>("list_apps", { refresh }),
  listFonts: () => call<import("../types").CustomFont[]>("list_fonts"),
  importFont: (path: string) => call<import("../types").CustomFont>("import_font", { path }),
  deleteFont: (id: string) => call<void>("delete_font", { id }),
  launchApp: (path: string) => call<void>("launch_app", { path }),
  getVolume: () => call<import("../types").VolumeInfo>("get_volume"),
  setVolume: (volume: number) => call<import("../types").VolumeInfo>("set_volume", { volume }),
  setMuted: (muted: boolean) => call<import("../types").VolumeInfo>("set_muted", { muted }),
  getBrightness: () => call<import("../types").BrightnessInfo>("get_brightness"),
  setBrightness: (brightness: number) =>
    call<import("../types").BrightnessInfo>("set_brightness", { brightness }),
  openWindowsSettings: (page: string) => call<void>("open_windows_settings", { page }),
  getAppInfo: () => call<import("../types").AppInfo>("get_app_info"),
  saveLayout: (name: string) => call<import("../types").AppConfig>("save_layout", { name }),
  loadLayout: (id: string) => call<import("../types").AppConfig>("load_layout", { id }),
  deleteLayout: (id: string) => call<import("../types").AppConfig>("delete_layout", { id }),
  renameLayout: (id: string, name: string) =>
    call<import("../types").AppConfig>("rename_layout", { id, name }),
  updateLayout: (id: string, widgets: import("../types").WidgetInstance[]) =>
    call<import("../types").AppConfig>("update_layout", { id, widgets }),
  resetLayout: () => call<import("../types").AppConfig>("reset_layout"),
  applyPreset: (key: string) => call<import("../types").AppConfig>("apply_preset", { key }),
  setPerformanceMode: (mode: string) =>
    call<import("../types").AppConfig>("set_performance_mode", { mode }),
  setWidgetEnabled: (id: string, enabled: boolean) =>
    call<import("../types").AppConfig>("set_widget_enabled", { id, enabled }),
  addWidget: (kind: string) => call<import("../types").AppConfig>("add_widget", { kind }),
  addPluginWidget: (pluginId: string) =>
    call<import("../types").AppConfig>("add_plugin_widget", { pluginId }),
  removeWidget: (id: string) => call<import("../types").AppConfig>("remove_widget", { id }),
  openWidgetSettings: (id: string) => call<void>("open_widget_settings", { id }),
  setWallpaper: (path: string) =>
    call<import("../types").AppConfig>("set_wallpaper", { path }),
  removeWallpaperVideo: (path: string) =>
    call<import("../types").AppConfig>("remove_wallpaper_video", { path }),
  setWallpaperPlayback: (action: "play" | "pause" | "stop") =>
    call<import("../types").AppConfig>("set_wallpaper_playback", { action }),
  removeSavedWallpaper: (path: string) =>
    call<import("../types").AppConfig>("remove_saved_wallpaper", { path }),
  setWallpaperRestoreOnStartup: (restoreOnStartup: boolean) =>
    call<import("../types").AppConfig>("set_wallpaper_restore_on_startup", { restoreOnStartup }),
  browseDirectory: (path?: string) =>
    call<import("../types").FileBrowserDirectory>("browse_directory", { path: path ?? null }),
  setFolderBackground: (path: string, backgroundPath: string | null) =>
    call<import("../types").AppConfig>("set_folder_background", { path, backgroundPath }),
  openBrowserFile: (path: string) => call<void>("open_browser_file", { path }),
  pluginState: () => call<import("../types").PluginSnapshotState>("get_plugin_state"),
  refreshPluginCatalogue: () =>
    call<import("../types").PluginSnapshotState>("refresh_plugin_catalogue"),
  installPlugin: (id: string, version?: string) =>
    call<import("../types").InstallResult>("install_plugin", { id, version: version ?? null }),
  installLocalPlugin: (path: string, confirmUnsigned: boolean) =>
    call<import("../types").InstallResult>("install_local_plugin", { path, confirmUnsigned }),
  uninstallPlugin: (id: string, force = false) =>
    call<import("../types").PluginSnapshotState>("uninstall_plugin", { id, force }),
  setPluginEnabled: (id: string, enabled: boolean) =>
    call<import("../types").PluginSnapshotState>("set_plugin_enabled", { id, enabled }),
  savePluginSettings: (id: string, settings: Record<string, unknown>) =>
    call<import("../types").PluginSnapshotState>("save_plugin_settings", { id, settings }),
  rollbackPlugin: (id: string, snapshotId: string) =>
    call<import("../types").PluginSnapshotState>("rollback_plugin", { id, snapshotId }),
  verifyPlugin: (id: string) =>
    call<import("../types").PluginValidationReport>("verify_plugin", { id }),
  pluginNativePreflight: (id: string) =>
    call<import("../types").NativePreflightReport>("plugin_native_preflight", { id }),
  setPluginAllowUnsigned: (allow: boolean) =>
    call<import("../types").PluginSnapshotState>("set_plugin_allow_unsigned", { allow }),
  setPluginNativeConsent: (consented: boolean) =>
    call<import("../types").PluginSnapshotState>("set_plugin_native_consent", { consented }),
  pluginRuntimeData: (id: string) =>
    call<import("../types").PluginRuntimeData>("plugin_runtime_data", { id }),
};

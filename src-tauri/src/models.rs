//! Persisted configuration and IPC payloads.
//!
//! These types are the source of truth for the JSON saved on disk. The
//! TypeScript mirror lives in `src/types/index.ts`; keep the two in sync.

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    Dark,
    Light,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PerformanceMode {
    Performance,
    Balanced,
    Visual,
    Work,
    Gaming,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WidgetStyle {
    Glass,
    Solid,
    Outline,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum GlassTreatment {
    Clear,
    #[default]
    Tinted,
    Solid,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WidgetKind {
    Clock,
    Weekday,
    Macdock,
    System,
    Media,
    Weather,
    Calendar,
    Launcher,
    Quick,
    Plugin,
}

impl WidgetKind {
    pub fn all() -> [WidgetKind; 9] {
        [
            WidgetKind::Clock,
            WidgetKind::Weekday,
            WidgetKind::Macdock,
            WidgetKind::System,
            WidgetKind::Media,
            WidgetKind::Weather,
            WidgetKind::Calendar,
            WidgetKind::Launcher,
            WidgetKind::Quick,
        ]
    }

    pub fn name(self) -> &'static str {
        match self {
            WidgetKind::Clock => "Tempo",
            WidgetKind::Weekday => "Weekday",
            WidgetKind::Macdock => "Mac Dock",
            WidgetKind::System => "Vitals",
            WidgetKind::Media => "Resonance",
            WidgetKind::Weather => "Atmos",
            WidgetKind::Calendar => "Almanac",
            WidgetKind::Launcher => "Dock",
            WidgetKind::Quick => "Switches",
            WidgetKind::Plugin => "Plugin",
        }
    }

    /// default width, default height, min width, min height
    pub fn size(self) -> (u32, u32, u32, u32) {
        match self {
            WidgetKind::Clock => (380, 200, 220, 120),
            WidgetKind::Weekday => (420, 110, 240, 70),
            WidgetKind::Macdock => (560, 112, 320, 82),
            WidgetKind::System => (300, 300, 240, 200),
            WidgetKind::Media => (400, 170, 300, 110),
            WidgetKind::Weather => (320, 260, 240, 160),
            WidgetKind::Calendar => (340, 340, 260, 260),
            WidgetKind::Launcher => (460, 210, 300, 140),
            WidgetKind::Quick => (300, 260, 240, 200),
            WidgetKind::Plugin => (360, 240, 220, 120),
        }
    }

    pub fn position(self) -> (i32, i32) {
        match self {
            WidgetKind::Clock => (72, 64),
            WidgetKind::Weekday => (800, 64),
            WidgetKind::Macdock => (680, 900),
            WidgetKind::System => (72, 276),
            WidgetKind::Media => (72, 620),
            WidgetKind::Weather => (1300, 64),
            WidgetKind::Calendar => (1300, 324),
            WidgetKind::Launcher => (72, 620),
            WidgetKind::Quick => (1300, 64),
            WidgetKind::Plugin => (480, 64),
        }
    }

    pub fn default_settings(self) -> Map<String, Value> {
        let value = match self {
            WidgetKind::Clock => json!({
                "hour24": true,
                "showSeconds": false,
                "showDate": true,
                "style": "editorial",
                "dateStyle": "long"
            }),
            WidgetKind::Weekday => json!({ "dayFont": "geometric", "fontSize": 10, "letterSpacing": 0.18, "textColor": "#ffffff", "showFullDate": false, "surfaceStyle": "transparent", "backgroundColor": "#1a1d24" }),
            WidgetKind::Macdock => json!({ "shortcutIds": [], "maxApps": 8, "iconSize": 58, "surfaceStyle": "glass" }),
            WidgetKind::System => json!({
                "showCpu": true,
                "showRam": true,
                "showGpu": true,
                "showNetwork": true,
                "showDisk": true,
                "showTemp": false
            }),
            WidgetKind::Media => json!({ "showArtwork": true, "showProgress": true }),
            WidgetKind::Weather => json!({
                "units": "metric",
                "forecast": true,
                "days": 4,
                "location": null
            }),
            WidgetKind::Calendar => json!({ "weekStartsMonday": true }),
            WidgetKind::Launcher => json!({
                "shortcutIds": [],
                "columns": 5,
                "iconSize": 54,
                "showSearch": true,
                "group": "All"
            }),
            WidgetKind::Quick => json!({
                "showVolume": true,
                "showBrightness": true,
                "showLinks": true,
                "links": ["network", "bluetooth", "power", "display"]
            }),
            WidgetKind::Plugin => json!({}),
        };
        value.as_object().cloned().unwrap_or_default()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ThemeConfig {
    pub mode: ThemeMode,
    pub accent: String,
    pub opacity: f64,
    pub blur: f64,
    pub border_opacity: f64,
    pub radius: f64,
    pub font_family: String,
    pub font_scale: f64,
    pub widget_style: WidgetStyle,
    #[serde(default)]
    pub glass_treatment: GlassTreatment,
    pub preset: String,
}

impl Default for ThemeConfig {
    fn default() -> Self {
        Self {
            mode: ThemeMode::Dark,
            accent: "#B6F09C".into(),
            opacity: 0.62,
            blur: 18.0,
            border_opacity: 0.14,
            radius: 22.0,
            font_family: "Segoe UI Variable".into(),
            font_scale: 1.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: GlassTreatment::Tinted,
            preset: "lumen".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SettingsConfig {
    pub start_with_windows: bool,
    pub start_minimized: bool,
    pub run_in_background: bool,
    pub show_tray_icon: bool,
    pub animations: bool,
    pub motion_preset: String,
    pub motion_speed: f64,
    pub dock_enabled: bool,
    pub performance_mode: PerformanceMode,
    pub battery_friendly: bool,
    pub confirm_quit: bool,
}

impl Default for SettingsConfig {
    fn default() -> Self {
        Self {
            start_with_windows: true,
            start_minimized: false,
            run_in_background: true,
            show_tray_icon: true,
            animations: true,
            motion_preset: "smooth".into(),
            motion_speed: 1.0,
            dock_enabled: false,
            performance_mode: PerformanceMode::Balanced,
            battery_friendly: false,
            confirm_quit: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherLocation {
    pub name: String,
    pub latitude: f64,
    pub longitude: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub country: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub admin1: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shortcut {
    pub id: String,
    pub name: String,
    pub path: String,
    pub group: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetInstance {
    pub id: String,
    pub kind: WidgetKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plugin_id: Option<String>,
    pub name: String,
    pub enabled: bool,
    pub monitor: usize,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub desktop_level: bool,
    pub always_on_top: bool,
    pub click_through: bool,
    pub opacity: f64,
    #[serde(default)]
    pub settings: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub widgets: Vec<WidgetInstance>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemePreset {
    pub key: String,
    pub name: String,
    pub tagline: String,
    pub accent: String,
    pub mode: ThemeMode,
    pub opacity: f64,
    pub blur: f64,
    pub widget_style: WidgetStyle,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glass_treatment: Option<GlassTreatment>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font_family: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WallpaperConfig {
    pub video_path: Option<String>,
    pub saved_videos: Vec<String>,
    pub enabled: bool,
    pub paused: bool,
    pub restore_on_startup: bool,
}

impl Default for WallpaperConfig {
    fn default() -> Self {
        Self {
            video_path: None,
            saved_videos: Vec::new(),
            enabled: false,
            paused: false,
            restore_on_startup: true,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileBrowserEntry {
    pub name: String,
    pub path: String,
    pub is_directory: bool,
    pub size: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileBrowserDirectory {
    pub path: String,
    pub parent_path: Option<String>,
    pub entries: Vec<FileBrowserEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub version: u32,
    pub theme: ThemeConfig,
    pub settings: SettingsConfig,
    pub wallpaper: WallpaperConfig,
    pub folder_backgrounds: HashMap<String, String>,
    pub widgets: Vec<WidgetInstance>,
    pub layouts: Vec<Layout>,
    pub active_layout: Option<String>,
    pub weather: Option<WeatherLocation>,
    pub shortcuts: Vec<Shortcut>,
    pub recent_themes: Vec<String>,
    pub custom_themes: Vec<ThemePreset>,
    pub first_run: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self::new_default()
    }
}

impl AppConfig {
    pub fn new_default() -> Self {
        let widgets = WidgetKind::all()
            .iter()
            .map(|kind| make_widget(*kind, *kind == WidgetKind::Clock, None))
            .collect();
        Self {
            version: 1,
            theme: ThemeConfig::default(),
            settings: SettingsConfig::default(),
            wallpaper: WallpaperConfig::default(),
            folder_backgrounds: HashMap::new(),
            widgets,
            layouts: Vec::new(),
            active_layout: None,
            weather: None,
            shortcuts: Vec::new(),
            recent_themes: vec!["lumen".into()],
            custom_themes: Vec::new(),
            first_run: true,
        }
    }
}

#[cfg(test)]
mod wallpaper_tests {
    use super::*;

    #[test]
    fn older_configs_default_wallpaper_settings() {
        let mut serialized = serde_json::to_value(AppConfig::new_default()).unwrap();
        serialized.as_object_mut().unwrap().remove("wallpaper");

        let restored: AppConfig = serde_json::from_value(serialized).unwrap();
        assert!(restored.wallpaper.restore_on_startup);
        assert!(!restored.wallpaper.enabled);
        assert!(restored.wallpaper.video_path.is_none());
        assert!(restored.wallpaper.saved_videos.is_empty());
    }

    #[test]
    fn older_wallpaper_configs_default_saved_videos() {
        let serialized = serde_json::json!({
            "videoPath": "C:\\wallpaper.mp4",
            "enabled": true,
            "paused": false,
            "restoreOnStartup": true
        });

        let restored: WallpaperConfig = serde_json::from_value(serialized).unwrap();
        assert_eq!(restored.video_path.as_deref(), Some("C:\\wallpaper.mp4"));
        assert!(restored.saved_videos.is_empty());
    }
}

pub fn make_widget(kind: WidgetKind, enabled: bool, id: Option<String>) -> WidgetInstance {
    let (width, height, _, _) = kind.size();
    let (x, y) = kind.position();
    WidgetInstance {
        id: id.unwrap_or_else(|| format!("{}-1", kind_key(kind))),
        kind,
        plugin_id: None,
        name: kind.name().into(),
        enabled,
        monitor: 0,
        x,
        y,
        width,
        height,
        desktop_level: true,
        always_on_top: false,
        click_through: false,
        opacity: 1.0,
        settings: kind.default_settings(),
    }
}

pub fn kind_key(kind: WidgetKind) -> &'static str {
    match kind {
        WidgetKind::Clock => "clock",
        WidgetKind::Weekday => "weekday",
        WidgetKind::Macdock => "macdock",
        WidgetKind::System => "system",
        WidgetKind::Media => "media",
        WidgetKind::Weather => "weather",
        WidgetKind::Calendar => "calendar",
        WidgetKind::Launcher => "launcher",
        WidgetKind::Quick => "quick",
        WidgetKind::Plugin => "plugin",
    }
}

#[cfg(test)]
mod plugin_widget_tests {
    use super::*;

    #[test]
    fn plugin_widget_round_trips_and_legacy_widgets_default_plugin_id() {
        let plugin_widget = WidgetInstance {
            id: "plugin-lucent-chrono-orb-1".into(),
            kind: WidgetKind::Plugin,
            plugin_id: Some("lucent.chrono-orb".into()),
            name: "Chrono Orb".into(),
            enabled: true,
            monitor: 0,
            x: 72,
            y: 64,
            width: 360,
            height: 240,
            desktop_level: true,
            always_on_top: false,
            click_through: false,
            opacity: 1.0,
            settings: Map::new(),
        };
        let serialized = serde_json::to_value(&plugin_widget).unwrap();
        let restored: WidgetInstance = serde_json::from_value(serialized).unwrap();
        assert_eq!(restored.plugin_id.as_deref(), Some("lucent.chrono-orb"));
        assert_eq!(restored.kind, WidgetKind::Plugin);

        let mut legacy = serde_json::to_value(make_widget(WidgetKind::Clock, false, None)).unwrap();
        legacy.as_object_mut().unwrap().remove("pluginId");
        let restored: WidgetInstance = serde_json::from_value(legacy).unwrap();
        assert!(restored.plugin_id.is_none());
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Metrics {
    pub timestamp: u64,
    pub cpu: f64,
    pub ram_used: u64,
    pub ram_total: u64,
    pub ram_percent: f64,
    pub gpu: Option<f64>,
    pub cpu_temp: Option<f64>,
    pub gpu_temp: Option<f64>,
    pub download_bps: f64,
    pub upload_bps: f64,
    pub disk_used: u64,
    pub disk_total: u64,
    pub uptime_secs: u64,
    pub interval_ms: u64,
}

impl Default for Metrics {
    fn default() -> Self {
        Self {
            timestamp: 0,
            cpu: 0.0,
            ram_used: 0,
            ram_total: 0,
            ram_percent: 0.0,
            gpu: None,
            cpu_temp: None,
            gpu_temp: None,
            download_bps: 0.0,
            upload_bps: 0.0,
            disk_used: 0,
            disk_total: 0,
            uptime_secs: 0,
            interval_ms: 1000,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackStatus {
    Playing,
    Paused,
    Stopped,
    None,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub available: bool,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub status: PlaybackStatus,
    pub artwork: Option<String>,
    pub app_id: Option<String>,
    pub position_ms: Option<u64>,
    pub duration_ms: Option<u64>,
}

impl Default for MediaInfo {
    fn default() -> Self {
        Self {
            available: false,
            title: None,
            artist: None,
            album: None,
            status: PlaybackStatus::None,
            artwork: None,
            app_id: None,
            position_ms: None,
            duration_ms: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherCurrent {
    pub temperature: f64,
    pub apparent: f64,
    pub humidity: f64,
    pub wind: f64,
    pub code: i64,
    pub description: String,
    pub is_day: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherDay {
    pub date: String,
    pub code: i64,
    pub description: String,
    pub min: f64,
    pub max: f64,
    pub precipitation: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherReport {
    pub location: String,
    pub units: String,
    pub current: WeatherCurrent,
    pub daily: Vec<WeatherDay>,
    pub fetched_at: u64,
    pub stale: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeoResult {
    pub name: String,
    #[serde(default)]
    pub country: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub admin1: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    pub path: String,
    pub group: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeInfo {
    pub volume: f64,
    pub muted: bool,
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrightnessInfo {
    pub brightness: f64,
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub config_path: String,
    pub log_path: String,
    pub build: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NavigatePayload {
    pub page: Option<String>,
    pub widget_id: Option<String>,
}

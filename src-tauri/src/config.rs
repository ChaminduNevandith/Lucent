//! Configuration persistence: load, repair, sanitize and write atomically.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::models::{
    make_widget, AppConfig, GlassTreatment, ThemeConfig, ThemeMode, ThemePreset, WidgetInstance,
    WidgetKind, WidgetStyle,
};

pub fn config_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
}

pub fn config_path(app: &AppHandle) -> PathBuf {
    config_dir(app).join("config.json")
}

pub fn log_path(app: &AppHandle) -> PathBuf {
    app.path()
        .app_log_dir()
        .map(|dir| dir.join("lucent.log"))
        .unwrap_or_else(|_| config_dir(app).join("lucent.log"))
}

pub fn load(app: &AppHandle) -> AppConfig {
    let path = config_path(app);
    let mut needs_save = false;
    let config = match fs::read_to_string(&path) {
        Ok(raw) => match serde_json::from_str::<AppConfig>(&raw) {
            Ok(mut config) => {
                sanitize(&mut config);
                config
            }
            Err(error) => {
                needs_save = true;
                crate::diag::log(
                    app,
                    &format!("config parse failed: {error}; restoring defaults"),
                );
                backup_broken(&path);
                let mut config = AppConfig::new_default();
                sanitize(&mut config);
                config
            }
        },
        Err(_) => {
            needs_save = true;
            let mut config = AppConfig::new_default();
            sanitize(&mut config);
            config
        }
    };
    if needs_save {
        if let Err(error) = save(app, &config) {
            crate::diag::log(app, &format!("config write failed: {error}"));
        }
    }
    config
}

fn backup_broken(path: &Path) {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let target = path.with_file_name(format!("config.broken-{stamp}.json"));
    let _ = fs::rename(path, target);
}

pub fn save(app: &AppHandle, config: &AppConfig) -> Result<(), String> {
    let path = config_path(app);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create config directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Could not encode config: {e}"))?;
    let temp = path.with_extension("json.tmp");
    {
        let mut file = fs::File::create(&temp)
            .map_err(|e| format!("Could not create temporary config: {e}"))?;
        file.write_all(json.as_bytes())
            .map_err(|e| format!("Could not write config: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("Could not flush config: {e}"))?;
    }
    if let Err(first) = fs::rename(&temp, &path) {
        // Windows can briefly lock the destination (antivirus / indexer).
        let _ = fs::remove_file(&path);
        fs::rename(&temp, &path)
            .map_err(|second| format!("Could not replace config ({first}; {second})"))?;
    }
    Ok(())
}

pub fn sanitize(config: &mut AppConfig) {
    config.version = config.version.max(1);
    config.wallpaper.video_path = config
        .wallpaper
        .video_path
        .as_ref()
        .map(|path| path.trim().to_string())
        .filter(|path| !path.is_empty());
    let mut saved_videos = std::collections::HashSet::new();
    config.wallpaper.saved_videos = config
        .wallpaper
        .saved_videos
        .drain(..)
        .map(|path| path.trim().to_string())
        .filter(|path| !path.is_empty() && saved_videos.insert(path.to_lowercase()))
        .collect();
    if let Some(path) = config.wallpaper.video_path.as_ref() {
        if let Some(saved) = config
            .wallpaper
            .saved_videos
            .iter_mut()
            .find(|saved| saved.to_lowercase() == path.to_lowercase())
        {
            *saved = path.clone();
        } else {
            config.wallpaper.saved_videos.push(path.clone());
        }
    }
    if config.wallpaper.video_path.is_none() {
        config.wallpaper.enabled = false;
        config.wallpaper.paused = false;
    }
    let mut saved_videos = std::collections::HashSet::new();
    config.wallpaper.saved_videos.retain(|path| {
        let key = path.trim().to_ascii_lowercase();
        !key.is_empty() && saved_videos.insert(key)
    });
    if let Some(path) = config.wallpaper.video_path.as_ref() {
        if !config
            .wallpaper
            .saved_videos
            .iter()
            .any(|saved| saved.eq_ignore_ascii_case(path))
        {
            config.wallpaper.saved_videos.push(path.clone());
        }
    }
    config
        .folder_backgrounds
        .retain(|folder, background| !folder.trim().is_empty() && !background.trim().is_empty());

    if !matches!(
        config.settings.motion_preset.as_str(),
        "off" | "subtle" | "smooth" | "snappy"
    ) {
        config.settings.motion_preset = "smooth".into();
    }
    config.settings.motion_speed = clamp(config.settings.motion_speed, 0.5, 2.0);

    if config.settings.dock_enabled {
        let pinned = config.widgets.iter().find(|widget| widget.kind == WidgetKind::Launcher)
            .and_then(|widget| widget.settings.get("shortcutIds")).cloned();
        if let Some(dock) = config.widgets.iter_mut().find(|widget| widget.kind == WidgetKind::Macdock) {
            dock.enabled = true;
            if dock.settings.get("shortcutIds").and_then(|value| value.as_array()).map_or(true, |ids| ids.is_empty()) {
                if let Some(ids) = pinned { dock.settings.insert("shortcutIds".into(), ids); }
            }
        } else {
            let mut dock = make_widget(WidgetKind::Macdock, true, None);
            if let Some(ids) = pinned { dock.settings.insert("shortcutIds".into(), ids); }
            config.widgets.push(dock);
        }
        config.settings.dock_enabled = false;
    }

    let theme = &mut config.theme;
    theme.opacity = clamp(theme.opacity, 0.2, 1.0);
    theme.blur = clamp(theme.blur, 0.0, 32.0);
    theme.border_opacity = clamp(theme.border_opacity, 0.0, 1.0);
    theme.radius = clamp(theme.radius, 8.0, 36.0);
    theme.font_scale = clamp(theme.font_scale, 0.85, 1.2);
    if !is_hex_color(&theme.accent) {
        theme.accent = ThemeConfig::default().accent;
    }
    if theme.font_family.trim().is_empty() {
        theme.font_family = ThemeConfig::default().font_family;
    }
    if theme.preset.trim().is_empty() {
        theme.preset = "lumen".into();
    }

    let mut seen = std::collections::HashSet::new();
    config.widgets.retain(|w| {
        if w.id.is_empty() || !seen.insert(w.id.clone()) {
            return false;
        }
        true
    });
    for widget in &mut config.widgets {
        sanitize_widget(widget);
    }
    for layout in &mut config.layouts {
        if layout.id.is_empty() {
            layout.id = slug(&layout.name);
        }
        for widget in &mut layout.widgets {
            sanitize_widget(widget);
        }
    }
    if let Some(active) = &config.active_layout {
        if !config.layouts.iter().any(|l| &l.id == active) {
            config.active_layout = None;
        }
    }
    config.layouts.truncate(32);
    config.recent_themes.retain(|key| !key.trim().is_empty());
    config.recent_themes.truncate(8);
    config.custom_themes.truncate(24);
    for preset in &mut config.custom_themes {
        if !is_hex_color(&preset.accent) {
            preset.accent = ThemeConfig::default().accent;
        }
        preset.opacity = clamp(preset.opacity, 0.2, 1.0);
        preset.blur = clamp(preset.blur, 0.0, 32.0);
    }
    config.shortcuts.truncate(256);
    config.shortcuts.retain(|s| !s.path.trim().is_empty());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_desktop_dock_becomes_mac_dock_widget() {
        let mut config = AppConfig::new_default();
        config.settings.dock_enabled = true;
        if let Some(launcher) = config.widgets.iter_mut().find(|widget| widget.kind == WidgetKind::Launcher) {
            launcher.settings.insert("shortcutIds".into(), serde_json::json!(["app-1"]));
        }

        sanitize(&mut config);

        assert!(!config.settings.dock_enabled);
        let dock = config.widgets.iter().find(|widget| widget.kind == WidgetKind::Macdock).unwrap();
        assert!(dock.enabled);
        assert_eq!(dock.settings.get("shortcutIds"), Some(&serde_json::json!(["app-1"])));
    }

    #[test]
    fn sanitize_keeps_selected_wallpaper_in_unique_saved_library() {
        let mut config = AppConfig::new_default();
        config.wallpaper.video_path = Some(" C:\\Wallpapers\\Day.mp4 ".into());
        config.wallpaper.saved_videos = vec![
            "c:\\wallpapers\\day.mp4".into(),
            " C:\\Wallpapers\\Night.webm ".into(),
            "c:\\wallpapers\\night.WEBM".into(),
            "  ".into(),
        ];

        sanitize(&mut config);

        assert_eq!(
            config.wallpaper.saved_videos,
            vec!["C:\\Wallpapers\\Day.mp4", "C:\\Wallpapers\\Night.webm",]
        );
        assert_eq!(
            config.wallpaper.video_path.as_deref(),
            Some("C:\\Wallpapers\\Day.mp4")
        );
    }

    #[test]
    fn legacy_theme_config_defaults_glass_treatment() {
        let legacy_json = r##"{
            "mode": "dark",
            "accent": "#B6F09C",
            "opacity": 0.62,
            "blur": 18.0,
            "borderOpacity": 0.14,
            "radius": 22.0,
            "fontFamily": "Segoe UI Variable",
            "fontScale": 1.0,
            "widgetStyle": "glass",
            "preset": "lumen"
        }"##;
        let theme: ThemeConfig = serde_json::from_str(legacy_json).expect("legacy theme should parse");
        assert_eq!(theme.glass_treatment, GlassTreatment::Tinted);
        assert_eq!(theme.preset, "lumen");
    }

    #[test]
    fn liquid_glass_preset_round_trips() {
        let mut config = AppConfig::new_default();
        let lg = preset("liquid-glass").expect("liquid-glass preset should exist");
        apply_theme_preset(&mut config, &lg);
        assert_eq!(config.theme.preset, "liquid-glass");
        assert_eq!(config.theme.glass_treatment, GlassTreatment::Tinted);
        assert_eq!(config.theme.widget_style, WidgetStyle::Glass);

        let serialized = serde_json::to_string(&config).expect("serialize");
        let deserialized: AppConfig = serde_json::from_str(&serialized).expect("deserialize");
        assert_eq!(deserialized.theme.preset, "liquid-glass");
        assert_eq!(deserialized.theme.glass_treatment, GlassTreatment::Tinted);
    }
}

fn sanitize_widget(widget: &mut WidgetInstance) {
    let (_, _, min_w, min_h) = widget.kind.size();
    if widget.name.trim().is_empty() {
        widget.name = widget.kind.name().into();
    }
    widget.width = widget.width.clamp(min_w.min(220), 4000);
    widget.height = widget.height.clamp(min_h.min(100), 4000);
    if widget.width < min_w {
        widget.width = min_w;
    }
    if widget.height < min_h {
        widget.height = min_h;
    }
    widget.opacity = clamp(widget.opacity, 0.2, 1.0);
    widget.x = widget.x.clamp(-20000, 20000);
    widget.y = widget.y.clamp(-20000, 20000);
    if widget.settings.is_empty() {
        widget.settings = widget.kind.default_settings();
    }
    if widget.desktop_level && widget.always_on_top {
        // Both flags are contradictory; the bottom layer wins because that is
        // the safer desktop behaviour.
        widget.always_on_top = false;
    }
}

pub fn clamp(value: f64, min: f64, max: f64) -> f64 {
    if !value.is_finite() {
        return min;
    }
    value.max(min).min(max)
}

pub fn is_hex_color(value: &str) -> bool {
    let value = value.trim();
    if value.len() != 7 || !value.starts_with('#') {
        return false;
    }
    value[1..].chars().all(|c| c.is_ascii_hexdigit())
}

pub fn slug(value: &str) -> String {
    let mut out = String::new();
    for ch in value.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch.is_whitespace() || ch == '-' || ch == '_') && !out.ends_with('-') {
            out.push('-');
        }
        if out.len() >= 32 {
            break;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "layout".into()
    } else {
        trimmed
    }
}

pub fn preset(key: &str) -> Option<ThemePreset> {
    let preset = match key {
        "liquid-glass" => ThemePreset {
            key: "liquid-glass".into(),
            name: "Liquid Glass".into(),
            tagline: "Refractive, luminous glass".into(),
            accent: "#64D2FF".into(),
            mode: ThemeMode::Dark,
            opacity: 0.44,
            blur: 24.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: Some(GlassTreatment::Tinted),
            font_family: Some("Segoe UI Variable".into()),
        },
        "aqua" => ThemePreset {
            key: "aqua".into(),
            name: "Aqua".into(),
            tagline: "macOS-inspired glass and dock".into(),
            accent: "#007AFF".into(),
            mode: ThemeMode::Light,
            opacity: 0.72,
            blur: 26.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        "lumen" => ThemePreset {
            key: "lumen".into(),
            name: "Lumen".into(),
            tagline: "Charcoal & phosphor".into(),
            accent: "#B6F09C".into(),
            mode: ThemeMode::Dark,
            opacity: 0.62,
            blur: 18.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        "ion" => ThemePreset {
            key: "ion".into(),
            name: "Ion".into(),
            tagline: "Cold light, deep space".into(),
            accent: "#7CC7FF".into(),
            mode: ThemeMode::Dark,
            opacity: 0.56,
            blur: 22.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        "ember" => ThemePreset {
            key: "ember".into(),
            name: "Ember".into(),
            tagline: "Warm signal after dark".into(),
            accent: "#FFB27A".into(),
            mode: ThemeMode::Dark,
            opacity: 0.58,
            blur: 14.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        "orchid" => ThemePreset {
            key: "orchid".into(),
            name: "Orchid".into(),
            tagline: "Soft violet focus".into(),
            accent: "#C2B0FF".into(),
            mode: ThemeMode::Dark,
            opacity: 0.60,
            blur: 20.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        "paper" => ThemePreset {
            key: "paper".into(),
            name: "Paper".into(),
            tagline: "Daylight, distilled".into(),
            accent: "#357A5B".into(),
            mode: ThemeMode::Light,
            opacity: 0.82,
            blur: 10.0,
            widget_style: WidgetStyle::Solid,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        "frost" => ThemePreset {
            key: "frost".into(),
            name: "Frost".into(),
            tagline: "Glacier glass".into(),
            accent: "#2477A8".into(),
            mode: ThemeMode::Light,
            opacity: 0.68,
            blur: 24.0,
            widget_style: WidgetStyle::Glass,
            glass_treatment: None,
            font_family: Some("Segoe UI Variable".into()),
        },
        _ => return None,
    };
    Some(preset)
}

pub fn apply_theme_preset(config: &mut AppConfig, preset: &ThemePreset) {
    config.theme.accent = preset.accent.clone();
    config.theme.mode = preset.mode;
    config.theme.opacity = preset.opacity;
    config.theme.blur = preset.blur;
    config.theme.widget_style = preset.widget_style;
    if let Some(treatment) = preset.glass_treatment {
        config.theme.glass_treatment = treatment;
    } else if preset.key == "liquid-glass" {
        config.theme.glass_treatment = GlassTreatment::Tinted;
    }
    config.theme.preset = preset.key.clone();
    if let Some(font) = &preset.font_family {
        config.theme.font_family = font.clone();
    }
    config.recent_themes.retain(|key| key != &preset.key);
    config.recent_themes.insert(0, preset.key.clone());
    config.recent_themes.truncate(8);
}

/// Reposition widgets to their kind defaults without losing settings or
/// enabled state.
pub fn reset_widget_geometry(config: &mut AppConfig) {
    for widget in &mut config.widgets {
        let (w, h, _, _) = widget.kind.size();
        let (x, y) = widget.kind.position();
        widget.x = x;
        widget.y = y;
        widget.width = w;
        widget.height = h;
        widget.monitor = 0;
    }
    config.active_layout = None;
}

pub fn next_widget_id(config: &AppConfig, kind: WidgetKind) -> String {
    let key = crate::models::kind_key(kind);
    let mut index = 1;
    loop {
        let candidate = format!("{key}-{index}");
        if !config.widgets.iter().any(|w| w.id == candidate) {
            return candidate;
        }
        index += 1;
    }
}

/// Small human-readable timestamp for layout ids.
pub fn timestamp_id() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    format!("{now}")
}

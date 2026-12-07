import { useEffect } from "react";
import type { AppConfig, ThemeConfig } from "../types";
import { hexToRgb } from "../lib/utils";

export function applyThemeVars(
  theme: ThemeConfig,
  animations: boolean,
  mode: string,
  motionPreset = "smooth",
  motionSpeed = 1,
) {
  const root = document.documentElement;
  root.dataset.theme = theme.mode;
  root.dataset.preset = theme.preset;
  root.style.setProperty("--accent", hexToRgb(theme.accent).join(" "));
  root.style.setProperty("--accent-hex", theme.accent);
  root.style.setProperty("--panel-opacity", String(theme.opacity));
  root.style.setProperty("--blur", `${theme.blur}px`);
  root.style.setProperty("--border-opacity", String(theme.borderOpacity));
  root.style.setProperty("--radius", `${theme.radius}px`);
  root.style.setProperty("--font-ui", theme.fontFamily);
  root.style.setProperty("--font-display", theme.fontFamily);
  root.style.setProperty("--font-scale", String(theme.fontScale));
  const motionOn = animations && mode !== "performance" && motionPreset !== "off";
  const base = motionPreset === "subtle" ? 1.45 : motionPreset === "snappy" ? 0.65 : 1;
  const speed = Math.min(2, Math.max(0.5, motionSpeed || 1));
  root.dataset.animations = motionOn ? "on" : "off";
  root.dataset.motion = motionPreset;
  root.style.setProperty("--motion-scale", motionOn ? String(base / speed) : "0");
}

export function useThemeEffect(config: AppConfig) {
  const { theme, settings } = config;
  useEffect(() => {
    applyThemeVars(
      theme,
      settings.animations,
      settings.performanceMode,
      settings.motionPreset,
      settings.motionSpeed,
    );
  }, [
    theme.mode,
    theme.preset,
    theme.accent,
    theme.opacity,
    theme.blur,
    theme.borderOpacity,
    theme.radius,
    theme.fontFamily,
    theme.fontScale,
    theme.widgetStyle,
    settings.animations,
    settings.motionPreset,
    settings.motionSpeed,
    settings.performanceMode,
  ]);
}

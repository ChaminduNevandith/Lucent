import { useEffect } from "react";
import type { AppConfig, ThemeConfig } from "../types";
import { hexToRgb } from "../lib/utils";

export function applyThemeVars(theme: ThemeConfig, animations: boolean, mode: string) {
  const root = document.documentElement;
  root.dataset.theme = theme.mode;
  root.style.setProperty("--accent", hexToRgb(theme.accent).join(" "));
  root.style.setProperty("--accent-hex", theme.accent);
  root.style.setProperty("--panel-opacity", String(theme.opacity));
  root.style.setProperty("--blur", `${theme.blur}px`);
  root.style.setProperty("--border-opacity", String(theme.borderOpacity));
  root.style.setProperty("--radius", `${theme.radius}px`);
  root.style.setProperty("--font-ui", theme.fontFamily);
  root.style.setProperty("--font-display", theme.fontFamily);
  root.style.setProperty("--font-scale", String(theme.fontScale));
  root.dataset.animations =
    animations && mode !== "performance" ? "on" : "off";
}

export function useThemeEffect(config: AppConfig) {
  const { theme, settings } = config;
  useEffect(() => {
    applyThemeVars(theme, settings.animations, settings.performanceMode);
  }, [
    theme.mode,
    theme.accent,
    theme.opacity,
    theme.blur,
    theme.borderOpacity,
    theme.radius,
    theme.fontFamily,
    theme.fontScale,
    theme.widgetStyle,
    settings.animations,
    settings.performanceMode,
  ]);
}

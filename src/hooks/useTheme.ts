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
  root.dataset.glassTreatment = theme.glassTreatment ?? "tinted";
  root.style.setProperty("--accent", hexToRgb(theme.accent).join(" "));
  root.style.setProperty("--accent-hex", theme.accent);
  root.style.setProperty("--panel-opacity", String(theme.opacity));
  root.style.setProperty("--blur", `${theme.blur}px`);
  root.style.setProperty("--border-opacity", String(theme.borderOpacity));
  root.style.setProperty("--radius", `${theme.radius}px`);
  root.style.setProperty("--font-ui", theme.fontFamily);
  root.style.setProperty("--font-display", theme.fontFamily);
  root.style.setProperty("--font-scale", String(theme.fontScale));
  const isLight = theme.mode === "light";
  const treatment = theme.glassTreatment ?? "tinted";
  const glassTint =
    treatment === "clear"
      ? isLight
        ? "rgba(255, 255, 255, 0.24)"
        : "rgba(255, 255, 255, 0.08)"
      : treatment === "solid"
        ? isLight
          ? "rgba(244, 245, 247, 0.94)"
          : "rgba(18, 21, 26, 0.94)"
        : isLight
          ? "rgba(246, 248, 252, 0.56)"
          : "rgba(20, 24, 30, 0.52)";
  root.style.setProperty("--glass-tint", glassTint);
  root.style.setProperty(
    "--glass-edge-highlight",
    isLight ? "rgba(255, 255, 255, 0.72)" : "rgba(255, 255, 255, 0.24)",
  );
  root.style.setProperty(
    "--glass-shadow",
    isLight
      ? "0 14px 38px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.72)"
      : "0 18px 44px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
  );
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
    theme.glassTreatment,
    settings.animations,
    settings.motionPreset,
    settings.motionSpeed,
    settings.performanceMode,
  ]);
}

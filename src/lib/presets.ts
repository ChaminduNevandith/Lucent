import type { AppConfig, ThemePreset } from "../types";
import { themePresets } from "./widgets";

export function allPresets(config: AppConfig): ThemePreset[] {
  return [...themePresets, ...config.customThemes];
}

export function findPreset(config: AppConfig, key: string | null): ThemePreset | undefined {
  if (!key) return undefined;
  return allPresets(config).find((p) => p.key === key);
}

export function applyPreset(draft: AppConfig, preset: ThemePreset) {
  draft.theme = {
    ...draft.theme,
    mode: preset.mode,
    accent: preset.accent,
    opacity: preset.opacity,
    blur: preset.blur,
    widgetStyle: preset.widgetStyle,
    glassTreatment: preset.glassTreatment ?? (preset.key === "liquid-glass" ? "tinted" : draft.theme.glassTreatment ?? "tinted"),
    fontFamily: preset.fontFamily ?? draft.theme.fontFamily,
    preset: preset.key,
  };
  draft.recentThemes = [preset.key, ...draft.recentThemes.filter((k) => k !== preset.key)].slice(0, 6);
}

export function makeCustomPreset(name: string, draft: AppConfig): ThemePreset {
  return {
    key: `custom-${Date.now().toString(36)}`,
    name,
    tagline: "Saved by you",
    accent: draft.theme.accent,
    mode: draft.theme.mode,
    opacity: draft.theme.opacity,
    blur: draft.theme.blur,
    widgetStyle: draft.theme.widgetStyle,
    fontFamily: draft.theme.fontFamily,
  };
}

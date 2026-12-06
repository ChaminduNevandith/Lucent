import type { AppConfig } from "../types";

/**
 * Converts the saved motion feel + speed into a duration multiplier.
 * 1 = normal speed, <1 = faster, >1 = slower, 0 = motion disabled.
 */
export function motionScale(config: AppConfig): number {
  const { settings } = config;
  if (!settings.animations || settings.performanceMode === "performance") return 0;
  const preset = settings.motionPreset ?? "smooth";
  if (preset === "off") return 0;
  const base = preset === "subtle" ? 1.45 : preset === "snappy" ? 0.65 : 1;
  const speed = Math.min(2, Math.max(0.5, settings.motionSpeed || 1));
  return base / speed;
}

export function motionEnabled(config: AppConfig): boolean {
  return motionScale(config) > 0;
}

export function motionSeconds(base: number, config: AppConfig): number {
  return base * motionScale(config);
}

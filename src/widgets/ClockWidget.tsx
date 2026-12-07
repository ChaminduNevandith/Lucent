import { Clock3 } from "lucide-react";
import type { WidgetInstance } from "../types";
import { useClock } from "../hooks/useSystem";
import { cn } from "../lib/utils";
import { customFontFamily } from "../lib/customFonts";

function formatTime(date: Date, hour24: boolean, showSeconds: boolean) {
  const parts = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: showSeconds ? "2-digit" : undefined,
    hour12: !hour24,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const second = parts.find((p) => p.type === "second")?.value;
  const dayPeriod = parts.find((p) => p.type === "dayPeriod")?.value;
  return { hour, minute, second, dayPeriod };
}

export function ClockWidget({ instance, compact }: { instance: WidgetInstance; compact?: boolean }) {
  const s = instance.settings;
  const hour24 = s.hour24 !== false;
  const showSeconds = Boolean(s.showSeconds);
  const showDate = s.showDate !== false;
  const style = (s.style as string) || "editorial";
  const dateStyle = (s.dateStyle as string) || "long";
  const now = useClock(showSeconds);
  const time = formatTime(now, hour24, showSeconds);

  const dateFormatted = new Intl.DateTimeFormat(undefined, {
    weekday: dateStyle === "short" ? "short" : "long",
    month: dateStyle === "numeric" ? "numeric" : "long",
    day: "numeric",
  }).format(now);
  const year = now.getFullYear();

  if (style === "day") {
    const presets: Record<string, { family: string; weight: number; spacing: string; stretch?: string; italic?: boolean }> = {
      geometric: { family: "Bahnschrift, sans-serif", weight: 300, spacing: "0.18em" },
      orbit: { family: "Bahnschrift, sans-serif", weight: 200, spacing: "0.32em" },
      vector: { family: "'Segoe UI Variable Display', sans-serif", weight: 300, spacing: "0.22em" },
      nexus: { family: "Bahnschrift, sans-serif", weight: 600, spacing: "0.13em" },
      horizon: { family: "'Arial Narrow', Arial, sans-serif", weight: 400, spacing: "0.4em", stretch: "condensed" },
      pulse: { family: "'Trebuchet MS', sans-serif", weight: 400, spacing: "0.25em" },
      atlas: { family: "'Segoe UI Variable Display', sans-serif", weight: 700, spacing: "0.08em" },
      aero: { family: "Bahnschrift, sans-serif", weight: 300, spacing: "0.28em", italic: true },
      grid: { family: "Consolas, monospace", weight: 400, spacing: "0.18em" },
      signal: { family: "Impact, 'Arial Narrow', sans-serif", weight: 400, spacing: "0.28em" },
      anurati: { family: "Anurati, Bahnschrift, sans-serif", weight: 400, spacing: "0.18em" },
    };
    const preset = presets[String(s.dayFont)] ?? presets.geometric;
    const customFamily = typeof s.dayFont === "string" && s.dayFont.startsWith("custom:")
      ? `${customFontFamily(s.dayFont.slice(7))}, Bahnschrift, sans-serif` : undefined;
    const spacing = typeof s.letterSpacing === "number" ? Math.min(0.6, Math.max(0, s.letterSpacing)) : Number.parseFloat(preset.spacing);
    const size = typeof s.fontSize === "number" ? Math.min(22, Math.max(5, s.fontSize)) : 10;
    const color = typeof s.textColor === "string" && /^#[0-9a-fA-F]{6}$/.test(s.textColor) ? s.textColor : "#FFFFFF";
    const showFullDate = s.showFullDate === true;
    return (
      <div className="flex h-full w-full flex-col items-center justify-center overflow-hidden px-[4cqw]">
        <span
          className="block max-w-full whitespace-nowrap text-center font-light uppercase leading-none"
          style={{ fontFamily: customFamily ?? preset.family, fontWeight: preset.weight, fontStretch: preset.stretch, fontStyle: preset.italic ? "italic" : "normal", fontSize: `${size}cqw`, letterSpacing: `${spacing}em`, color, textShadow: "0 2px 14px rgba(0,0,0,.45)" }}
        >
          {new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(now)}
        </span>
        {showFullDate && <span className="mt-[1cqw] uppercase tracking-[0.2em]" style={{ fontFamily: customFamily ?? preset.family, fontSize: `${Math.max(2.5, size * .28)}cqw`, color }}>
          {new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric" }).format(now)}
        </span>}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col justify-between",
        compact ? "p-4" : "px-[7cqw] py-[5cqw]",
      )}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/35" style={{ fontSize: "3.2cqw" }}>
          <Clock3 size="1.25em" strokeWidth={1.6} />
          <span className="font-medium uppercase tracking-[0.18em]">
            {hour24 ? "24 hour" : "local time"}
          </span>
        </div>
        <span className="h-1.5 w-1.5 rounded-full bg-accent accent-dot" />
      </div>

      <div className="flex items-end gap-[1.2cqw]">
        <span
          className={cn(
            "leading-[0.9] tabular",
            style === "mono" ? "clock-mono" : style === "minimal" ? "clock-minimal" : "clock-editorial",
          )}
          style={{ fontSize: showSeconds ? "22cqw" : "28cqw", color: "var(--text-primary)" }}
        >
          {time.hour}
          <span className="mx-[0.4cqw] inline-block -translate-y-[8%] text-[0.55em] opacity-40">:</span>
          {time.minute}
          {showSeconds && (
            <>
              <span className="mx-[0.4cqw] inline-block -translate-y-[8%] text-[0.55em] opacity-40">:</span>
              <span className="text-[0.72em] opacity-70">{time.second}</span>
            </>
          )}
        </span>
        {!hour24 && time.dayPeriod && (
          <span className="mb-[1.2cqw] text-[3.2cqw] font-medium uppercase tracking-[0.08em] text-accent">
            {time.dayPeriod}
          </span>
        )}
      </div>

      {showDate && (
        <div className="flex items-end justify-between gap-2">
          <div>
            <p
              className="font-medium tracking-[-0.01em] text-[var(--text-primary)]/85"
              style={{ fontSize: "4.4cqw" }}
            >
              {dateFormatted}
            </p>
            <p className="mt-[0.5cqw] uppercase tracking-[0.16em] text-white/30" style={{ fontSize: "2.8cqw" }}>
              {year} · Lucent
            </p>
          </div>
          <div className="hidden h-[1px] flex-1 self-center bg-gradient-to-r from-white/20 to-transparent sm:block" />
        </div>
      )}
    </div>
  );
}

import { Clock3 } from "lucide-react";
import type { WidgetInstance } from "../types";
import { useClock } from "../hooks/useSystem";
import { cn } from "../lib/utils";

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

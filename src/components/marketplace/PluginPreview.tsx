import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { PluginManifest, PluginRuntimeData, PluginUi } from "../../types";
import { cn } from "../../lib/utils";

interface PluginPreviewProps {
  manifest: PluginManifest;
  ui?: PluginUi | null;
  settings?: Record<string, unknown>;
  runtime?: PluginRuntimeData | null;
  previewValues?: Record<string, unknown>;
  /** Live data is only available for an installed, enabled plugin. */
  live?: boolean;
  className?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  return `${amount >= 100 ? amount.toFixed(0) : amount.toFixed(1)} ${units[unit]}`;
}

export function formatRuntimeValue(
  value: unknown,
  format?: string | null,
): string {
  if (value === null || value === undefined) return "—";
  if (format === "percent") {
    const number = Number(value);
    return Number.isFinite(number) ? `${Math.round(number)}%` : "—";
  }
  if (format === "duration") {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    const seconds = Math.max(0, Math.round(number));
    const minutes = Math.floor(seconds / 60);
    return minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
  }
  if (format === "bytes") {
    if (typeof value === "number") return `${formatBytes(value)}/s`;
    if (isRecord(value) && typeof value.downloadBps === "number") {
      const upload = typeof value.uploadBps === "number" ? value.uploadBps : 0;
      return `↓ ${formatBytes(value.downloadBps)}/s · ↑ ${formatBytes(upload)}/s`;
    }
  }
  if (Array.isArray(value)) {
    return value.slice(0, 8).map((item) => String(item)).join(" · ");
  }
  if (isRecord(value)) {
    if (typeof value.title === "string") {
      const parts = [value.title];
      if (typeof value.artist === "string" && value.artist) parts.push(value.artist);
      return parts.join(" — ");
    }
    if (typeof value.volume === "number") {
      return `${Math.round(value.volume * 100)}%${value.muted ? " · muted" : ""}`;
    }
    if (typeof value.brightness === "number") {
      return `${Math.round(value.brightness)}%`;
    }
    if (typeof value.downloadBps === "number") {
      const upload = typeof value.uploadBps === "number" ? value.uploadBps : 0;
      return `↓ ${formatBytes(value.downloadBps)}/s · ↑ ${formatBytes(upload)}/s`;
    }
    return "Available";
  }
  return String(value);
}

function accentOf(manifest: PluginManifest, settings?: Record<string, unknown>): string {
  const configured = settings?.accent;
  if (typeof configured === "string" && /^#[0-9a-fA-F]{6}$/.test(configured)) {
    return configured;
  }
  const shot = manifest.screenshots.find((item) => item.accent)?.accent;
  if (shot && /^#[0-9a-fA-F]{6}$/.test(shot)) return shot;
  return "#B6F09C";
}

export function PluginPreview({
  manifest,
  ui,
  settings,
  runtime,
  previewValues,
  live = false,
  className,
}: PluginPreviewProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const values = useMemo<Record<string, unknown>>(
    () => ({ ...(previewValues ?? {}), ...(runtime?.values ?? {}) }),
    [previewValues, runtime],
  );
  const accent = accentOf(manifest, settings);
  const elements = ui?.elements ?? manifest.ui?.elements ?? [];
  const layout = ui?.layout ?? manifest.ui?.layout ?? "stack";
  const showSeconds = settings?.showSeconds !== false;
  const dateStyle = settings?.dateFormat === "short" ? "short" : "long";

  const layoutClass =
    layout === "row"
      ? "flex flex-wrap items-stretch gap-2"
      : layout === "grid"
        ? "grid grid-cols-2 gap-2"
        : "flex flex-col gap-2";

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[16px] border p-4",
        className,
      )}
      style={{
        borderColor: `${accent}3d`,
        background: `linear-gradient(150deg, ${accent}18, rgba(255,255,255,0.025) 58%)`,
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-faint">
          Declarative view
        </span>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[9px]",
            live
              ? "border-accent/30 bg-accent/10 text-accent"
              : "border-[var(--line)] bg-white/[0.04] text-[var(--text-tertiary)]",
          )}
        >
          {live ? "Live data" : "Static preview"}
        </span>
      </div>

      {elements.length === 0 ? (
        <p className="py-4 text-center text-[11.5px] text-muted">
          This plugin does not contribute a view.
        </p>
      ) : (
        <div className={layoutClass}>
          {elements.map((element, index) => {
            const value = element.source ? values[element.source] : undefined;
            const key = `${element.type}-${index}`;
            const itemClass =
              layout === "row" ? "min-w-[104px] flex-1" : layout === "grid" ? "min-w-0" : "";

            switch (element.type) {
              case "heading":
                return (
                  <h4
                    key={key}
                    className={cn(
                      "font-display text-[14px] font-medium tracking-[-0.01em]",
                      layout === "grid" && "col-span-2",
                      itemClass,
                    )}
                  >
                    {element.value ?? element.label ?? manifest.name}
                  </h4>
                );
              case "clock": {
                const time = now.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  ...(showSeconds ? { second: "2-digit" } : {}),
                });
                const date =
                  dateStyle === "short"
                    ? now.toLocaleDateString([], { day: "2-digit", month: "2-digit" })
                    : now.toLocaleDateString([], {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      });
                return (
                  <div
                    key={key}
                    className={cn(
                      "rounded-[10px] border border-[var(--line)] bg-black/10 px-3 py-2",
                      layout === "grid" && "col-span-2",
                      itemClass,
                    )}
                  >
                    <p className="text-[9.5px] uppercase tracking-[0.14em] text-faint">
                      {element.label ?? "Clock"}
                    </p>
                    <p className="tabular mt-0.5 font-display text-[24px] font-medium tracking-[-0.03em]">
                      {time}
                    </p>
                    <p className="text-[10.5px] text-muted">{date}</p>
                  </div>
                );
              }
              case "metric":
                return (
                  <div
                    key={key}
                    className={cn(
                      "rounded-[10px] border border-[var(--line)] bg-black/10 px-3 py-2",
                      itemClass,
                    )}
                  >
                    <p className="truncate text-[9.5px] uppercase tracking-[0.14em] text-faint">
                      {element.label ?? "Metric"}
                    </p>
                    <p className="tabular mt-0.5 text-[19px] font-medium tracking-[-0.02em]">
                      {formatRuntimeValue(value, element.format)}
                    </p>
                  </div>
                );
              case "progress": {
                const number = Number(value ?? element.value ?? 0);
                const max = element.max && element.max > 0 ? element.max : 100;
                const percent = Number.isFinite(number)
                  ? Math.max(0, Math.min(100, (number / max) * 100))
                  : 0;
                return (
                  <div
                    key={key}
                    className={cn(
                      "rounded-[10px] border border-[var(--line)] bg-black/10 px-3 py-2",
                      layout === "grid" && "col-span-2",
                      itemClass,
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[9.5px] uppercase tracking-[0.14em] text-faint">
                        {element.label ?? "Progress"}
                      </span>
                      <span className="tabular text-[10px] text-[var(--text-secondary)]">
                        {Math.round(percent)}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full transition-[width] duration-500"
                        style={{ width: `${percent}%`, backgroundColor: accent }}
                      />
                    </div>
                  </div>
                );
              }
              case "badge":
                return (
                  <span
                    key={key}
                    className={cn(
                      "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9.5px]",
                      itemClass,
                    )}
                    style={{
                      borderColor: `${accent}4d`,
                      color: accent,
                      backgroundColor: `${accent}14`,
                    }}
                  >
                    {element.label ?? element.value ?? "Badge"}
                  </span>
                );
              case "list": {
                const list = Array.isArray(value)
                  ? value.map((item) => String(item))
                  : (element.value ?? "").split("|").filter(Boolean);
                return (
                  <div
                    key={key}
                    className={cn(
                      "rounded-[10px] border border-[var(--line)] bg-black/10 px-3 py-2",
                      layout === "grid" && "col-span-2",
                      itemClass,
                    )}
                  >
                    <p className="text-[9.5px] uppercase tracking-[0.14em] text-faint">
                      {element.label ?? "List"}
                    </p>
                    {list.length === 0 ? (
                      <p className="mt-1 text-[11px] text-muted">No items available.</p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {list.slice(0, 8).map((item, itemIndex) => (
                          <li
                            key={`${item}-${itemIndex}`}
                            className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]"
                          >
                            <span
                              className="h-1 w-1 shrink-0 rounded-full"
                              style={{ backgroundColor: accent }}
                            />
                            <span className="truncate">{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              }
              case "divider":
                return (
                  <div
                    key={key}
                    className={cn(
                      "h-px bg-[var(--line)]",
                      layout === "grid" && "col-span-2",
                    )}
                  />
                );
              case "text":
              default:
                return (
                  <div
                    key={key}
                    className={cn(
                      "rounded-[10px] border border-[var(--line)] bg-black/10 px-3 py-2",
                      layout === "grid" && "col-span-2",
                      itemClass,
                    )}
                  >
                    <p className="text-[9.5px] uppercase tracking-[0.14em] text-faint">
                      {element.label ?? "Info"}
                    </p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                      {element.source
                        ? formatRuntimeValue(value, element.format)
                        : (element.value ?? "—")}
                    </p>
                  </div>
                );
            }
          })}
        </div>
      )}
    </div>
  );
}

interface BoundaryProps {
  children: React.ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

/**
 * A failed third-party view must never take down the control center. The view
 * is plain data, so this boundary is a guard, not a security sandbox.
 */
export class PluginPreviewBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("lucent: plugin view failed to render", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex items-start gap-2 rounded-[12px] border border-[#ff8a8a]/20 bg-[#3a1b1b]/40 px-3 py-3 text-[11.5px] text-[#ffb4b4]">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            This plugin view could not be rendered. The rest of Lucent is unaffected.
          </span>
        </div>
      );
    }
    return this.props.children;
  }
}

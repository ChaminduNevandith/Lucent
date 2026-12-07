import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { GripVertical, Settings2, EyeOff, Layers, RefreshCw } from "lucide-react";
import * as Lucide from "lucide-react";
import type { WidgetInstance, WidgetKind } from "../types";
import { widgetDefinition } from "../lib/widgets";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import { useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { cn, hexToRgb } from "../lib/utils";
import { customFontFamily, useCustomFonts } from "../lib/customFonts";

type WidgetResizeDirection =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";
import { ClockWidget } from "./ClockWidget";
import { SystemWidget } from "./SystemWidget";
import { MediaWidget } from "./MediaWidget";
import { WeatherWidget } from "./WeatherWidget";
import { CalendarWidget } from "./CalendarWidget";
import { LauncherWidget } from "./LauncherWidget";
import { MacDockWidget } from "./MacDockWidget";
import { QuickControlsWidget } from "./QuickControlsWidget";
import { PluginWidgetView } from "./PluginWidgetView";

export function WidgetRenderer({
  instance,
  preview = false,
  compact = false,
}: {
  instance: WidgetInstance;
  preview?: boolean;
  compact?: boolean;
}) {
  switch (instance.kind) {
    case "clock":
      return <ClockWidget instance={instance} compact={compact} />;
    case "weekday":
      return <ClockWidget instance={{ ...instance, settings: { ...instance.settings, style: "day" } }} compact={compact} />;
    case "system":
      return <SystemWidget instance={instance} compact={compact} />;
    case "media":
      return <MediaWidget instance={instance} compact={compact} />;
    case "weather":
      return <WeatherWidget instance={instance} preview={preview} compact={compact} />;
    case "calendar":
      return <CalendarWidget instance={instance} compact={compact} />;
    case "launcher":
      return <LauncherWidget instance={instance} preview={preview} compact={compact} />;
    case "macdock":
      return <MacDockWidget instance={instance} preview={preview} />;
    case "quick":
      return <QuickControlsWidget instance={instance} compact={compact} />;
    case "plugin":
      return <PluginWidgetView pluginId={instance.pluginId ?? null} />;
    default:
      return null;
  }
}

function ResizeHandle({
  direction,
  className,
  label,
}: {
  direction: WidgetResizeDirection;
  className: string;
  label: string;
}) {
  const onDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isTauri()) return;
    void getCurrentWindow()
      .startResizeDragging(direction)
      .catch((error) => console.error("Could not resize widget window", error));
  };
  return (
    <div
      role="separator"
      aria-label={label}
      onMouseDown={onDown}
      className={cn("absolute z-30", className)}
    />
  );
}

/**
 * The outer shell of a desktop widget. Dragging is handled explicitly (rather
 * than a full-window drag region) so interactive controls keep working.
 */
export function WidgetSurface({
  instance,
  children,
  preview,
}: {
  instance: WidgetInstance;
  children: React.ReactNode;
  preview?: boolean;
}) {
  useCustomFonts();
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
  const replace = useConfigStore((s) => s.replace);
  const toast = useUiStore((s) => s.toast);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chrome, setChrome] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const dragTimer = useRef<number | null>(null);
  const theme = config.theme;
  const definition = widgetDefinition(instance.kind);
  const sizeIsDefault =
    instance.width === definition.defaultWidth && instance.height === definition.defaultHeight;
  const style = theme.widgetStyle;
  const dayClock = instance.kind === "weekday";
  const macDock = instance.kind === "macdock";
  const dayBackgroundColor = typeof instance.settings.backgroundColor === "string" && /^#[0-9a-fA-F]{6}$/.test(instance.settings.backgroundColor)
    ? instance.settings.backgroundColor : "#1a1d24";
  const widgetAccent =
    typeof instance.settings.accent === "string" ? instance.settings.accent : theme.accent;
  const widgetStyle = typeof instance.settings.surfaceStyle === "string" &&
    ["glass", "solid", "outline", "transparent", "gradient"].includes(instance.settings.surfaceStyle)
      ? instance.settings.surfaceStyle
      : dayClock && typeof instance.settings.dayBackground === "string" &&
        ["glass", "solid", "outline", "transparent", "gradient"].includes(instance.settings.dayBackground)
        ? instance.settings.dayBackground : dayClock ? "transparent" : style;
  const dayBackground = widgetStyle;
  const widgetRadius =
    typeof instance.settings.radius === "number" ? instance.settings.radius : theme.radius;
  const customFont = typeof instance.settings.dayFont === "string" && instance.settings.dayFont !== "default";
  const selectedFont = String(instance.settings.dayFont ?? "default");
  const fontFamilies: Record<string, string> = {
    geometric: "Bahnschrift, sans-serif", orbit: "Bahnschrift, sans-serif", vector: "'Segoe UI Variable Display', sans-serif",
    nexus: "Bahnschrift, sans-serif", horizon: "'Arial Narrow', Arial, sans-serif", pulse: "'Trebuchet MS', sans-serif",
    atlas: "'Segoe UI Variable Display', sans-serif", aero: "Bahnschrift, sans-serif", grid: "Consolas, monospace",
    signal: "Impact, sans-serif", anurati: "Anurati, Bahnschrift, sans-serif",
  };
  const textScale = typeof instance.settings.textScale === "number" ? Math.min(1.5, Math.max(.7, instance.settings.textScale)) : 1;
  const textColor = typeof instance.settings.textColor === "string" && /^#[0-9a-fA-F]{6}$/.test(instance.settings.textColor) ? instance.settings.textColor : undefined;
  const letterSpacing = typeof instance.settings.letterSpacing === "number" ? Math.min(.6, Math.max(0, instance.settings.letterSpacing)) : undefined;

  useEffect(() => {
    if (preview || !isTauri()) return;
    void getCurrentWindow().setShadow(widgetStyle !== "transparent").catch((error) => {
      console.error("Could not update widget window shadow", error);
    });
  }, [preview, widgetStyle]);

  // Persist window geometry after a native move / resize settles.
  useEffect(() => {
    if (preview || !isTauri()) return;
    let unlistenMoved: (() => void) | undefined;
    let unlistenResized: (() => void) | undefined;
    let disposed = false;
    let ready = false;
    const readyTimer = window.setTimeout(() => {
      ready = true;
    }, 900);
    const persist = () => {
      if (!ready || disposed) return;
      if (dragTimer.current) window.clearTimeout(dragTimer.current);
      dragTimer.current = window.setTimeout(() => {
        void commands.persistBounds(getCurrentWindow().label);
      }, 400);
    };
    void getCurrentWindow()
      .onMoved(persist)
      .then((fn) => {
        unlistenMoved = fn;
      });
    void getCurrentWindow()
      .onResized(persist)
      .then((fn) => {
        unlistenResized = fn;
      });
    return () => {
      disposed = true;
      window.clearTimeout(readyTimer);
      if (dragTimer.current) window.clearTimeout(dragTimer.current);
      unlistenMoved?.();
      unlistenResized?.();
    };
  }, [preview]);

  const onMouseDown = useCallback(
    (event: React.MouseEvent) => {
      if (preview || event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest("button, a, input, select, textarea, [data-no-drag], [role=separator]")) return;
      setMenuOpen(false);
      if (!isTauri()) return;
      void getCurrentWindow()
        .startDragging()
        .catch((error) => console.error("Could not move widget window", error));
    },
    [preview],
  );

  const hide = async () => {
    try {
      replace(await commands.setWidgetEnabled(instance.id, false));
      setMenuOpen(false);
    } catch (error) {
      toast("Could not hide widget", errorMessage(error), "error");
    }
  };

  const resetSize = () => {
    update((draft) => {
      const widget = draft.widgets.find((item) => item.id === instance.id);
      if (widget) {
        widget.width = definition.defaultWidth;
        widget.height = definition.defaultHeight;
      }
    });
    setMenuOpen(false);
  };

  const customize = () => {
    void commands.openWidgetSettings(instance.id);
    setMenuOpen(false);
  };

  const oppositeTop = () => {
    update((draft) => {
      const w = draft.widgets.find((x) => x.id === instance.id);
      if (w) w.alwaysOnTop = !w.alwaysOnTop;
    });
    setMenuOpen(false);
  };

  if (preview) {
    return (
      <div
        className={cn(
          "widget-card relative h-full w-full overflow-hidden",
          dayClock && "widget-day",
          macDock && "widget-macdock",
          dayClock && `widget-day-${dayBackground}`,
          !dayClock && widgetStyle === "solid" && "widget-solid",
          !dayClock && widgetStyle === "outline" && "widget-outline",
          !dayClock && widgetStyle === "transparent" && "widget-transparent",
          !dayClock && widgetStyle === "gradient" && "widget-gradient",
          !dayClock && typeof instance.settings.backgroundColor === "string" && "widget-custom-material-color",
          customFont && "widget-custom-font",
          textColor && !dayClock && "widget-custom-color",
          letterSpacing !== undefined && !dayClock && "widget-custom-spacing",
          textScale !== 1 && "widget-text-scale",
        )}
        style={{
          ["--panel-opacity" as string]: String(theme.opacity * instance.opacity),
          ["--radius" as string]: `${widgetRadius}px`,
          ["--accent" as string]: hexToRgb(widgetAccent).join(" "),
          ["--accent-hex" as string]: widgetAccent,
          ["--day-background" as string]: dayBackgroundColor,
          ["--widget-font-family" as string]: selectedFont.startsWith("custom:") ? `${customFontFamily(selectedFont.slice(7))}, sans-serif` : fontFamilies[selectedFont] ?? "inherit",
          ["--widget-text-color" as string]: textColor,
          ["--widget-letter-spacing" as string]: letterSpacing === undefined ? undefined : `${letterSpacing}em`,
          ["--widget-text-scale" as string]: String(textScale),
        }}
      >
        <div className="widget-content h-full w-full">{children}</div>
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className="widget-shell relative h-full w-full select-none"
      onMouseEnter={() => setChrome(true)}
      onMouseLeave={() => {
        setChrome(false);
        setMenuOpen(false);
      }}
      onMouseDown={onMouseDown}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuOpen((v) => !v);
      }}
      style={{ containerType: "inline-size" }}
    >
      <div
        className={cn(
          "widget-card relative h-full w-full overflow-hidden",
          dayClock && "widget-day",
          macDock && "widget-macdock",
          dayClock && `widget-day-${dayBackground}`,
          !dayClock && widgetStyle === "solid" && "widget-solid",
          !dayClock && widgetStyle === "outline" && "widget-outline",
          !dayClock && widgetStyle === "transparent" && "widget-transparent",
          !dayClock && widgetStyle === "gradient" && "widget-gradient",
          !dayClock && typeof instance.settings.backgroundColor === "string" && "widget-custom-material-color",
          customFont && "widget-custom-font",
          textColor && !dayClock && "widget-custom-color",
          letterSpacing !== undefined && !dayClock && "widget-custom-spacing",
          textScale !== 1 && "widget-text-scale",
        )}
        style={{
          ["--panel-opacity" as string]: String(theme.opacity * instance.opacity),
          ["--radius" as string]: `${widgetRadius}px`,
          ["--accent" as string]: hexToRgb(widgetAccent).join(" "),
          ["--accent-hex" as string]: widgetAccent,
          ["--day-background" as string]: dayBackgroundColor,
          ["--widget-font-family" as string]: selectedFont.startsWith("custom:") ? `${customFontFamily(selectedFont.slice(7))}, sans-serif` : fontFamilies[selectedFont] ?? "inherit",
          ["--widget-text-color" as string]: textColor,
          ["--widget-letter-spacing" as string]: letterSpacing === undefined ? undefined : `${letterSpacing}em`,
          ["--widget-text-scale" as string]: String(textScale),
        }}
      >
        {/* Interior light wash keeps the glass readable over bright wallpapers. */}
        {!dayClock && widgetStyle !== "transparent" && <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.055] via-transparent to-black/[0.12]" />}
        {!dayClock && widgetStyle !== "transparent" && <div
          className="pointer-events-none absolute -right-10 -top-14 h-32 w-32 rounded-full opacity-[0.13] blur-2xl"
          style={{ background: "rgb(var(--accent))" }}
        />}
        <div className={cn("widget-content relative h-full w-full", chrome ? "widget-chrome-active" : "")}>
          {children}
        </div>
      </div>

      {chrome && !menuOpen && (
        <div className="absolute right-2.5 top-2.5 z-40 flex items-center gap-1 rounded-full border border-white/10 bg-black/35 p-0.5 backdrop-blur-md">
          <button
            data-no-drag
            onClick={resetSize}
            aria-label="Reset widget size"
            title="Reset widget size"
            disabled={sizeIsDefault}
            className="flex h-6 w-6 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35"
          >
            <RefreshCw size={12} />
          </button>
          <button
            data-no-drag
            onClick={customize}
            aria-label="Customize widget"
            className="flex h-6 w-6 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Settings2 size={12} />
          </button>
          <button
            data-no-drag
            onClick={hide}
            aria-label="Hide widget"
            className="flex h-6 w-6 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white"
          >
            <EyeOff size={12} />
          </button>
        </div>
      )}

      {menuOpen && (
        <div
          className="absolute right-2.5 top-2.5 z-50 w-[190px] overflow-hidden rounded-xl border border-white/12 bg-[#11151a]/95 py-1.5 text-[11.5px] text-white/85 shadow-2xl backdrop-blur-xl"
          data-no-drag
        >
          <div className="flex items-center gap-2 px-3 pb-1.5 pt-1 text-[9px] uppercase tracking-[0.14em] text-white/35">
            <GripVertical size={10} />
            {instance.name}
          </div>
          <MenuItem icon={<RefreshCw size={12} />} label="Reset size" onClick={resetSize} />
          <MenuItem icon={<Settings2 size={12} />} label="Customize…" onClick={customize} />
          <MenuItem icon={<Layers size={12} />} label={instance.alwaysOnTop ? "Unpin from top" : "Pin above windows"} onClick={oppositeTop} />
          <MenuItem icon={<EyeOff size={12} />} label="Hide this widget" onClick={hide} />
        </div>
      )}

      <ResizeHandle
        direction={"East"}
        label="Resize right"
        className="right-0 top-3 bottom-3 w-1 cursor-ew-resize"
      />
      <ResizeHandle
        direction={"South"}
        label="Resize bottom"
        className="bottom-0 left-3 right-3 h-1 cursor-ns-resize"
      />
      <ResizeHandle
        direction={"West"}
        label="Resize left"
        className="left-0 top-3 bottom-3 w-1 cursor-ew-resize"
      />
      <ResizeHandle
        direction={"North"}
        label="Resize top"
        className="top-0 left-3 right-3 h-1 cursor-ns-resize"
      />
      <ResizeHandle
        direction={"SouthEast"}
        label="Resize corner"
        className="bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize"
      />
      <ResizeHandle
        direction={"SouthWest"}
        label="Resize corner"
        className="bottom-0 left-0 h-3.5 w-3.5 cursor-nesw-resize"
      />
      <ResizeHandle
        direction={"NorthEast"}
        label="Resize corner"
        className="right-0 top-0 h-3.5 w-3.5 cursor-nesw-resize"
      />
      <ResizeHandle
        direction={"NorthWest"}
        label="Resize corner"
        className="left-0 top-0 h-3.5 w-3.5 cursor-nwse-resize"
      />
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
}: {
  icon: Lucide.LucideIcon extends never ? never : React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-white/[0.07]"
    >
      <span className="text-white/45">{icon}</span>
      {label}
    </button>
  );
}

/** Small helper used by the dashboard and library thumbnails. */
export function WidgetGlyph({ kind, size = 16 }: { kind: WidgetKind; size?: number }) {
  const def = widgetDefinition(kind);
  const map: Record<WidgetKind, Lucide.LucideIcon> = {
    clock: Lucide.Clock3,
    weekday: Lucide.CalendarDays,
    system: Lucide.Activity,
    media: Lucide.AudioLines,
    weather: Lucide.CloudSun,
    calendar: Lucide.CalendarDays,
    launcher: Lucide.LayoutGrid,
    macdock: Lucide.AppWindow,
    quick: Lucide.SlidersHorizontal,
    plugin: Lucide.Puzzle,
  };
  const Icon = map[kind];
  return <Icon size={size} aria-label={def.name} />;
}

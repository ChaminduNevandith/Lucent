import { useMemo } from "react";
import type { MonitorInfo, WidgetInstance } from "../../types";
import { WidgetGlyph } from "../../widgets/WidgetHost";
import { cn } from "../../lib/utils";

const FALLBACK: MonitorInfo[] = [
  { index: 0, name: "Primary display", x: 0, y: 0, width: 1920, height: 1080, scaleFactor: 1, isPrimary: true },
];

export function DesktopPreview({
  widgets,
  monitors,
  onSelect,
  className,
  showLabels = true,
}: {
  widgets: WidgetInstance[];
  monitors: MonitorInfo[];
  onSelect?: (id: string) => void;
  className?: string;
  showLabels?: boolean;
}) {
  const list = monitors.length ? monitors : FALLBACK;
  const bounds = useMemo(() => {
    const minX = Math.min(...list.map((m) => m.x));
    const minY = Math.min(...list.map((m) => m.y));
    const maxX = Math.max(...list.map((m) => m.x + m.width));
    const maxY = Math.max(...list.map((m) => m.y + m.height));
    return { minX, minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  }, [list]);

  const enabled = widgets.filter((w) => w.enabled);

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-[16px] border border-[var(--line)]",
        className,
      )}
      style={{
        aspectRatio: `${bounds.width} / ${bounds.height}`,
        background:
          "radial-gradient(120% 120% at 15% 10%, rgba(120,160,130,0.14), transparent 50%), radial-gradient(100% 100% at 85% 85%, rgba(80,110,160,0.15), transparent 55%), linear-gradient(140deg, #11151a 0%, #0a0d10 60%, #0d1114 100%)",
      }}
    >
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 60% 40%, rgba(255,255,255,0.16) 0, transparent 45%), radial-gradient(circle at 25% 80%, rgba(255,255,255,0.06) 0, transparent 35%)",
          filter: "blur(30px)",
        }}
      />
      {list.map((monitor) => {
        const left = ((monitor.x - bounds.minX) / bounds.width) * 100;
        const top = ((monitor.y - bounds.minY) / bounds.height) * 100;
        const width = (monitor.width / bounds.width) * 100;
        const height = (monitor.height / bounds.height) * 100;
        return (
          <div
            key={`${monitor.index}-${monitor.name}`}
            className="absolute rounded-[6px] border border-white/[0.09] bg-black/10"
            style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
          >
            <div className="absolute left-2 top-1.5 flex items-center gap-1.5">
              <span className="text-[8px] font-medium uppercase tracking-[0.14em] text-white/25">
                {monitor.isPrimary ? "Primary" : "Display"} {monitor.index + 1}
              </span>
              <span className="hidden text-[8px] tabular text-white/15 sm:inline">
                {monitor.width}×{monitor.height}
              </span>
            </div>
          </div>
        );
      })}

      {enabled.map((widget) => {
        const monitor = list[Math.min(widget.monitor, list.length - 1)] ?? list[0];
        const scale = monitor.scaleFactor || 1;
        const x = ((monitor.x - bounds.minX + widget.x * scale) / bounds.width) * 100;
        const y = ((monitor.y - bounds.minY + widget.y * scale) / bounds.height) * 100;
        const w = (widget.width * scale / bounds.width) * 100;
        const h = (widget.height * scale / bounds.height) * 100;
        const compact = w < 9;
        return (
          <button
            key={widget.id}
            onClick={() => onSelect?.(widget.id)}
            className={cn(
              "group absolute flex flex-col justify-between overflow-hidden rounded-[4px] border border-accent/35 bg-[#0c1110]/80 p-1.5 text-left shadow-[0_6px_18px_-8px_rgba(0,0,0,0.8)] backdrop-blur-sm transition-all duration-200",
              onSelect ? "cursor-pointer hover:border-accent/70 hover:bg-[#121a15]/90" : "cursor-default",
            )}
            style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`, minWidth: 14 }}
            title={`${widget.name} · ${widget.width}×${widget.height}`}
          >
            <div className="flex items-center gap-1 text-accent/80">
              <WidgetGlyph kind={widget.kind} size={compact ? 8 : 9} />
              {showLabels && !compact && (
                <span className="truncate text-[8px] font-medium text-white/55">{widget.name}</span>
              )}
            </div>
            <div className="space-y-[2px]">
              <div className="h-[2px] w-3/4 rounded-full bg-white/20" />
              <div className="h-[2px] w-1/2 rounded-full bg-white/10" />
            </div>
          </button>
        );
      })}

      {enabled.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
          <span className="text-[11px] text-white/40">No surfaces active</span>
          <span className="text-[9px] text-white/20">Add a widget to see your composition</span>
        </div>
      )}
    </div>
  );
}

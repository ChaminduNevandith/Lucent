import { Activity, Cpu, HardDrive, MemoryStick, MoveDown, MoveUp, Thermometer, Zap } from "lucide-react";
import type { Metrics, WidgetInstance } from "../types";
import { useMetrics } from "../hooks/useSystem";
import { formatBytes, formatRate, formatUptime } from "../lib/utils";
import { cn } from "../lib/utils";

function toneFor(value: number | null): string {
  if (value == null) return "rgba(255,255,255,0.2)";
  if (value >= 88) return "#ff9a8c";
  if (value >= 70) return "#f0d58c";
  return "rgb(var(--accent))";
}

function Bar({ value, active = true }: { value: number | null; active?: boolean }) {
  return (
    <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.08]">
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{
          width: `${Math.min(100, Math.max(0, value ?? 0))}%`,
          background: active ? toneFor(value) : "rgba(255,255,255,0.16)",
        }}
      />
    </div>
  );
}

export function SystemWidget({ instance, compact }: { instance: WidgetInstance; compact?: boolean }) {
  const s = instance.settings;
  const { metrics, live } = useMetrics(true);
  return <SystemBody s={s} metrics={metrics} live={live} compact={compact} />;
}

function SystemBody({
  s,
  metrics,
  live,
  compact,
}: {
  s: Record<string, unknown>;
  metrics: Metrics;
  live: boolean;
  compact?: boolean;
}) {
  const showTemp = s.showTemp === true;
  const showGpu = s.showGpu !== false;
  const showNetwork = s.showNetwork !== false;
  const showDisk = s.showDisk !== false;
  const temp = metrics.cpuTemp;
  const gpu = metrics.gpu;

  return (
    <div className={cn("flex h-full w-full flex-col", compact ? "p-4" : "p-[5.2cqw]")}>
      <div className="mb-[3.6cqw] flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/40" style={{ fontSize: "3cqw" }}>
          <Activity size={12} strokeWidth={1.8} />
          <span className="font-semibold uppercase tracking-[0.18em]">Vitals</span>
        </div>
        <span className="flex items-center gap-1.5" style={{ fontSize: "2.8cqw" }}>
          <span className={cn("h-1.5 w-1.5 rounded-full", live ? "bg-accent animate-pulse-soft" : "bg-white/25")} />
          <span className="uppercase tracking-[0.12em] text-white/30">{live ? "Live" : "Wait"}</span>
        </span>
      </div>

      <div className="grid flex-1 grid-cols-2 gap-x-[4cqw] gap-y-[3cqw]">
        {s.showCpu !== false && (
          <Metric
            icon={<Cpu size={11} />}
            label="CPU"
            value={`${Math.round(metrics.cpu)}%`}
            percent={metrics.cpu}
            accent
          />
        )}
        {s.showRam !== false && (
          <Metric
            icon={<MemoryStick size={11} />}
            label="Memory"
            value={`${Math.round(metrics.ramPercent)}%`}
            percent={metrics.ramPercent}
            sub={metrics.ramTotal > 0 ? `${formatBytes(metrics.ramUsed)} / ${formatBytes(metrics.ramTotal)}` : undefined}
          />
        )}
        {showGpu && (
          <Metric
            icon={<Zap size={11} />}
            label="GPU"
            value={gpu == null ? "—" : `${Math.round(gpu)}%`}
            percent={gpu}
            sub={gpu == null ? "Unavailable" : undefined}
          />
        )}
        {showTemp && (
          <Metric
            icon={<Thermometer size={11} />}
            label="Temp"
            value={temp == null ? "—" : `${Math.round(temp)}°`}
            percent={temp == null ? null : Math.min(100, (temp / 100) * 100)}
            sub={temp == null ? "Not exposed" : "Package"}
            accent={false}
          />
        )}
      </div>

      {showNetwork && (
        <div className="mt-[3cqw] flex items-center gap-4 border-t border-white/[0.07] pt-[2.6cqw]">
          <span className="flex items-center gap-1 text-white/70" style={{ fontSize: "3.4cqw" }}>
            <MoveDown size={11} className="text-accent/80" />
            <span className="tabular font-medium">{formatRate(metrics.downloadBps)}</span>
          </span>
          <span className="flex items-center gap-1 text-white/55" style={{ fontSize: "3.4cqw" }}>
            <MoveUp size={11} className="text-white/35" />
            <span className="tabular font-medium">{formatRate(metrics.uploadBps)}</span>
          </span>
        </div>
      )}

      {showDisk && (
        <div className="mt-[2.4cqw]">
          <div className="mb-[1.2cqw] flex items-center justify-between text-white/45" style={{ fontSize: "2.9cqw" }}>
            <span className="flex items-center gap-1.5">
              <HardDrive size={10} />
              System drive
            </span>
            <span className="tabular">
              {metrics.diskTotal > 0
                ? `${formatBytes(metrics.diskTotal - metrics.diskUsed)} free`
                : "—"}
            </span>
          </div>
          <Bar
            value={metrics.diskTotal > 0 ? (metrics.diskUsed / metrics.diskTotal) * 100 : 0}
            active={false}
          />
        </div>
      )}

      <div className="mt-[2.6cqw] flex items-center justify-between text-white/25" style={{ fontSize: "2.7cqw" }}>
        <span className="tabular">uptime {formatUptime(metrics.uptimeSecs)}</span>
        <span className="tabular">{(metrics.intervalMs / 1000).toFixed(0)}s sample</span>
      </div>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  percent,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  percent: number | null;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-white/40" style={{ fontSize: "2.9cqw" }}>
          <span className={cn(accent && "text-accent")}>{icon}</span>
          <span className="uppercase tracking-[0.13em]">{label}</span>
        </span>
        <span className="tabular font-medium text-white/85" style={{ fontSize: "4cqw" }}>
          {value}
        </span>
      </div>
      <div className="mt-[1.4cqw]">
        <Bar value={percent} active={percent != null} />
      </div>
      {sub && (
        <p className="mt-[0.9cqw] truncate tabular text-white/25" style={{ fontSize: "2.5cqw" }}>
          {sub}
        </p>
      )}
    </div>
  );
}

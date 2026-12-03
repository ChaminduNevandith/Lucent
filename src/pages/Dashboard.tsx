import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Blocks,
  ChevronRight,
  Cpu,
  Eye,
  Gauge,
  HardDrive,
  LayoutTemplate,
  MemoryStick,
  MoveDown,
  MoveUp,
  Palette,
  Pause,
  Play,
  Plus,
  Sparkles,
  Zap,
} from "lucide-react";
import type { WidgetInstance } from "../types";
import { useConfig } from "../stores/config";
import { useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { useMetrics, useMonitors } from "../hooks/useSystem";
import { formatBytes, formatRate, formatUptime } from "../lib/utils";
import { widgetDefinition, themePresets } from "../lib/widgets";
import { applyPreset, findPreset } from "../lib/presets";
import { Button } from "../components/ui/Button";
import { Panel, SectionHeader } from "../components/ui/Panel";
import { Sparkline } from "../components/ui/Charts";
import { Toggle } from "../components/ui/Toggle";
import { DesktopPreview } from "../components/dashboard/DesktopPreview";
import { WidgetGlyph } from "../widgets/WidgetHost";
import { cn } from "../lib/utils";
import { commands, errorMessage } from "../lib/tauri";

export function DashboardPage() {
  const config = useConfig();
  const update = useConfigStore((s) => s.update);
  const replace = useConfigStore((s) => s.replace);
  const setPage = useUiStore((s) => s.setPage);
  const openWidgetDrawer = useUiStore((s) => s.openWidgetDrawer);
  const toast = useUiStore((s) => s.toast);
  const monitors = useMonitors();
  const { metrics, live } = useMetrics(true);
  const [history, setHistory] = useState<{ cpu: number[]; ram: number[]; net: number[] }>({
    cpu: [],
    ram: [],
    net: [],
  });

  useEffect(() => {
    if (!metrics.timestamp) return;
    setHistory((prev) => ({
      cpu: [...prev.cpu, metrics.cpu].slice(-44),
      ram: [...prev.ram, metrics.ramPercent].slice(-44),
      net: [...prev.net, (metrics.downloadBps + metrics.uploadBps) / 1024].slice(-44),
    }));
  }, [metrics.timestamp, metrics.cpu, metrics.ramPercent, metrics.downloadBps, metrics.uploadBps]);

  const enabled = config.widgets.filter((w) => w.enabled);
  const activeLayout = config.layouts.find((l) => l.id === config.activeLayout);
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const result = [] as typeof themePresets;
    [...config.recentThemes, ...[...themePresets.map((p) => p.key)]].forEach((key) => {
      const preset = findPreset(config, key);
      if (preset && !seen.has(preset.key)) {
        seen.add(preset.key);
        result.push(preset);
      }
    });
    return result.slice(0, 4);
  }, [config]);

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 5) return "Late light";
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  })();

  const toggleWidget = (widget: WidgetInstance) => {
    update((draft) => {
      const w = draft.widgets.find((x) => x.id === widget.id);
      if (w) w.enabled = !w.enabled;
    });
    const enabled = !widget.enabled;
    void commands
      .setWidgetEnabled(widget.id, enabled)
      .then((next) => replace(next))
      .catch((error) => toast("Could not update widget", errorMessage(error), "error"));
    toast(
      widget.enabled ? `${widget.name} removed from desktop` : `${widget.name} placed on desktop`,
      widget.enabled ? "You can restore it from the widget library." : "Drag it anywhere; position is saved.",
      "success",
    );
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Hero */}
      <div className="grid grid-cols-12 gap-4">
        <Panel className="relative col-span-12 overflow-hidden px-7 py-6 lg:col-span-8">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 right-0 h-40 w-40 rounded-full border border-white/[0.05]" />
          <div className="relative flex flex-col justify-between gap-8 lg:flex-row">
            <div className="max-w-[420px]">
              <div className="flex items-center gap-2">
                <span className="chip border-accent/20 bg-accent/[0.06] text-accent/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent accent-dot" />
                  {activeLayout ? activeLayout.name : "Unsaved composition"}
                </span>
                <span className="text-[10px] text-faint">
                  {monitors.length || 1} display{(monitors.length || 1) > 1 ? "s" : ""}
                </span>
              </div>
              <h2 className="mt-5 font-display text-[34px] font-light leading-[1.08] tracking-[-0.045em] text-[var(--text-primary)]">
                {greeting}.
                <br />
                <span className="text-[var(--text-secondary)]">Your desktop is {enabled.length > 0 ? "composed" : "a blank canvas"}.</span>
              </h2>
              <p className="mt-3 max-w-sm text-[12.5px] leading-relaxed text-muted">
                {enabled.length > 0
                  ? `${enabled.length} surface${enabled.length > 1 ? "s" : ""} resting on your desktop. Every pixel rendered natively by WebView2, orchestrated by Rust.`
                  : "Place your first widget. Lucent keeps it lightweight, quiet and exactly where you left it."}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button variant="primary" size="md" onClick={() => setPage("widgets")}>
                  <Plus size={14} />
                  Add a widget
                </Button>
                <Button variant="secondary" size="md" onClick={() => setPage("appearance")}>
                  <Palette size={14} />
                  Tune appearance
                </Button>
              </div>
            </div>

            <div className="relative w-full max-w-[290px] self-center">
              <div className="mb-2 flex items-center justify-between text-[9px] uppercase tracking-[0.16em] text-faint">
                <span>Desktop composition</span>
                <span className="flex items-center gap-1.5">
                  <span className={cn("h-1.5 w-1.5 rounded-full", live ? "bg-accent" : "bg-white/20")} />
                  {live ? "live" : "idle"}
                </span>
              </div>
              <DesktopPreview
                widgets={config.widgets}
                monitors={monitors}
                onSelect={(id) => openWidgetDrawer(id)}
                className="shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]"
              />
              <div className="mt-2 flex items-center justify-between text-[9px] text-faint">
                <span>{metrics.intervalMs / 1000}s telemetry</span>
                <button
                  onClick={() => setPage("layouts")}
                  className="flex items-center gap-1 text-[9px] text-[var(--text-secondary)] transition-colors hover:text-accent"
                >
                  Manage layouts <ChevronRight size={10} />
                </button>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 flex flex-col p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-faint">System</p>
              <h3 className="mt-1 font-display text-[16px] font-medium tracking-tight">Live vitals</h3>
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--text-secondary)]">
              <Activity size={10} className="text-accent" />
              {live ? "connected" : "waiting"}
            </div>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-2.5">
            <Vital
              icon={<Cpu size={12} />}
              label="Processor"
              value={`${Math.round(metrics.cpu)}%`}
              hint={metrics.cpuTemp ? `${Math.round(metrics.cpuTemp)}°C` : "usage"}
              values={history.cpu}
            />
            <Vital
              icon={<MemoryStick size={12} />}
              label="Memory"
              value={`${Math.round(metrics.ramPercent)}%`}
              hint={metrics.ramTotal > 0 ? formatBytes(metrics.ramUsed) : "—"}
              values={history.ram}
            />
            <Vital
              icon={<Zap size={12} />}
              label="Graphics"
              value={metrics.gpu == null ? "—" : `${Math.round(metrics.gpu)}%`}
              hint={metrics.gpu == null ? "not exposed" : "engine peak"}
              values={[]}
            />
            <Vital
              icon={<HardDrive size={12} />}
              label="Storage"
              value={
                metrics.diskTotal > 0
                  ? `${Math.round((metrics.diskUsed / metrics.diskTotal) * 100)}%`
                  : "—"
              }
              hint={metrics.diskTotal > 0 ? `${formatBytes(metrics.diskTotal - metrics.diskUsed)} free` : "—"}
              values={[]}
            />
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl border border-[var(--line)] bg-white/[0.02] px-3 py-2">
            <div className="flex items-center gap-3 text-[10px]">
              <span className="flex items-center gap-1 text-[var(--text-secondary)]">
                <MoveDown size={11} className="text-accent/70" />
                <span className="tabular">{formatRate(metrics.downloadBps)}</span>
              </span>
              <span className="flex items-center gap-1 text-[var(--text-tertiary)]">
                <MoveUp size={11} />
                <span className="tabular">{formatRate(metrics.uploadBps)}</span>
              </span>
            </div>
            <span className="text-[9px] tabular text-faint">up {formatUptime(metrics.uptimeSecs)}</span>
          </div>
        </Panel>
      </div>

      {/* Composition + active surfaces */}
      <div className="grid grid-cols-12 gap-4">
        <Panel className="col-span-12 p-5 xl:col-span-7">
          <SectionHeader
            eyebrow="Canvas"
            title="Desktop layout"
            description="Widgets live on a bottom-most desktop layer. Their position is restored per monitor after restart."
            action={
              <Button variant="ghost" size="sm" onClick={() => setPage("layouts")}>
                <LayoutTemplate size={13} /> Layouts
              </Button>
            }
          />
          <div className="mt-5 grid gap-5 md:grid-cols-[1.55fr_1fr]">
            <DesktopPreview widgets={config.widgets} monitors={monitors} onSelect={openWidgetDrawer} />
            <div className="flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-white/[0.02] px-3 py-2.5">
                  <span className="text-[10.5px] text-muted">Active surfaces</span>
                  <span className="tabular text-[13px] font-medium">{enabled.length}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-white/[0.02] px-3 py-2.5">
                  <span className="text-[10.5px] text-muted">Displays</span>
                  <span className="tabular text-[13px] font-medium">{monitors.length || 1}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-white/[0.02] px-3 py-2.5">
                  <span className="text-[10.5px] text-muted">Refresh</span>
                  <span className="text-[11px] font-medium capitalize">
                    {config.settings.performanceMode}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-accent/15 bg-accent/[0.045] p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-medium text-accent/90">
                  <Gauge size={11} /> Performance first
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                  One shared sampler feeds every widget. Sampling pauses when no widget is visible
                  {config.settings.performanceMode === "performance" ? " and runs at a reduced 2.5s cadence." : "."}
                </p>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 p-5 xl:col-span-5">
          <SectionHeader
            eyebrow="Surfaces"
            title="On your desktop"
            action={
              <Button variant="ghost" size="sm" onClick={() => setPage("widgets")}>
                <Blocks size={13} /> Library
              </Button>
            }
          />
          <div className="mt-4 space-y-1.5">
            {config.widgets.map((widget) => {
              const def = widgetDefinition(widget.kind);
              return (
                <div
                  key={widget.id}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                    widget.enabled
                      ? "border-[var(--line)] bg-white/[0.025] hover:bg-white/[0.045]"
                      : "border-transparent opacity-55 hover:bg-white/[0.02] hover:opacity-80",
                  )}
                >
                  <div
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                      widget.enabled
                        ? "border-accent/20 bg-accent/[0.07] text-accent/90"
                        : "border-[var(--line)] bg-white/[0.02] text-[var(--text-tertiary)]",
                    )}
                  >
                    <WidgetGlyph kind={widget.kind} size={14} />
                  </div>
                  <button
                    onClick={() => openWidgetDrawer(widget.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-[12px] font-medium">{widget.name}</p>
                    <p className="truncate text-[10px] text-faint">
                      {def.tagline} · {widget.width}×{widget.height}
                    </p>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="hidden text-[9px] text-faint sm:block">
                      {widget.enabled ? "on" : "off"}
                    </span>
                    <Toggle
                      checked={widget.enabled}
                      onChange={() => toggleWidget(widget)}
                      label={`Toggle ${widget.name}`}
                    />
                    <button
                      onClick={() => openWidgetDrawer(widget.id)}
                      aria-label={`Configure ${widget.name}`}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition-all hover:bg-white/[0.06] hover:text-[var(--text-primary)] group-hover:opacity-100"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* Quick actions + themes */}
      <div className="grid grid-cols-12 gap-4">
        <Panel className="col-span-12 p-5 lg:col-span-5">
          <SectionHeader eyebrow="Shortcuts" title="Quick customization" />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <QuickAction
              icon={<Palette size={15} />}
              title="Appearance"
              hint="Color, blur, type"
              onClick={() => setPage("appearance")}
            />
            <QuickAction
              icon={<LayoutTemplate size={15} />}
              title="Save layout"
              hint={activeLayout?.name ?? "New arrangement"}
              onClick={() => setPage("layouts")}
            />
            <QuickAction
              icon={<Plus size={15} />}
              title="Add widget"
              hint={`${config.widgets.length} in library`}
              onClick={() => setPage("widgets")}
            />
            <QuickAction
              icon={config.settings.animations ? <Pause size={15} /> : <Play size={15} />}
              title={config.settings.animations ? "Pause motion" : "Resume motion"}
              hint={config.settings.animations ? "Animations on" : "Animations off"}
              onClick={() => {
                update((draft) => {
                  draft.settings.animations = !draft.settings.animations;
                });
                toast(
                  config.settings.animations ? "Animations paused" : "Animations resumed",
                  "This also affects transitions in widget windows.",
                );
              }}
            />
          </div>
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-white/[0.02] px-3.5 py-3">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-accent/70" />
            <p className="text-[10.5px] leading-relaxed text-muted">
              Tip: drag any widget by its surface. Resize from the edges. Right-click for quick
              actions — every change is persisted immediately.
            </p>
          </div>
        </Panel>

        <Panel className="col-span-12 p-5 lg:col-span-7">
          <SectionHeader
            eyebrow="Palette"
            title="Recent themes"
            description="Curated material systems. Applying one updates every widget window instantly."
            action={
              <Button variant="ghost" size="sm" onClick={() => setPage("appearance")}>
                All themes <ArrowRight size={12} />
              </Button>
            }
          />
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {recent.map((preset) => {
              const active = config.theme.preset === preset.key;
              return (
                <button
                  key={preset.key}
                  onClick={() => {
                    update((draft) => applyPreset(draft, preset));
                    toast(`${preset.name} applied`, preset.tagline, "success");
                  }}
                  className={cn(
                    "group overflow-hidden rounded-xl border text-left transition-all",
                    active
                      ? "border-accent/45 ring-1 ring-accent/20"
                      : "border-[var(--line)] hover:border-white/20",
                  )}
                >
                  <div
                    className="relative h-16"
                    style={{
                      background: `radial-gradient(90% 120% at 20% 10%, ${preset.accent}30, transparent 60%), linear-gradient(145deg, ${preset.mode === "dark" ? "#12161a" : "#e9eae4"}, ${preset.mode === "dark" ? "#080a0c" : "#d9dbd4"})`,
                    }}
                  >
                    <div className="absolute inset-x-3 bottom-2 top-2 rounded-md border border-white/15 bg-white/[0.06] backdrop-blur-sm" />
                    <span
                      className="absolute right-3 top-3 h-2 w-2 rounded-full"
                      style={{ background: preset.accent, boxShadow: `0 0 10px ${preset.accent}88` }}
                    />
                  </div>
                  <div className="flex items-center justify-between px-2.5 py-2">
                    <span className="text-[11px] font-medium">{preset.name}</span>
                    {active && <Eye size={11} className="text-accent" />}
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Vital({
  icon,
  label,
  value,
  hint,
  values,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  values: number[];
}) {
  return (
    <div className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--line)] bg-white/[0.018] px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.12em] text-faint">
          <span className="text-[var(--text-tertiary)]">{icon}</span>
          {label}
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div>
          <span className="tabular font-display text-[20px] font-light leading-none tracking-tight">
            {value}
          </span>
          <span className="ml-1.5 text-[9px] text-faint">{hint}</span>
        </div>
        <div className="h-7 w-12 opacity-80">
          <Sparkline values={values.length > 1 ? values : []} height={26} />
        </div>
      </div>
    </div>
  );
}

function QuickAction({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex items-start gap-3 rounded-xl border border-[var(--line)] bg-white/[0.018] p-3 text-left transition-all hover:border-white/[0.14] hover:bg-white/[0.04]"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white/[0.03] text-[var(--text-secondary)] transition-colors group-hover:text-accent">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[11.5px] font-medium">{title}</span>
        <span className="mt-0.5 block truncate text-[9.5px] text-faint">{hint}</span>
      </span>
    </button>
  );
}

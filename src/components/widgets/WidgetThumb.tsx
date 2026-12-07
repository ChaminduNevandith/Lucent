import type { WidgetKind } from "../../types";
import { CalendarDays, CloudSun, LayoutGrid, Puzzle, SlidersHorizontal } from "lucide-react";
import { useClock } from "../../hooks/useSystem";

/** Abstract, dependency-free miniatures for library cards. */
export function WidgetThumb({ kind }: { kind: WidgetKind }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0b0e10]">
      <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_20%_0%,rgb(var(--accent)/0.13),transparent_55%),radial-gradient(100%_100%_at_90%_100%,rgba(120,150,200,0.08),transparent_50%)]" />
      <div className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,.3)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.3)_1px,transparent_1px)] [background-size:22px_22px]" />
      <div className="relative flex h-full w-full flex-col justify-center px-5 py-4">
        {kind === "clock" && <ClockThumb />}
        {kind === "weekday" && <div className="text-center font-light uppercase tracking-[0.28em] text-white/90" style={{ fontFamily: "Bahnschrift, sans-serif", fontSize: 25 }}>Friday</div>}
        {kind === "system" && <SystemThumb />}
        {kind === "media" && <MediaThumb />}
        {kind === "weather" && <WeatherThumb />}
        {kind === "calendar" && <CalendarThumb />}
        {kind === "launcher" && <LauncherThumb />}
        {kind === "macdock" && <div className="mx-auto flex items-center gap-1.5 rounded-2xl border border-white/30 bg-white/20 p-2 backdrop-blur-md"><span className="h-8 w-8 rounded-lg bg-blue-400" /><span className="h-8 w-8 rounded-lg bg-orange-400" /><span className="h-8 w-8 rounded-lg bg-purple-400" /><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/60 text-xl text-slate-700">+</span></div>}
        {kind === "quick" && <QuickThumb />}
        {kind === "plugin" && <PluginThumb />}
      </div>
    </div>
  );
}

function PluginThumb() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/[0.08] text-accent/75">
        <Puzzle size={20} strokeWidth={1.4} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 text-[8px] uppercase tracking-[0.18em] text-accent/60">
          Declarative plugin
        </div>
        <div className="h-2 w-4/5 rounded-full bg-white/25" />
        <div className="mt-1.5 h-1.5 w-3/5 rounded-full bg-white/10" />
      </div>
    </div>
  );
}

function ClockThumb() {
  const now = useClock(false);
  return (
    <div>
      <div className="flex items-center gap-1.5 text-[8px] uppercase tracking-[0.2em] text-white/25">
        <span className="h-1 w-1 rounded-full bg-accent" /> Local time
      </div>
      <p className="clock-editorial mt-1.5 text-[38px] leading-none text-white/90">
        {new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false }).format(now)}
      </p>
      <p className="mt-1.5 text-[9px] text-white/35">
        {new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(now)}
      </p>
    </div>
  );
}

function SystemThumb() {
  const rows = [
    { label: "CPU", width: "42%", active: true },
    { label: "MEM", width: "63%", active: false },
    { label: "GPU", width: "28%", active: false },
  ];
  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between text-[8px] uppercase tracking-[0.18em] text-white/25">
        <span>Vitals</span>
        <span className="flex items-center gap-1"><span className="h-1 w-1 rounded-full bg-accent" /> live</span>
      </div>
      {rows.map((row) => (
        <div key={row.label} className="mb-1.5">
          <div className="mb-1 flex justify-between text-[8px] text-white/35">
            <span>{row.label}</span>
            <span className="text-white/20">—</span>
          </div>
          <div className="h-[2px] rounded-full bg-white/10">
            <div className="h-full rounded-full" style={{ width: row.width, background: row.active ? "rgb(var(--accent))" : "rgba(255,255,255,0.25)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function MediaThumb() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent/25 to-white/[0.03]">
        <div className="h-8 w-8 rounded-full border border-white/20 bg-black/40" />
        <div className="absolute h-2 w-2 rounded-full bg-accent/80" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 text-[7px] uppercase tracking-[0.2em] text-accent/60">Now playing</div>
        <div className="h-2 w-4/5 rounded-full bg-white/25" />
        <div className="mt-1.5 h-1.5 w-1/2 rounded-full bg-white/10" />
        <div className="mt-3 flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full border border-white/15" />
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent/90">
            <span className="ml-[1px] h-0 w-0 border-y-[2.5px] border-l-[4px] border-y-transparent border-l-black" />
          </span>
          <span className="h-3.5 w-3.5 rounded-full border border-white/15" />
        </div>
      </div>
    </div>
  );
}

function WeatherThumb() {
  return (
    <div className="flex items-center justify-between">
      <div>
        <div className="text-[8px] uppercase tracking-[0.16em] text-white/25">Atmos</div>
        <div className="mt-1 text-[30px] font-light leading-none text-white/85">—°</div>
        <div className="mt-1 text-[8.5px] text-accent/60">Open-Meteo · cached</div>
      </div>
      <CloudSun size={38} strokeWidth={1} className="text-accent/60" />
    </div>
  );
}

function CalendarThumb() {
  const now = new Date();
  const days = Array.from({ length: 21 }, (_, i) => i + 1);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[11px] font-medium text-white/75">
          {now.toLocaleDateString(undefined, { month: "long" })}
        </span>
        <span className="text-[8px] uppercase tracking-[0.14em] text-accent/60">{now.getFullYear()}</span>
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {days.map((d) => (
          <span
            key={d}
            className={
              d === now.getDate()
                ? "flex h-3 w-3 items-center justify-center rounded-full bg-accent/90 text-[6px] text-black"
                : "flex h-3 w-3 items-center justify-center text-[7px] text-white/30"
            }
          >
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

function LauncherThumb() {
  return (
    <div className="w-full">
      <div className="flex h-5 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2">
        <span className="text-[8px] text-white/20">Search applications</span>
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {["N", "T", "S", "C", "P"].map((letter, i) => (
          <div key={letter} className="flex flex-col items-center gap-1">
            <div
              className="flex aspect-square w-full max-w-6 items-center justify-center rounded-md border border-white/10 text-[7px] text-white/50"
              style={{ background: i === 0 ? "rgba(var(--accent)/0.18)" : "rgba(255,255,255,0.04)" }}
            >
              {letter}
            </div>
            <div className="h-[2px] w-4 rounded-full bg-white/10" />
          </div>
        ))}
      </div>
    </div>
  );
}

function QuickThumb() {
  return (
    <div className="w-full space-y-3">
      {[62, 80].map((v, i) => (
        <div key={i}>
          <div className="mb-1.5 flex justify-between text-[8px] text-white/35">
            <span>{i === 0 ? "Volume" : "Brightness"}</span>
            <span className="text-white/20">—</span>
          </div>
          <div className="relative h-[3px] rounded-full bg-white/10">
            <div className="h-full rounded-full bg-accent/70" style={{ width: `${v}%` }} />
            <div className="absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-white" style={{ left: `${v}%` }} />
          </div>
        </div>
      ))}
      <div className="flex gap-2 pt-1 text-white/25">
        <LayoutGrid size={11} />
        <SlidersHorizontal size={11} />
        <CalendarDays size={11} />
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AppWindow,
  Check,
  Crosshair,
  Layers,
  MapPin,
  Monitor,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import type { AppEntry, CustomFont, GeoResult, WidgetInstance } from "../../types";
import { commands, errorMessage, isTauri } from "../../lib/tauri";
import { useConfigStore } from "../../stores/config";
import { useUiStore } from "../../stores/ui";
import { useMonitors } from "../../hooks/useSystem";
import { widgetDefinition } from "../../lib/widgets";
import { uid } from "../../lib/utils";
import { Modal } from "../ui/Modal";
import { Button, IconButton } from "../ui/Button";
import { Toggle } from "../ui/Toggle";
import { Slider } from "../ui/Toggle";
import { Field, Select, SettingRow, TextInput } from "../ui/Field";
import { WidgetPreviewFrame } from "./WidgetPreviewFrame";
import { cn } from "../../lib/utils";
import { refreshCustomFonts } from "../../lib/customFonts";

export function WidgetConfigurator() {
  const selected = useUiStore((s) => s.widgetDrawer);
  const openDrawer = useUiStore((s) => s.openWidgetDrawer);
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
  const replace = useConfigStore((s) => s.replace);
  const toast = useUiStore((s) => s.toast);
  const setPage = useUiStore((s) => s.setPage);
  const monitors = useMonitors();
  const instance = config.widgets.find((w) => w.id === selected);
  const [alignmentTarget, setAlignmentTarget] = useState("");
  const [customFonts, setCustomFonts] = useState<CustomFont[]>([]);

  useEffect(() => {
    if (!selected || !isTauri()) return;
    void refreshCustomFonts().then(setCustomFonts).catch((error) => console.error("Could not load fonts", error));
  }, [selected]);

  const patch = (fn: (w: WidgetInstance) => void) => {
    if (!instance) return;
    update((draft) => {
      const w = draft.widgets.find((x) => x.id === instance.id);
      if (w) fn(w);
    });
  };

  const setSetting = (key: string, value: unknown) => {
    patch((w) => {
      w.settings = { ...w.settings, [key]: value };
    });
  };

  const uploadFont = async () => {
    try {
      const selectedFile = await open({ title: "Import a font", multiple: false, filters: [{ name: "Font files", extensions: ["ttf", "otf"] }] });
      if (typeof selectedFile !== "string") return;
      const font = await commands.importFont(selectedFile);
      setCustomFonts(await refreshCustomFonts());
      setSetting("dayFont", `custom:${font.id}`);
      toast(`${font.name} imported`, "The font is ready for your widgets.", "success");
    } catch (error) { toast("Could not import font", errorMessage(error), "error"); }
  };

  const removeFont = async (font: CustomFont) => {
    try {
      await commands.deleteFont(font.id);
      update((draft) => {
        for (const widget of draft.widgets) {
          if (widget.settings.dayFont === `custom:${font.id}`) widget.settings.dayFont = widget.kind === "weekday" ? "geometric" : "default";
        }
      });
      setCustomFonts(await refreshCustomFonts());
      toast(`${font.name} removed`, "Widgets using it now use their default font.", "success");
    } catch (error) { toast("Could not delete font", errorMessage(error), "error"); }
  };

  const remove = async () => {
    if (!instance) return;
    if (!window.confirm(`Remove ${instance.name} from your composition?`)) return;
    try {
      if (isTauri()) {
        replace(await commands.removeWidget(instance.id));
      } else {
        update((draft) => {
          draft.widgets = draft.widgets.filter((w) => w.id !== instance.id);
        });
      }
      openDrawer(null);
      toast(`${instance.name} removed`, "Add it again any time from the library.", "success");
    } catch (error) {
      toast("Could not remove widget", errorMessage(error), "error");
    }
  };

  const setEnabled = async (enabled: boolean) => {
    if (!instance) return;
    if (!isTauri()) {
      patch((widget) => { widget.enabled = enabled; });
      return;
    }
    try {
      replace(await commands.setWidgetEnabled(instance.id, enabled));
    } catch (error) {
      toast("Could not update widget", errorMessage(error), "error");
    }
  };

  if (!instance) return null;
  const def = widgetDefinition(instance.kind);
  const accent = typeof instance.settings.accent === "string" ? instance.settings.accent : config.theme.accent;
  const surfaceStyle = typeof instance.settings.surfaceStyle === "string"
    ? instance.settings.surfaceStyle
    : instance.kind === "weekday" && typeof instance.settings.dayBackground === "string"
      ? instance.settings.dayBackground
      : instance.kind === "weekday" ? "transparent" : config.theme.widgetStyle;
  const radius = typeof instance.settings.radius === "number"
    ? instance.settings.radius
    : config.theme.radius;
  const alignmentPeers = config.widgets.filter((widget) => widget.enabled && widget.id !== instance.id && widget.monitor === instance.monitor);
  const alignmentPeer = alignmentPeers.find((widget) => widget.id === alignmentTarget) ?? alignmentPeers[0];
  const alignToPeer = (edge: "left" | "centerX" | "right" | "top" | "centerY" | "bottom") => {
    if (!alignmentPeer) return;
    patch((widget) => {
      if (edge === "left") widget.x = alignmentPeer.x;
      if (edge === "centerX") widget.x = Math.round(alignmentPeer.x + (alignmentPeer.width - widget.width) / 2);
      if (edge === "right") widget.x = alignmentPeer.x + alignmentPeer.width - widget.width;
      if (edge === "top") widget.y = alignmentPeer.y;
      if (edge === "centerY") widget.y = Math.round(alignmentPeer.y + (alignmentPeer.height - widget.height) / 2);
      if (edge === "bottom") widget.y = alignmentPeer.y + alignmentPeer.height - widget.height;
    });
  };

  return (
    <Modal
      open={Boolean(instance)}
      onClose={() => openDrawer(null)}
      title={`${instance.name}`}
      description={`${def.tagline} · every change is saved automatically`}
      size="xl"
      className="max-w-[980px]"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={remove} className="mr-auto text-[#ffb4b4]/80 hover:text-[#ffb4b4]">
            <Trash2 size={12} /> Remove
          </Button>
          <span className="mr-2 text-[10px] text-faint">Configuration persists locally</span>
          <Button variant="primary" size="sm" onClick={() => openDrawer(null)}>
            Done
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[1.02fr_1fr]">
        <div className="space-y-4">
          <WidgetPreviewFrame instance={instance} maxHeight={330} />
          <div className="flex flex-wrap gap-1.5">
            <ToggleChip
              active={instance.enabled}
              label={instance.enabled ? "On desktop" : "Disabled"}
              onClick={() => void setEnabled(!instance.enabled)}
            />
            <ToggleChip
              active={instance.alwaysOnTop}
              label="Pin above"
              onClick={() => patch((w) => { w.alwaysOnTop = !w.alwaysOnTop; })}
            />
            <ToggleChip
              active={instance.clickThrough}
              label="Click-through"
              onClick={() => patch((w) => { w.clickThrough = !w.clickThrough; })}
            />
            <ToggleChip
              active={instance.desktopLevel}
              label="Desktop layer"
              onClick={() => patch((w) => { w.desktopLevel = !w.desktopLevel; })}
            />
            <ToggleChip
              active={!instance.desktopLevel && !instance.alwaysOnTop}
              label="Normal"
              onClick={() => patch((w) => { w.desktopLevel = false; w.alwaysOnTop = false; })}
            />
          </div>
          <p className="text-[10px] leading-relaxed text-faint">
            <Layers size={10} className="mr-1 inline" />
            Desktop layer keeps the window at the bottom of the z-order without replacing Explorer or
            the taskbar. Click-through makes the window ignore the mouse — re-enable it here.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Width" hint="logical px">
              <TextInput
                type="number"
                min={def.minWidth}
                max={1600}
                value={instance.width}
                onChange={(e) =>
                  patch((w) => { w.width = Math.max(def.minWidth, Number(e.target.value) || def.defaultWidth); })
                }
              />
            </Field>
            <Field label="Height" hint="logical px">
              <TextInput
                type="number"
                min={def.minHeight}
                max={1200}
                value={instance.height}
                onChange={(e) =>
                  patch((w) => { w.height = Math.max(def.minHeight, Number(e.target.value) || def.defaultHeight); })
                }
              />
            </Field>
            <div className="col-span-2 flex items-center justify-between gap-3">
              <Button
                variant="ghost"
                size="sm"
                disabled={instance.width === def.defaultWidth && instance.height === def.defaultHeight}
                onClick={() => patch((w) => {
                  w.width = def.defaultWidth;
                  w.height = def.defaultHeight;
                })}
              >
                <RefreshCw size={11} /> Reset size
              </Button>
            </div>
            <Field label="X position" hint="from monitor edge">
              <TextInput
                type="number"
                value={instance.x}
                onChange={(e) => patch((w) => { w.x = Number(e.target.value) || 0; })}
              />
            </Field>
            <Field label="Y position" hint="from monitor edge">
              <TextInput
                type="number"
                value={instance.y}
                onChange={(e) => patch((w) => { w.y = Number(e.target.value) || 0; })}
              />
            </Field>
          </div>
          <div className="space-y-3 rounded-xl border border-[var(--line)] p-3">
            <SettingRow title="Snap when moved" description="Snap this widget to an 8 px grid after dragging." control={<Toggle checked={instance.settings.snapToGrid === true} onChange={(v) => setSetting("snapToGrid", v)} label="Snap to grid" />} />
            <Button variant="secondary" size="sm" onClick={() => patch((widget) => { widget.x = Math.round(widget.x / 8) * 8; widget.y = Math.round(widget.y / 8) * 8; })}>Snap position now</Button>
            {alignmentPeer && <>
              <Field label="Align with widget"><Select value={alignmentPeer.id} onChange={(e) => setAlignmentTarget(e.target.value)}>{alignmentPeers.map((peer) => <option key={peer.id} value={peer.id}>{peer.name}</option>)}</Select></Field>
              <div className="flex flex-wrap gap-1.5">
                {([ ["left", "Left"], ["centerX", "Center X"], ["right", "Right"], ["top", "Top"], ["centerY", "Center Y"], ["bottom", "Bottom"] ] as const).map(([edge, label]) => <Button key={edge} variant="secondary" size="sm" onClick={() => alignToPeer(edge)}>{label}</Button>)}
              </div>
            </>}
          </div>
        </div>

        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Display">
              <Select
                value={instance.monitor}
                onChange={(e) => patch((w) => { w.monitor = Number(e.target.value); })}
              >
                {(monitors.length ? monitors : [{ index: 0, name: "Primary display" }]).map((m) => (
                  <option key={m.index} value={m.index}>
                    {m.name || `Display ${m.index + 1}`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Widget opacity" hint={`${Math.round(instance.opacity * 100)}%`}>
              <div className="flex h-9 items-center">
                <Slider
                  label="Widget opacity"
                  min={0.2}
                  max={1}
                  step={0.02}
                  value={instance.opacity}
                  onChange={(v) => patch((w) => { w.opacity = v; })}
                  format={(v) => `${Math.round(v * 100)}%`}
                />
              </div>
            </Field>
            <Field label="Widget accent">
              <div className="flex h-9 items-center gap-2 rounded-lg border border-[var(--line)] px-2">
                <input
                  type="color"
                  aria-label="Widget accent color"
                  value={accent}
                  onChange={(e) => setSetting("accent", e.target.value)}
                  className="h-6 w-8 cursor-pointer"
                />
                <span className="font-mono text-[10px] text-faint">{accent.toUpperCase()}</span>
              </div>
            </Field>
            <Field label="Widget material">
              <Select
                value={surfaceStyle}
                onChange={(e) => setSetting("surfaceStyle", e.target.value)}
              >
                <option value="glass">Glass</option>
                <option value="solid">Solid</option>
                <option value="outline">Outline</option>
                <option value="transparent">No background</option>
                <option value="gradient">Gradient</option>
              </Select>
            </Field>
            <Field label="Material color"><input type="color" aria-label="Widget material color" value={typeof instance.settings.backgroundColor === "string" ? instance.settings.backgroundColor : "#1a1d24"} onChange={(e) => setSetting("backgroundColor", e.target.value)} /></Field>
            <Field label="Font style">
              <Select value={typeof instance.settings.dayFont === "string" ? instance.settings.dayFont : "default"} onChange={(e) => setSetting("dayFont", e.target.value)}>
                {instance.kind !== "weekday" && <option value="default">Widget default</option>}
                {[["geometric", "Geometric"], ["orbit", "Orbit"], ["vector", "Vector"], ["nexus", "Nexus"], ["horizon", "Horizon"], ["pulse", "Pulse"], ["atlas", "Atlas"], ["aero", "Aero"], ["grid", "Grid"], ["signal", "Signal"], ["anurati", "Anurati"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                {customFonts.map((font) => <option key={font.id} value={`custom:${font.id}`}>{font.name}</option>)}
              </Select>
            </Field>
            <div className="col-span-2 space-y-2 rounded-xl border border-[var(--line)] p-3">
              <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-medium">My fonts</span><Button variant="secondary" size="sm" onClick={() => void uploadFont()}>Upload font</Button></div>
              {customFonts.length === 0 ? <p className="text-[10px] text-faint">Add a .ttf or .otf file to use it in widgets.</p> : customFonts.map((font) => <div key={font.id} className="flex items-center justify-between gap-2 text-[11px]"><span className="min-w-0 truncate">{font.name}</span><IconButton onClick={() => void removeFont(font)} aria-label={`Delete ${font.name}`} title={`Delete ${font.name}`} className="h-6 w-6"><Trash2 size={12} /></IconButton></div>)}
            </div>
            <Field label="Text scale" hint={`${Math.round((typeof instance.settings.textScale === "number" ? instance.settings.textScale : 1) * 100)}%`}>
              <Slider label="Widget text scale" min={0.7} max={1.5} step={0.05} value={typeof instance.settings.textScale === "number" ? instance.settings.textScale : 1} onChange={(v) => setSetting("textScale", v)} format={(v) => `${Math.round(v * 100)}%`} />
            </Field>
            <Field label="Text color"><input type="color" aria-label="Widget text color" value={typeof instance.settings.textColor === "string" ? instance.settings.textColor : "#ffffff"} onChange={(e) => setSetting("textColor", e.target.value)} /></Field>
            <Field label="Letter spacing" hint={`${typeof instance.settings.letterSpacing === "number" ? instance.settings.letterSpacing : 0} em`}>
              <Slider label="Widget letter spacing" min={0} max={0.6} step={0.01} value={typeof instance.settings.letterSpacing === "number" ? instance.settings.letterSpacing : 0} onChange={(v) => setSetting("letterSpacing", v)} format={(v) => `${v.toFixed(2)} em`} />
            </Field>
            <Field label="Corner radius" hint={`${radius}px`}>
              <div className="flex h-9 items-center">
                <Slider
                  label="Widget corner radius"
                  min={8}
                  max={36}
                  value={radius}
                  onChange={(v) => setSetting("radius", v)}
                  format={(v) => `${v}px`}
                />
              </div>
            </Field>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-white/[0.018] px-4">
            <SettingRow
              title="Desktop layer"
              description="Keep below normal windows, above the wallpaper."
              control={
                <Toggle
                  label="Desktop layer"
                  checked={instance.desktopLevel}
                  onChange={(v) => patch((w) => { w.desktopLevel = v; })}
                />
              }
            />
            <SettingRow
              title="Always on top"
              description="Overrides desktop layer. Useful for a floating HUD."
              control={
                <Toggle
                  label="Always on top"
                  checked={instance.alwaysOnTop}
                  onChange={(v) => patch((w) => { w.alwaysOnTop = v; })}
                />
              }
            />
            <SettingRow
              title="Click-through"
              description="Mouse events pass through the widget to the desktop."
              control={
                <Toggle
                  label="Click-through"
                  checked={instance.clickThrough}
                  onChange={(v) => patch((w) => { w.clickThrough = v; })}
                />
              }
            />
          </div>

          <div>
            <p className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              <Crosshair size={11} /> {def.name} settings
            </p>
            {instance.kind === "clock" && <ClockSettings instance={instance} set={setSetting} />}
            {instance.kind === "weekday" && <WeekdaySettings instance={instance} set={setSetting} />}
            {instance.kind === "system" && <SystemSettings instance={instance} set={setSetting} />}
            {instance.kind === "media" && <MediaSettings instance={instance} set={setSetting} />}
            {instance.kind === "weather" && <WeatherSettings instance={instance} set={setSetting} />}
            {instance.kind === "calendar" && <CalendarSettings instance={instance} set={setSetting} />}
            {instance.kind === "launcher" && <LauncherSettings instance={instance} />}
            {instance.kind === "macdock" && <LauncherSettings instance={instance} macDock />}
            {instance.kind === "quick" && <QuickSettings instance={instance} set={setSetting} />}
            {instance.kind === "plugin" && (
              <div className="space-y-3 rounded-xl border border-[var(--line)] bg-white/[0.025] p-3">
                <p className="text-[11px] leading-relaxed text-muted">
                  This view is supplied as validated plugin data. Configure plugin-specific
                  options from the Marketplace; size, placement and desktop behavior are managed
                  here.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPage("marketplace");
                    openDrawer(null);
                  }}
                >
                  Open Marketplace
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ToggleChip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] transition-colors",
        active
          ? "border-accent/30 bg-accent/[0.08] text-accent/90"
          : "border-[var(--line)] text-[var(--text-tertiary)] hover:border-white/20 hover:text-[var(--text-secondary)]",
      )}
    >
      {active && <Check size={10} />}
      {label}
    </button>
  );
}

function useSettings(instance: WidgetInstance) {
  const s = instance.settings;
  return {
    bool: (key: string, fallback = false) => (s[key] === undefined ? fallback : Boolean(s[key])),
    str: (key: string, fallback = "") => (typeof s[key] === "string" ? (s[key] as string) : fallback),
    num: (key: string, fallback = 0) => (typeof s[key] === "number" ? (s[key] as number) : fallback),
  };
}

function ClockSettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[
          { key: "editorial", label: "Editorial", className: "font-light" },
          { key: "mono", label: "Monospace", className: "font-mono" },
          { key: "minimal", label: "Minimal", className: "font-semibold" },
        ].map((style) => (
          <button
            key={style.key}
            onClick={() => set("style", style.key)}
            className={cn(
              "rounded-xl border px-2 py-3 text-center transition-colors",
              s.str("style", "editorial") === style.key
                ? "border-accent/35 bg-accent/[0.06]"
                : "border-[var(--line)] hover:bg-white/[0.03]",
            )}
          >
            <span className={cn("block text-[19px] tracking-tight", style.className)}>12:34</span>
            <span className="mt-1 block text-[9px] text-faint">{style.label}</span>
          </button>
        ))}
      </div>
      <SettingRow title="24-hour clock" description="Use your locale's 24-hour representation." control={<Toggle checked={s.bool("hour24", true)} onChange={(v) => set("hour24", v)} label="24 hour" />} />
      <SettingRow title="Show seconds" description="Ticks once per second instead of once per minute." control={<Toggle checked={s.bool("showSeconds", false)} onChange={(v) => set("showSeconds", v)} label="Show seconds" />} />
      <SettingRow title="Show date" description="Weekday, month and day beneath the time." control={<Toggle checked={s.bool("showDate", true)} onChange={(v) => set("showDate", v)} label="Show date" />} />
      <Field label="Date style">
        <Select value={s.str("dateStyle", "long")} onChange={(e) => set("dateStyle", e.target.value)}>
          <option value="long">Weekday, month, day</option>
          <option value="short">Short weekday</option>
          <option value="numeric">Numeric</option>
        </Select>
      </Field>
    </div>
  );
}

function WeekdaySettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  return <div className="space-y-4">
  <Field label="Font size" hint={`${s.num("fontSize", 10)}% of widget width`}>
    <Slider label="Weekday font size" min={5} max={22} step={0.5} value={s.num("fontSize", 10)} onChange={(v) => set("fontSize", v)} format={(v) => `${v}%`} />
  </Field>
  <SettingRow title="Show full date" control={<Toggle checked={s.bool("showFullDate", false)} onChange={(v) => set("showFullDate", v)} label="Show full date" />} />
  </div>;
}

function SystemSettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  const rows = [
    ["showCpu", "CPU usage", true],
    ["showRam", "Memory usage", true],
    ["showGpu", "GPU usage", true],
    ["showNetwork", "Network throughput", true],
    ["showDisk", "System drive", true],
    ["showTemp", "CPU temperature", false],
  ] as const;
  return (
    <div className="space-y-0 rounded-xl border border-[var(--line)] bg-white/[0.018] px-4">
      {rows.map(([key, label, fallback]) => (
        <SettingRow
          key={key}
          title={label}
          control={<Toggle checked={s.bool(key, fallback)} onChange={(v) => set(key, v)} label={label} />}
        />
      ))}
      <p className="py-3 text-[10px] leading-relaxed text-faint">
        Temperature is queried from the Windows ACPI thermal zone every 30s when available. Desktops
        frequently do not expose it; “Not exposed” is a hardware limitation, not a Lucent error. GPU
        usage uses native PDH performance counters.
      </p>
    </div>
  );
}

function MediaSettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  return (
    <div className="rounded-xl border border-[var(--line)] bg-white/[0.018] px-4">
      <SettingRow title="Album artwork" description="Cached per track; fetched from the Windows media session." control={<Toggle checked={s.bool("showArtwork", true)} onChange={(v) => set("showArtwork", v)} label="Artwork" />} />
      <SettingRow title="Progress bar" description="Elapsed and total playback time." control={<Toggle checked={s.bool("showProgress", true)} onChange={(v) => set("showProgress", v)} label="Progress" />} />
      <p className="py-3 text-[10px] text-faint">
        Uses Windows Global System Media Transport Controls. No media service connection, account or
        audio is created by Lucent.
      </p>
    </div>
  );
}

function WeatherSettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  const config = useConfigStore((st) => st.config);
  const update = useConfigStore((st) => st.update);
  const toast = useUiStore((st) => st.toast);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const location = instance.settings.location as GeoResult | null;

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    let disposed = false;
    setSearching(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void commands
        .searchLocation(query)
        .then((list) => { if (!disposed) setResults(list.slice(0, 5)); })
        .catch((err) => { if (!disposed) setError(errorMessage(err)); })
        .finally(() => { if (!disposed) setSearching(false); });
    }, 420);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const choose = (geo: GeoResult) => {
    const loc = { name: geo.name, country: geo.country, admin1: geo.admin1, latitude: geo.latitude, longitude: geo.longitude };
    set("location", loc);
    update((draft) => { draft.weather = loc; });
    setQuery("");
    setResults([]);
    toast("Weather location set", `${geo.name}${geo.country ? `, ${geo.country}` : ""} · cached forecasts`);
  };

  return (
    <div className="space-y-4">
      <div>
        <Field label="Location" hint="Open-Meteo geocoding">
          <div className="relative">
            <Search size={12} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={location ? `${location.name}${location.country ? `, ${location.country}` : ""}` : "Search a city…"}
              className="pl-8"
            />
          </div>
        </Field>
        {location && !query && (
          <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-accent/75">
            <MapPin size={10} /> {location.name}
            <span className="text-faint">· {location.latitude.toFixed(2)}, {location.longitude.toFixed(2)}</span>
          </div>
        )}
        {(results.length > 0 || searching || error) && (
          <div className="mt-2 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--bg-elevated)]/90">
            {searching && <p className="px-3 py-2 text-[10.5px] text-faint">Searching locations…</p>}
            {error && <p className="px-3 py-2 text-[10.5px] text-[#ffb4b4]">{error}</p>}
            {results.map((geo) => (
              <button
                key={`${geo.latitude}-${geo.longitude}`}
                onClick={() => choose(geo)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] transition-colors hover:bg-white/[0.06]"
              >
                <span>
                  {geo.name}
                  <span className="text-faint"> · {[geo.admin1, geo.country].filter(Boolean).join(", ")}</span>
                </span>
                <Pin size={10} className="text-faint" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Units">
          <Select value={s.str("units", "metric")} onChange={(e) => set("units", e.target.value)}>
            <option value="metric">Metric · °C</option>
            <option value="imperial">Imperial · °F</option>
          </Select>
        </Field>
        <Field label="Location label" hint="optional">
          <TextInput
            value={config.weather?.name ?? location?.name ?? ""}
            onChange={(e) => {
              if (location) set("location", { ...location, name: e.target.value });
            }}
            placeholder="City"
          />
        </Field>
      </div>
      <div className="rounded-xl border border-[var(--line)] bg-white/[0.018] px-4">
        <SettingRow title="Short forecast" description="Four-day strip inside the widget." control={<Toggle checked={s.bool("forecast", true)} onChange={(v) => set("forecast", v)} label="Forecast" />} />
        <p className="py-3 text-[10px] leading-relaxed text-faint">
          Weather requests only run when a location exists. Responses are cached for 15 minutes in
          memory, and failed requests never display invented data.
        </p>
      </div>
    </div>
  );
}

function CalendarSettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  return (
    <div className="rounded-xl border border-[var(--line)] bg-white/[0.018] px-4">
      <SettingRow title="Week starts on Monday" description="ISO-style week layout." control={<Toggle checked={s.bool("weekStartsMonday", true)} onChange={(v) => set("weekStartsMonday", v)} label="Week starts Monday" />} />
      <p className="py-3 text-[10px] text-faint">
        Calendar events are not connected in this release. The widget never shows sample events as if
        they were real.
      </p>
    </div>
  );
}

function LauncherSettings({ instance, macDock = false }: { instance: WidgetInstance; macDock?: boolean }) {
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
  const toast = useUiStore((s) => s.toast);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [scanned, setScanned] = useState(false);
  const s = useSettings(instance);
  const pinnedIds = (instance.settings.shortcutIds as string[] | undefined) ?? [];
  const pinned = config.shortcuts.filter((a) => pinnedIds.includes(a.id));

  const scan = async (refresh: boolean) => {
    setLoading(true);
    try {
      const list = await commands.listApps(refresh);
      setApps(list);
      setScanned(true);
    } catch (error) {
      toast("Start Menu scan failed", errorMessage(error), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (scanned) return;
    void scan(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const add = (app: AppEntry) => {
    update((draft) => {
      let shortcut = draft.shortcuts.find((x) => x.path === app.path);
      if (!shortcut) {
        shortcut = { id: uid("app"), name: app.name, path: app.path, group: app.group || "Apps" };
        draft.shortcuts.push(shortcut);
      }
      const w = draft.widgets.find((x) => x.id === instance.id);
      if (!w) return;
      const ids = (w.settings.shortcutIds as string[] | undefined) ?? [];
      if (!ids.includes(shortcut.id)) {
        w.settings = { ...w.settings, shortcutIds: [...ids, shortcut.id].slice(0, 16) };
      }
    });
  };

  const remove = (id: string) => {
    update((draft) => {
      const w = draft.widgets.find((x) => x.id === instance.id);
      if (!w) return;
      const ids = (w.settings.shortcutIds as string[] | undefined) ?? [];
      w.settings = { ...w.settings, shortcutIds: ids.filter((x) => x !== id) };
    });
  };

  const setIcon = (id: string, icon: string) => {
    update((draft) => {
      const shortcut = draft.shortcuts.find((x) => x.id === id);
      if (shortcut) shortcut.icon = icon.slice(0, 2);
    });
  };

  const groups = Array.from(new Set(config.shortcuts.map((s) => s.group)));
  const filtered = apps
    .filter((a) => !pinned.some((p) => p.path === a.path))
    .filter((a) => a.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 8);

  return (
    <div className="space-y-4">
      <Field label="Icon size" hint={`${s.num("iconSize", macDock ? 58 : 54)}px`}>
        <Slider label={`${macDock ? "Mac Dock" : "Dock"} icon size`} min={32} max={72} step={2}
          value={s.num("iconSize", macDock ? 58 : 54)}
          onChange={(v) => update((draft) => { const widget = draft.widgets.find((item) => item.id === instance.id); if (widget) widget.settings.iconSize = v; })}
          format={(v) => `${v}px`} />
      </Field>
      {macDock ? <Field label="Apps shown in dock" hint={`${s.num("maxApps", 8)} apps`}>
        <Slider label="Maximum Mac Dock apps" min={3} max={16} step={1} value={s.num("maxApps", 8)} onChange={(v) => update((draft) => { const widget = draft.widgets.find((item) => item.id === instance.id); if (widget) widget.settings.maxApps = v; })} format={(v) => `${v}`} />
      </Field> : <div className="grid grid-cols-2 gap-3">
        <Field label="Columns" hint={`${s.num("columns", 5)}`}>
          <div className="flex h-9 items-center">
            <Slider label="Columns" min={3} max={8} value={s.num("columns", 5)} onChange={(v) => update((draft) => { const w = draft.widgets.find((x) => x.id === instance.id); if (w) w.settings = { ...w.settings, columns: v }; })} format={(v) => `${v}`} />
          </div>
        </Field>
        <Field label="Shortcut group">
          <Select
            value={s.str("group", "All")}
            onChange={(e) => update((draft) => { const w = draft.widgets.find((x) => x.id === instance.id); if (w) w.settings = { ...w.settings, group: e.target.value }; })}
          >
            <option value="All">All groups</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
        </Field>
      </div>}

      {!macDock && <SettingRow title="Search bar" description="Search installed apps in place." control={<Toggle checked={s.bool("showSearch", true)} onChange={(v) => update((draft) => { const w = draft.widgets.find((x) => x.id === instance.id); if (w) w.settings = { ...w.settings, showSearch: v }; })} label="Search" />} />}

      {pinned.length > 0 && (
        <div className="rounded-xl border border-[var(--line)]">
          <p className="border-b border-[var(--line)] px-3 py-2 text-[9.5px] uppercase tracking-[0.14em] text-faint">
            Pinned · {pinned.length}
          </p>
          <div className="max-h-[160px] overflow-y-auto p-1.5">
            {pinned.map((shortcut) => (
              <div key={shortcut.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                <TextInput
                  value={shortcut.icon ?? ""}
                  onChange={(e) => setIcon(shortcut.id, e.target.value)}
                  placeholder={shortcut.name.slice(0, 1)}
                  className="h-7 w-10 shrink-0 px-0 text-center"
                  maxLength={2}
                  aria-label={`Icon for ${shortcut.name}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px]">{shortcut.name}</p>
                  <p className="truncate text-[9px] text-faint">{shortcut.group}</p>
                </div>
                <IconButton onClick={() => remove(shortcut.id)} aria-label={`Unpin ${shortcut.name}`} className="h-6 w-6">
                  <PinOff size={11} />
                </IconButton>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-medium">Add installed apps</span>
          <Button variant="ghost" size="sm" onClick={() => void scan(true)} disabled={loading}>
            <RefreshCw size={11} className={cn(loading && "animate-spin")} /> Rescan
          </Button>
        </div>
        <div className="relative mb-2">
          <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter applications" className="h-8 pl-8" />
        </div>
        <div className="max-h-[190px] overflow-y-auto rounded-xl border border-[var(--line)]">
          {loading && <p className="px-3 py-3 text-[10.5px] text-faint">Loading installed apps…</p>}
          {!loading && filtered.length === 0 && (
            <p className="px-3 py-3 text-[10.5px] text-faint">No more matching applications.</p>
          )}
          {filtered.map((app) => (
            <button
              key={app.id}
              onClick={() => add(app)}
              className="flex w-full items-center gap-2 border-b border-[var(--line)] px-2.5 py-2 text-left transition-colors last:border-0 hover:bg-white/[0.04]"
            >
              <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-md border border-[var(--line)] text-[var(--text-tertiary)]">{app.icon ? <img src={app.icon} alt="" className="h-5 w-5 object-contain" /> : <AppWindow size={11} />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px]">{app.name}</span>
                <span className="block truncate text-[9px] text-faint">{app.group}</span>
              </span>
              <PlusBadge />
            </button>
          ))}
        </div>
        <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
          Apps are discovered from Windows and launched through the Windows shell.
        </p>
      </div>
    </div>
  );
}

function PlusBadge() {
  return (
    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-[var(--line)] text-[var(--text-tertiary)]">
      <Monitor size={10} />
    </span>
  );
}

function QuickSettings({ instance, set }: { instance: WidgetInstance; set: (k: string, v: unknown) => void }) {
  const s = useSettings(instance);
  const links = (instance.settings.links as string[] | undefined) ?? ["network", "bluetooth", "power", "display"];
  const allLinks = [
    ["network", "Network"],
    ["bluetooth", "Bluetooth"],
    ["power", "Power"],
    ["display", "Display"],
    ["sound", "Sound"],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--line)] bg-white/[0.018] px-4">
        <SettingRow title="Volume" description="Real Windows Core Audio endpoint volume." control={<Toggle checked={s.bool("showVolume", true)} onChange={(v) => set("showVolume", v)} label="Volume" />} />
        <SettingRow title="Brightness" description="Only appears as adjustable when the display exposes DDC/CI or WMI brightness." control={<Toggle checked={s.bool("showBrightness", true)} onChange={(v) => set("showBrightness", v)} label="Brightness" />} />
        <SettingRow title="Settings links" description="Open native Windows settings pages." control={<Toggle checked={s.bool("showLinks", true)} onChange={(v) => set("showLinks", v)} label="Links" />} />
      </div>
      <div>
        <p className="mb-2 text-[11px] font-medium">Shortcut links</p>
        <div className="flex flex-wrap gap-1.5">
          {allLinks.map(([key, label]) => {
            const active = links.includes(key);
            return (
              <button
                key={key}
                onClick={() =>
                  set("links", active ? links.filter((l) => l !== key) : [...links, key])
                }
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[10px] transition-colors",
                  active
                    ? "border-accent/30 bg-accent/[0.07] text-accent/90"
                    : "border-[var(--line)] text-faint hover:text-[var(--text-secondary)]",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import { Check, Droplets, Layers, Moon, Palette, Plus, Save, Sun, Trash2, Type, Wand2 } from "lucide-react";
import type { GlassTreatment, ThemeConfig, ThemeMode, WidgetStyle } from "../types";
import { applyThemeVars } from "../hooks/useTheme";
import { useConfig, useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { themePresets, fontOptions, widgetDefinition } from "../lib/widgets";
import { applyPreset, findPreset, makeCustomPreset } from "../lib/presets";
import { Button } from "../components/ui/Button";
import { Panel, SectionHeader } from "../components/ui/Panel";
import { Field, Select, SettingRow } from "../components/ui/Field";
import { Slider, Toggle } from "../components/ui/Toggle";
import { Modal } from "../components/ui/Modal";
import { TextInput } from "../components/ui/Field";
import { WidgetPreviewFrame } from "../components/widgets/WidgetPreviewFrame";
import { cn, rgba } from "../lib/utils";
import type { WidgetInstance } from "../types";

const accents = ["#B6F09C", "#7CC7FF", "#FFB27A", "#C2B0FF", "#FF9EB5", "#E8D48B", "#F5F7F2"];

const styles: { key: WidgetStyle; label: string; description: string }[] = [
  { key: "glass", label: "Glass", description: "Translucent surfaces with depth." },
  { key: "solid", label: "Solid", description: "Opacity without backdrop cost." },
  { key: "outline", label: "Outline", description: "Bare edges, maximum wallpaper." },
];

export function AppearancePage() {
  const config = useConfig();
  const update = useConfigStore((s) => s.update);
  const toast = useUiStore((s) => s.toast);
  const [saveOpen, setSaveOpen] = useState(false);
  const [themeName, setThemeName] = useState("");
  const [customAccent, setCustomAccent] = useState(config.theme.accent);
  const [previewBase, setPreviewBase] = useState<ThemeConfig | null>(null);
  const [previousTheme, setPreviousTheme] = useState<ThemeConfig | null>(null);
  const theme = config.theme;

  const clock = config.widgets.find((w) => w.kind === "clock") ?? config.widgets[0];
  const def = widgetDefinition("clock");
  const sample: WidgetInstance = useMemo(
    () =>
      clock
        ? { ...clock, width: def.defaultWidth, height: def.defaultHeight }
        : {
            id: "sample-clock",
            kind: "clock",
            name: def.name,
            enabled: false,
            monitor: 0,
            x: 0,
            y: 0,
            width: def.defaultWidth,
            height: def.defaultHeight,
            desktopLevel: true,
            alwaysOnTop: false,
            clickThrough: false,
            opacity: 1,
            settings: { ...def.defaultSettings },
          },
    [clock, def],
  );

  const setTheme = (patch: Partial<typeof theme>) => {
    update((draft) => {
      draft.theme = { ...draft.theme, ...patch };
      if (!("preset" in patch) && patch.accent) draft.theme.preset = "custom";
    });
  };

  const presets = useMemo(
    () => [...themePresets, ...config.customThemes],
    [config.customThemes],
  );

  const apply = (key: string) => {
    const preset = findPreset(config, key);
    if (!preset) return;
    setPreviousTheme(theme);
    setPreviewBase(null);
    update((draft) => applyPreset(draft, preset));
    toast(`${preset.name} applied`, "Theme variables pushed to every window.", "success");
  };

  const previewPreset = (key: string) => {
    const preset = findPreset(config, key);
    if (!preset) return;
    if (!previewBase) setPreviewBase(theme);
    const previewed: ThemeConfig = {
      ...theme,
      mode: preset.mode,
      accent: preset.accent,
      opacity: preset.opacity,
      blur: preset.blur,
      widgetStyle: preset.widgetStyle,
      glassTreatment: preset.glassTreatment ?? theme.glassTreatment ?? "tinted",
      fontFamily: preset.fontFamily ?? theme.fontFamily,
      preset: preset.key,
    };
    applyThemeVars(
      previewed,
      config.settings.animations,
      config.settings.performanceMode,
      config.settings.motionPreset,
      config.settings.motionSpeed,
    );
    toast(`Previewing ${preset.name}`, "Click Apply to keep or Cancel to restore.");
  };

  const cancelPreview = () => {
    if (!previewBase) return;
    applyThemeVars(
      previewBase,
      config.settings.animations,
      config.settings.performanceMode,
      config.settings.motionPreset,
      config.settings.motionSpeed,
    );
    setPreviewBase(null);
    toast("Preview cancelled", "Previous appearance restored.");
  };

  const restorePrevious = () => {
    if (!previousTheme) return;
    const prev = previousTheme;
    setPreviousTheme(null);
    update((draft) => {
      draft.theme = prev;
    });
    toast("Previous theme restored", "Your earlier theme is active again.", "success");
  };

  const saveTheme = () => {
    const name = themeName.trim();
    if (!name) return;
    const preset = makeCustomPreset(name, {
      ...config,
      theme: { ...config.theme, accent: customAccent },
    });
    update((draft) => {
      draft.theme = { ...draft.theme, accent: customAccent, preset: preset.key };
      draft.customThemes.push(preset);
      draft.recentThemes = [preset.key, ...draft.recentThemes.filter((k) => k !== preset.key)].slice(0, 6);
    });
    setThemeName("");
    setSaveOpen(false);
    toast("Theme saved", `“${name}” is now available in your palette.`, "success");
  };

  const openSaveTheme = () => {
    setCustomAccent(theme.accent);
    setSaveOpen(true);
  };

  const deleteCustom = (key: string, name: string) => {
    update((draft) => {
      draft.customThemes = draft.customThemes.filter((t) => t.key !== key);
      draft.recentThemes = draft.recentThemes.filter((k) => k !== key);
      if (draft.theme.preset === key) draft.theme.preset = "custom";
    });
    toast(`${name} deleted`, "Your current appearance was left unchanged.");
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <SectionHeader
          eyebrow="Design system"
          title="Material, color and typography"
          description="Applies to Lucent’s Control Center, dock, widgets, and wallpaper controls; the Windows taskbar, Start menu, File Explorer, and third-party apps remain unchanged."
        />
        <div className="flex flex-wrap items-center gap-2">
          {previewBase && (
            <>
              <Button variant="primary" size="md" onClick={() => apply("liquid-glass")}>
                <Check size={14} /> Apply Liquid Glass
              </Button>
              <Button variant="ghost" size="md" onClick={cancelPreview}>
                Cancel preview
              </Button>
            </>
          )}
          {!previewBase && previousTheme && (
            <Button variant="ghost" size="md" onClick={restorePrevious}>
              Restore previous theme
            </Button>
          )}
          {!previewBase && theme.preset !== "liquid-glass" && (
            <Button variant="ghost" size="md" onClick={() => previewPreset("liquid-glass")}>
              <Droplets size={14} /> Preview Liquid Glass
            </Button>
          )}
          <Button variant="primary" size="md" onClick={openSaveTheme}>
            <Save size={14} /> Save as theme
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 space-y-4 xl:col-span-7">
          <Panel className="p-5">
            <SectionHeader
              eyebrow="Presets"
              title="Curated materials"
              description="Each preset changes mode, accent, opacity, blur and widget material together."
            />
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {presets.map((preset) => {
                const active = theme.preset === preset.key;
                const isCustom = preset.key.startsWith("custom-");
                return (
                  <div
                    key={preset.key}
                    className={cn(
                      "group relative overflow-hidden rounded-xl border text-left transition-all",
                      active ? "border-accent/50 ring-1 ring-accent/20" : "border-[var(--line)] hover:border-white/20",
                    )}
                  >
                    <button onClick={() => apply(preset.key)} className="w-full text-left">
                      <div
                        className="relative h-[76px]"
                        style={{
                          background: `radial-gradient(110% 130% at 25% 0%, ${preset.accent}38, transparent 58%), linear-gradient(145deg, ${preset.mode === "dark" ? "#13181c" : "#ecece6"}, ${preset.mode === "dark" ? "#07090b" : "#d6d8d0"})`,
                        }}
                      >
                        <div className="absolute inset-x-3 bottom-2.5 top-2.5 rounded-md border border-white/15 bg-white/[0.07] backdrop-blur-sm" />
                        <div className="absolute inset-x-5 bottom-4 top-4 flex flex-col justify-between">
                          <div className="h-1 w-8 rounded-full bg-white/30" />
                          <div>
                            <div className="h-2 w-10 rounded-full" style={{ background: preset.accent }} />
                            <div className="mt-1 h-1 w-6 rounded-full bg-white/20" />
                          </div>
                        </div>
                        <span
                          className="absolute right-3 top-3 h-2 w-2 rounded-full"
                          style={{ background: preset.accent, boxShadow: `0 0 10px ${preset.accent}99` }}
                        />
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <div>
                          <p className="text-[11px] font-medium">{preset.name}</p>
                          <p className="text-[9px] text-faint">{preset.tagline}</p>
                        </div>
                        {active && <Check size={12} className="text-accent" />}
                      </div>
                    </button>
                    {isCustom && (
                      <button
                        onClick={() => deleteCustom(preset.key, preset.name)}
                        aria-label={`Delete ${preset.name}`}
                        className="absolute right-1.5 bottom-1.5 flex h-5 w-5 items-center justify-center rounded text-white/20 opacity-0 transition-all hover:bg-red-500/10 hover:text-red-300 group-hover:opacity-100"
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                onClick={openSaveTheme}
                className="flex min-h-[112px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--line)] text-faint transition-colors hover:border-accent/30 hover:text-accent"
              >
                <Plus size={16} />
                <span className="text-[10px]">Save current</span>
              </button>
            </div>
            {(theme.preset === "liquid-glass" || theme.widgetStyle === "glass") && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-white/[0.02] px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-medium text-primary">Glass treatment</div>
                  <div className="text-[11px] text-muted">Choose Clear, Tinted, or Solid fallback.</div>
                </div>
                <div className="flex items-center gap-1.5">
                  {(["clear", "tinted", "solid"] as GlassTreatment[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTheme({ glassTreatment: t })}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs capitalize transition-colors",
                        (theme.glassTreatment ?? "tinted") === t
                          ? "bg-accent/20 text-accent ring-1 ring-accent/40"
                          : "bg-white/[0.04] text-muted hover:text-primary",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Panel>

          <Panel className="p-5">
            <SectionHeader eyebrow="Mode" title="Light or dark foundation" />
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {(
                [
                  { key: "dark", label: "Obsidian", icon: Moon, hint: "Charcoal base · soft white text" },
                  { key: "light", label: "Daylight", icon: Sun, hint: "Warm paper · deep ink text" },
                ] as { key: ThemeMode; label: string; icon: typeof Moon; hint: string }[]
              ).map((mode) => {
                const active = theme.mode === mode.key;
                return (
                  <button
                    key={mode.key}
                    onClick={() => setTheme({ mode: mode.key })}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
                      active ? "border-accent/35 bg-accent/[0.055]" : "border-[var(--line)] hover:bg-white/[0.025]",
                    )}
                  >
                    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border", active ? "border-accent/25 bg-accent/10 text-accent" : "border-[var(--line)] text-[var(--text-secondary)]")}>
                      <mode.icon size={14} />
                    </span>
                    <span>
                      <span className="flex items-center gap-1.5 text-[11.5px] font-medium">
                        {mode.label} {active && <Check size={11} className="text-accent" />}
                      </span>
                      <span className="mt-0.5 block text-[9.5px] leading-relaxed text-faint">{mode.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel className="p-5">
            <SectionHeader eyebrow="Color" title="Accent signal" description="Used for focus, active states and micro-details." />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {accents.map((color) => (
                <button
                  key={color}
                  onClick={() => setTheme({ accent: color, preset: "custom" })}
                  aria-label={`Accent ${color}`}
                  className={cn(
                    "relative h-8 w-8 rounded-full border transition-transform hover:scale-110",
                    theme.accent.toLowerCase() === color.toLowerCase()
                      ? "border-white/70"
                      : "border-white/10",
                  )}
                  style={{ background: color }}
                >
                  {theme.accent.toLowerCase() === color.toLowerCase() && (
                    <Check size={12} className="absolute inset-0 m-auto text-black/70" />
                  )}
                </button>
              ))}
              <div className="ml-1 flex items-center gap-2 rounded-lg border border-[var(--line)] bg-white/[0.03] px-2 py-1">
                <input
                  type="color"
                  aria-label="Custom accent color"
                  value={theme.accent}
                  onChange={(e) => setTheme({ accent: e.target.value, preset: "custom" })}
                  className="h-5 w-6 cursor-pointer"
                />
                <input
                  value={theme.accent.toUpperCase()}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^#[0-9A-Fa-f]{6}$/.test(v)) setTheme({ accent: v, preset: "custom" });
                  }}
                  className="w-[66px] bg-transparent font-mono text-[10px] uppercase tracking-wide outline-none"
                  maxLength={7}
                />
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium"><Layers size={12} /> Panel opacity</span>
                  <span className="text-[10px] tabular text-faint">{Math.round(theme.opacity * 100)}%</span>
                </div>
                <Slider label="Panel opacity" min={0.18} max={0.95} step={0.01} value={theme.opacity} onChange={(v) => setTheme({ opacity: v, preset: "custom" })} format={(v) => `${Math.round(v * 100)}%`} />
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium"><Droplets size={12} /> Blur radius</span>
                  <span className="text-[10px] tabular text-faint">{theme.blur}px</span>
                </div>
                <Slider label="Blur" min={0} max={30} value={theme.blur} onChange={(v) => setTheme({ blur: v, preset: "custom" })} format={(v) => `${v}px`} />
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium">Border strength</span>
                  <span className="text-[10px] tabular text-faint">{Math.round(theme.borderOpacity * 100)}%</span>
                </div>
                <Slider label="Border" min={0} max={0.4} step={0.01} value={theme.borderOpacity} onChange={(v) => setTheme({ borderOpacity: v, preset: "custom" })} format={(v) => `${Math.round(v * 100)}%`} />
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium">Corner radius</span>
                  <span className="text-[10px] tabular text-faint">{theme.radius}px</span>
                </div>
                <Slider label="Radius" min={8} max={36} value={theme.radius} onChange={(v) => setTheme({ radius: v, preset: "custom" })} format={(v) => `${v}px`} />
              </div>
            </div>
            <p className="mt-3 text-[9.5px] leading-relaxed text-faint">
              Transparency uses composed alpha layers. Blur is intentionally capped at 30px — large
              backdrop surfaces are the most expensive visual effect on low-power GPUs.
            </p>
          </Panel>

          <Panel className="p-5">
            <SectionHeader eyebrow="Surface" title="Widget material" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {styles.map((style) => (
                <button
                  key={style.key}
                  onClick={() => setTheme({ widgetStyle: style.key, preset: "custom" })}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-all",
                    theme.widgetStyle === style.key
                      ? "border-accent/35 bg-accent/[0.055]"
                      : "border-[var(--line)] hover:bg-white/[0.025]",
                  )}
                >
                  <div
                    className={cn(
                      "mb-2.5 flex h-12 items-center justify-center rounded-lg border text-[9px]",
                      style.key === "glass" && "border-white/15 bg-white/[0.07] backdrop-blur",
                      style.key === "solid" && "border-white/10 bg-[#1a1f24]",
                      style.key === "outline" && "border-white/30 bg-transparent",
                    )}
                  >
                    <span
                      className="h-1.5 w-5 rounded-full"
                      style={{ background: style.key === "outline" ? "transparent" : rgba(theme.accent, 0.7), border: style.key === "outline" ? `1px solid ${rgba(theme.accent, 0.7)}` : undefined }}
                    />
                  </div>
                  <p className="text-[11px] font-medium">{style.label}</p>
                  <p className="mt-0.5 text-[9px] leading-relaxed text-faint">{style.description}</p>
                </button>
              ))}
            </div>
          </Panel>

          <Panel className="p-5">
            <SectionHeader eyebrow="Typography" title="Type system" description="System fonts only — no downloaded font payload." />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Field label="Interface font">
                <Select value={theme.fontFamily} onChange={(e) => setTheme({ fontFamily: e.target.value, preset: "custom" })}>
                  {fontOptions.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Global scale" hint={`${Math.round(theme.fontScale * 100)}%`}>
                <div className="flex h-9 items-center">
                  <Slider label="Font scale" min={0.85} max={1.2} step={0.01} value={theme.fontScale} onChange={(v) => setTheme({ fontScale: v, preset: "custom" })} format={(v) => `${Math.round(v * 100)}%`} />
                </div>
              </Field>
            </div>
            <div className="mt-3 rounded-xl border border-[var(--line)] bg-white/[0.02] p-3.5">
              <p className="text-[9px] uppercase tracking-[0.16em] text-faint">Type specimen</p>
              <p className="mt-1.5 font-display text-[25px] font-light tracking-[-0.035em]">Quietly capable.</p>
              <p className="mt-0.5 text-[11.5px] text-muted">Lucent composes Windows with restraint, native telemetry and zero cloud dependency.</p>
            </div>
          </Panel>
        </div>

        <div className="col-span-12 xl:col-span-5">
          <div className="sticky top-0 space-y-4">
            <Panel className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-faint">Live sample</p>
                  <h3 className="mt-1 font-display text-[16px] font-medium">Tempo surface</h3>
                </div>
                <span className="chip border-accent/20 text-accent/80">
                  <Wand2 size={10} /> real time
                </span>
              </div>
              <WidgetPreviewFrame instance={sample} maxHeight={260} />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-faint">
                  <Palette size={9} /> {theme.accent.toUpperCase()}
                </span>
                <span className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-faint">
                  <Type size={9} /> {theme.fontFamily}
                </span>
                <span className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-faint">
                  <Layers size={9} /> {theme.widgetStyle}
                </span>
                <span className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-faint">
                  {theme.mode === "dark" ? <Moon size={9} /> : <Sun size={9} />} {theme.mode}
                </span>
              </div>
            </Panel>

            <Panel className="p-5">
              <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-faint">Motion</p>
              <div className="mt-2">
                <SettingRow
                  title="Interface motion"
                  description="Controls page, dock, loading and window transitions. Performance mode also reduces motion."
                  control={
                    <Toggle
                      checked={config.settings.animations}
                      onChange={(v) => update((draft) => { draft.settings.animations = v; })}
                      label="Animations"
                    />
                  }
                />
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Motion feel" hint="Lucent windows">
                  <Select
                    value={config.settings.motionPreset}
                    onChange={(event) =>
                      update((draft) => {
                        draft.settings.motionPreset = event.target.value as
                          | "off"
                          | "subtle"
                          | "smooth"
                          | "snappy";
                      })
                    }
                  >
                    <option value="off">Off</option>
                    <option value="subtle">Subtle</option>
                    <option value="smooth">Smooth</option>
                    <option value="snappy">Snappy</option>
                  </Select>
                </Field>
                <Field label="Motion speed" hint="0.5× – 2×">
                  <Slider
                    label="Motion speed"
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={config.settings.motionSpeed}
                    format={(value) => `${value.toFixed(1)}×`}
                    onChange={(value) =>
                      update((draft) => {
                        draft.settings.motionSpeed = value;
                      })
                    }
                  />
                </Field>
              </div>
              <div className="mt-3 rounded-xl border border-accent/15 bg-accent/[0.04] p-3">
                <p className="text-[10px] font-medium text-accent/85">Performance note</p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted">
                  Visual mode smooths transitions; Performance mode removes them and lengthens telemetry
                  sampling. Motion is also automatically paused for hidden windows.
                </p>
              </div>
            </Panel>
          </div>
        </div>
      </div>

      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save appearance as theme"
        description="Captures the current mode, accent, material and typography. Saved locally with your configuration."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setSaveOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={saveTheme} disabled={!themeName.trim()}>
              <Save size={12} /> Save theme
            </Button>
          </>
        }
      >
        <Field label="Theme name">
          <TextInput autoFocus value={themeName} onChange={(e) => setThemeName(e.target.value)} placeholder="e.g. Studio Dusk" maxLength={32} />
        </Field>
        <Field label="Accent color" hint={customAccent.toUpperCase()}>
          <input
            type="color"
            aria-label="Custom theme accent color"
            value={customAccent}
            onChange={(event) => setCustomAccent(event.target.value)}
            className="h-9 w-full cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-1"
          />
        </Field>
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-[var(--line)] p-3">
          <span className="h-8 w-8 rounded-full border border-white/15" style={{ background: customAccent }} />
          <div className="text-[10.5px] text-muted">
            {theme.mode} · {theme.widgetStyle} · {Math.round(theme.opacity * 100)}% opacity · {theme.blur}px blur
          </div>
        </div>
      </Modal>
    </div>
  );
}

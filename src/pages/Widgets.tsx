import { useEffect, useMemo, useState } from "react";
import { Eye, LayoutGrid, Plus, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import type { InstalledPluginView, WidgetInstance, WidgetKind } from "../types";
import { useConfig, useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { usePluginStore } from "../stores/plugins";
import { widgetCatalog, widgetDefinition } from "../lib/widgets";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import { Button } from "../components/ui/Button";
import { Panel, SectionHeader, EmptyState } from "../components/ui/Panel";
import { Toggle } from "../components/ui/Toggle";
import { Modal } from "../components/ui/Modal";
import { TextInput } from "../components/ui/Field";
import { WidgetThumb } from "../components/widgets/WidgetThumb";
import { WidgetPreviewFrame } from "../components/widgets/WidgetPreviewFrame";
import { cn, uid } from "../lib/utils";

const categories = [
  { key: "all", label: "All" },
  { key: "time", label: "Time" },
  { key: "system", label: "System" },
  { key: "media", label: "Media" },
  { key: "ambient", label: "Ambient" },
  { key: "utility", label: "Utility" },
] as const;

export function WidgetsPage() {
  const config = useConfig();
  const update = useConfigStore((s) => s.update);
  const replace = useConfigStore((s) => s.replace);
  const toast = useUiStore((s) => s.toast);
  const openDrawer = useUiStore((s) => s.openWidgetDrawer);
  const pluginState = usePluginStore((s) => s.state);
  const pluginError = usePluginStore((s) => s.error);
  const loadPlugins = usePluginStore((s) => s.load);
  const [category, setCategory] = useState<(typeof categories)[number]["key"]>("all");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<WidgetInstance | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadPlugins(true);
  }, [loadPlugins]);

  const pluginWidgets = useMemo(
    () =>
      (pluginState?.installed ?? []).filter(
        (plugin) =>
          plugin.enabled &&
          plugin.status === "ready" &&
          plugin.manifest.type === "frontend" &&
          (plugin.manifest.category === "desktop-widget" ||
            plugin.manifest.category === "system-monitor") &&
          Boolean(plugin.ui?.elements.length),
      ),
    [pluginState],
  );
  const filteredPluginWidgets = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return pluginWidgets;
    return pluginWidgets.filter((plugin) =>
      [
        plugin.manifest.name,
        plugin.manifest.description,
        plugin.manifest.id,
        plugin.manifest.author,
        ...plugin.manifest.tags,
      ].some((value) => value.toLowerCase().includes(search)),
    );
  }, [pluginWidgets, query]);

  const filtered = useMemo(
    () =>
      widgetCatalog.filter(
        (w) =>
          (category === "all" || w.category === category) &&
          (w.name.toLowerCase().includes(query.toLowerCase()) ||
            w.tagline.toLowerCase().includes(query.toLowerCase()) ||
            w.description.toLowerCase().includes(query.toLowerCase())),
      ),
    [category, query],
  );

  const instanceFor = (kind: WidgetKind): WidgetInstance | undefined =>
    config.widgets.find((w) => w.kind === kind);

  const pluginInstanceFor = (pluginId: string): WidgetInstance | undefined =>
    config.widgets.find((w) => w.kind === "plugin" && w.pluginId === pluginId);

  const ensureInstance = async (kind: WidgetKind): Promise<WidgetInstance | undefined> => {
    const existing = instanceFor(kind);
    if (existing) return existing;
    try {
      const next = await commands.addWidget(kind);
      replace(next);
      return next.widgets.find((w) => w.kind === kind);
    } catch (error) {
      // Browser fallback / backend unavailable: compose locally.
      const def = widgetDefinition(kind);
      const local: WidgetInstance = {
        id: uid(`network-${kind}`),
        kind,
        name: def.name,
        enabled: true,
        monitor: 0,
        x: 120,
        y: 120,
        width: def.defaultWidth,
        height: def.defaultHeight,
        desktopLevel: true,
        alwaysOnTop: false,
        clickThrough: false,
        opacity: 1,
        settings: { ...def.defaultSettings },
      };
      update((draft) => {
        draft.widgets.push(local);
      });
      toast("Widget added locally", errorMessage(error), "error");
      return local;
    }
  };

  const add = async (kind: WidgetKind) => {
    setBusy(true);
    try {
      const instance = await ensureInstance(kind);
      if (!instance) return;
      update((draft) => {
        const w = draft.widgets.find((x) => x.id === instance.id);
        if (w) w.enabled = true;
      });
      toast(`${widgetDefinition(kind).name} placed on desktop`, "Drag or resize it directly on the desktop.", "success");
      openDrawer(instance.id);
    } finally {
      setBusy(false);
    }
  };

  const addPlugin = async (plugin: InstalledPluginView) => {
    if (!isTauri()) {
      toast("Desktop app required", "Run Lucent as a desktop app to add plugin widgets.", "error");
      return;
    }
    setBusy(true);
    try {
      const next = await commands.addPluginWidget(plugin.manifest.id);
      replace(next);
      const instance = next.widgets.find(
        (widget) => widget.kind === "plugin" && widget.pluginId === plugin.manifest.id,
      );
      if (!instance) throw new Error("The plugin widget was not saved to the desktop composition.");
      toast(
        `${plugin.manifest.name} placed on desktop`,
        "Drag or resize it directly on the desktop.",
        "success",
      );
      openDrawer(instance.id);
    } catch (error) {
      toast("Could not add plugin widget", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const togglePluginWidget = async (instance: WidgetInstance, enabled: boolean) => {
    try {
      replace(await commands.setWidgetEnabled(instance.id, enabled));
      toast(
        enabled ? `${instance.name} placed on desktop` : `${instance.name} hidden`,
        enabled
          ? "Its widget window is now active."
          : "You can re-enable it from the Widget Library.",
        "success",
      );
    } catch (error) {
      toast("Could not update plugin widget", errorMessage(error), "error");
    }
  };

  const previewInstance = (kind: WidgetKind): WidgetInstance => {
    const existing = instanceFor(kind);
    if (existing) return existing;
    const def = widgetDefinition(kind);
    return {
      id: `preview-${kind}`,
      kind,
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
    };
  };

  const pluginPreviewInstance = (plugin: InstalledPluginView): WidgetInstance => {
    const def = widgetDefinition("plugin");
    return (
      pluginInstanceFor(plugin.manifest.id) ?? {
        id: `preview-plugin-${plugin.manifest.id}`,
        kind: "plugin",
        pluginId: plugin.manifest.id,
        name: plugin.manifest.name,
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
        settings: {},
      }
    );
  };

  const previewPlugin = preview?.pluginId
    ? pluginWidgets.find((plugin) => plugin.manifest.id === preview.pluginId)
    : undefined;

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <SectionHeader
          eyebrow="Compose"
          title="Surfaces for your desktop"
          description="Built-in surfaces and enabled declarative plugin widgets, all managed by Lucent’s desktop widget engine."
        />
        <div className="flex items-center gap-2">
          <div className="relative w-56">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a surface"
              className="h-9 pl-8"
            />
          </div>
          <Button variant="primary" size="md" onClick={() => void add("clock")} disabled={busy}>
            <Plus size={14} /> Quick add
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map((c) => (
          <button
            key={c.key}
            onClick={() => setCategory(c.key)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-[10.5px] transition-colors",
              category === c.key
                ? "border-accent/30 bg-accent/[0.08] text-accent/90"
                : "border-[var(--line)] text-[var(--text-secondary)] hover:border-white/20 hover:text-[var(--text-primary)]",
            )}
          >
            {c.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1.5 text-[10px] text-faint">
          <span className="h-1.5 w-1.5 rounded-full bg-accent/70" />
          {config.widgets.filter((w) => w.enabled).length} active
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={18} />}
          title="No surfaces match"
          description="Try another search term or clear the category filter."
          action={<Button variant="secondary" size="sm" onClick={() => { setQuery(""); setCategory("all"); }}>Reset filters</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((def) => {
            const instance = instanceFor(def.kind);
            return (
              <Panel
                key={def.kind}
                className={cn(
                  "group overflow-hidden transition-colors",
                  instance?.enabled && "border-accent/15",
                )}
              >
                <div className="relative h-[128px] overflow-hidden border-b border-[var(--line)]">
                  <WidgetThumb kind={def.kind} />
                  <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/45 opacity-0 backdrop-blur-[2px] transition-opacity duration-200 group-hover:opacity-100">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setPreview(previewInstance(def.kind))}
                    >
                      <Eye size={12} /> Preview
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        instance
                          ? openDrawer(instance.id)
                          : void add(def.kind)
                      }
                    >
                      <SlidersHorizontal size={12} />
                      {instance ? "Configure" : "Add"}
                    </Button>
                  </div>
                  {instance?.enabled && (
                    <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full border border-accent/25 bg-black/45 px-2 py-0.5 text-[8.5px] uppercase tracking-[0.12em] text-accent backdrop-blur-md">
                      <span className="h-1 w-1 rounded-full bg-accent" /> On desktop
                    </span>
                  )}
                  <span className="absolute right-3 top-3 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[8.5px] uppercase tracking-[0.1em] text-white/45 backdrop-blur-md">
                    {def.category}
                  </span>
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-[15px] font-medium tracking-tight">{def.name}</h3>
                      <p className="mt-0.5 text-[10.5px] text-accent/70">{def.tagline}</p>
                    </div>
                    {instance ? (
                      <Toggle
                        checked={instance.enabled}
                        onChange={(v) => {
                          void commands
                            .setWidgetEnabled(instance.id, v)
                            .then((next) => {
                              replace(next);
                              toast(
                                v ? `${def.name} enabled` : `${def.name} hidden`,
                                v ? "Its window is now part of your desktop." : "You can re-enable it here at any time.",
                                "success",
                              );
                            })
                            .catch((error) =>
                              toast("Could not update widget", errorMessage(error), "error"),
                            );
                        }}
                        label={`Toggle ${def.name}`}
                      />
                    ) : (
                      <button
                        onClick={() => void add(def.kind)}
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--line)] text-faint transition-colors hover:border-accent/30 hover:text-accent"
                        aria-label={`Add ${def.name}`}
                      >
                        <Plus size={13} />
                      </button>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted">
                    {def.description}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-2.5">
                    <span className="text-[9px] text-faint">
                      {def.defaultWidth}×{def.defaultHeight} · {def.category}
                    </span>
                    <button
                      onClick={() => (instance ? openDrawer(instance.id) : void add(def.kind))}
                      className="flex items-center gap-1 text-[10px] text-[var(--text-secondary)] transition-colors hover:text-accent"
                    >
                      {instance ? "Customize" : "Add surface"} <span aria-hidden>→</span>
                    </button>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
              Installed modules
            </p>
            <h3 className="font-display text-[17px] font-medium tracking-tight">
              Plugin widgets
            </h3>
            <p className="mt-1 text-[11.5px] text-muted">
              Enabled desktop-widget and system-monitor plugins with validated declarative views.
            </p>
          </div>
          <span className="text-[10px] text-faint">
            {filteredPluginWidgets.length} available
          </span>
        </div>
        {pluginWidgets.length === 0 ? (
          <Panel className="p-4 text-[11px] text-muted">
            {pluginError && !pluginState
              ? `Could not load installed plugins: ${pluginError}`
              : "Enable a frontend desktop-widget or system-monitor plugin in Marketplace to add it here."}
          </Panel>
        ) : filteredPluginWidgets.length === 0 ? (
          <Panel className="p-4 text-[11px] text-muted">
            No installed plugin widgets match this search.
          </Panel>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredPluginWidgets.map((plugin) => {
              const instance = pluginInstanceFor(plugin.manifest.id);
              return (
                <Panel
                  key={plugin.manifest.id}
                  className={cn(
                    "group overflow-hidden transition-colors",
                    instance?.enabled && "border-accent/15",
                  )}
                >
                  <div className="relative h-[128px] overflow-hidden border-b border-[var(--line)]">
                    <WidgetThumb kind="plugin" />
                    <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/45 opacity-0 backdrop-blur-[2px] transition-opacity duration-200 group-hover:opacity-100">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPreview(pluginPreviewInstance(plugin))}
                      >
                        <Eye size={12} /> Preview
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void addPlugin(plugin)}
                      >
                        <SlidersHorizontal size={12} />
                        {instance ? "Configure" : "Add"}
                      </Button>
                    </div>
                    {instance?.enabled && (
                      <span className="absolute left-3 top-3 rounded-full border border-accent/25 bg-black/45 px-2 py-0.5 text-[8.5px] uppercase tracking-[0.12em] text-accent backdrop-blur-md">
                        On desktop
                      </span>
                    )}
                    <span className="absolute right-3 top-3 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[8.5px] uppercase tracking-[0.1em] text-white/45 backdrop-blur-md">
                      {plugin.manifest.category}
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-[15px] font-medium tracking-tight">
                          {plugin.manifest.name}
                        </h3>
                        <p className="mt-0.5 text-[10.5px] text-accent/70">
                          v{plugin.manifest.version} · {plugin.manifest.author}
                        </p>
                      </div>
                      {instance ? (
                        <Toggle
                          checked={instance.enabled}
                          onChange={(enabled) => void togglePluginWidget(instance, enabled)}
                          label={`Toggle ${plugin.manifest.name} widget`}
                        />
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() => void addPlugin(plugin)}
                          className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--line)] text-faint transition-colors hover:border-accent/30 hover:text-accent disabled:opacity-50"
                          aria-label={`Add ${plugin.manifest.name} widget`}
                        >
                          <Plus size={13} />
                        </button>
                      )}
                    </div>
                    <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted">
                      {plugin.manifest.description}
                    </p>
                    <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-2.5">
                      <span className="text-[9px] text-faint">
                        Declarative view · {plugin.ui?.elements.length ?? 0} elements
                      </span>
                      <button
                        onClick={() =>
                          instance
                            ? openDrawer(instance.id)
                            : void addPlugin(plugin)
                        }
                        className="flex items-center gap-1 text-[10px] text-[var(--text-secondary)] transition-colors hover:text-accent"
                      >
                        {instance ? "Customize" : "Add widget"} <span aria-hidden>→</span>
                      </button>
                    </div>
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
      </section>

      <Panel className="flex flex-col items-start justify-between gap-4 border-dashed p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-white/[0.025] text-accent/80">
            <Sparkles size={15} />
          </span>
          <div>
            <p className="text-[12px] font-medium">Plugin-ready architecture</p>
            <p className="mt-0.5 text-[10.5px] text-muted">
              Plugin widgets use validated JSON views and the permission-gated runtime data bridge.
            </p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 text-[9.5px] text-faint">
          <LayoutGrid size={11} /> 7 built-ins · plugin views
        </span>
      </Panel>

      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.name ?? ""}
        description={
          preview?.kind === "plugin"
            ? previewPlugin?.manifest.description ?? "Installed declarative plugin widget."
            : preview
              ? widgetDefinition(preview.kind).description
              : ""
        }
        size="lg"
        footer={
          preview ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Close</Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const target = preview;
                  setPreview(null);
                  if (target.kind === "plugin") {
                    const plugin = pluginWidgets.find(
                      (item) => item.manifest.id === target.pluginId,
                    );
                    if (plugin) void addPlugin(plugin);
                  } else {
                    void add(target.kind);
                  }
                }}
              >
                <Plus size={12} />
                {preview.kind === "plugin"
                  ? pluginInstanceFor(preview.pluginId ?? "")
                    ? "Configure"
                    : "Add to desktop"
                  : instanceFor(preview.kind)
                    ? "Configure"
                    : "Add to desktop"}
              </Button>
            </>
          ) : null
        }
      >
        {preview && (
          <div className="space-y-3">
            <WidgetPreviewFrame instance={preview} maxHeight={340} />
            <div className="flex items-center justify-between text-[10px] text-faint">
              <span>
                {preview.kind === "plugin"
                  ? "Validated declarative plugin view"
                  : "Live preview · real system values when the widget is active"}
              </span>
              <span>{widgetDefinition(preview.kind).minWidth}–1600 px</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

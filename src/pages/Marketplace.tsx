/**
 * Marketplace surface.
 *
 * Reads the signed catalogue through the plugin store and exposes install,
 * enable/disable, settings, update, rollback and uninstall. Frontend plugin
 * views render in this preview surface, and enabled `desktop-widget` /
 * `system-monitor` plugins can also be placed on Lucent's desktop. Real Windows
 * changes come exclusively from a manifest's `effects` block, which the Rust
 * host applies to a fixed allowlist of HKCU values and restores on
 * disable/uninstall/rollback.
 *
 * Preview mode never mutates the machine: mutating actions are disabled and
 * the page uses demo state from `lib/demoPlugins`.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  BadgeCheck,
  Boxes,
  CheckCircle,
  ChevronRight,
  Clock3,
  Download,
  FolderOpen,
  HardDrive,
  History,
  Info,
  KeyRound,
  Layers,
  LoaderCircle,
  Package,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import type {
  InstalledPluginView,
  NativePreflightReport,
  PluginCatalogueEntry,
  PluginCategory,
  PluginHistoryEntry,
  PluginRuntimeData,
  PluginSnapshotState,
  PluginType,
  PluginValidationReport,
  WindowsInfo,
} from "../types";
import { usePluginStore } from "../stores/plugins";
import { useUiStore } from "../stores/ui";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import { previewPluginState, previewRuntimeValues } from "../lib/demoPlugins";
import {
  actionLabel,
  categoryBlurb,
  categoryLabel,
  formatDate,
  formatDateTime,
  formatDownloads,
  PLUGIN_CATEGORIES,
  permissionMeta,
  shortHash,
} from "../lib/pluginUi";
import { cn, formatBytes } from "../lib/utils";
import { Button } from "../components/ui/Button";
import { CopyErrorButton } from "../components/ui/CopyErrorButton";
import { EmptyState, Panel, SectionHeader } from "../components/ui/Panel";
import { Toggle } from "../components/ui/Toggle";
import { Modal } from "../components/ui/Modal";
import {
  CategoryBadge,
  CategoryIcon,
  CompatibilityBadge,
  PluginAvatar,
  StatusBadge,
  TypeBadge,
  VerifiedBadge,
} from "../components/marketplace/PluginVisuals";
import { PluginDetailsModal } from "../components/marketplace/PluginDetailsModal";
import { PluginSettingsModal } from "../components/marketplace/PluginSettingsModal";

type MarketplaceTab = "browse" | "installed" | "updates" | "history" | "security";

const TABS: { id: MarketplaceTab; label: string; icon: typeof Store }[] = [
  { id: "browse", label: "Browse", icon: Store },
  { id: "installed", label: "Installed", icon: Boxes },
  { id: "updates", label: "Updates", icon: Download },
  { id: "history", label: "History", icon: History },
  { id: "security", label: "Security", icon: ShieldCheck },
];

export function MarketplacePage() {
  const previewMode = !isTauri();
  const storeState = usePluginStore((s) => s.state);
  const loading = usePluginStore((s) => s.loading);
  const storeError = usePluginStore((s) => s.error);
  const load = usePluginStore((s) => s.load);
  const refresh = usePluginStore((s) => s.refresh);
  const setStoreState = usePluginStore((s) => s.setState);
  const toast = useUiStore((s) => s.toast);

  const state = storeState ?? (previewMode ? previewPluginState : null);
  const [tab, setTab] = useState<MarketplaceTab>("browse");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PluginCategory | "all">("all");
  const [typeFilter, setTypeFilter] = useState<PluginType | "all">("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [installTarget, setInstallTarget] = useState<{ id: string; version?: string } | null>(null);
  const [uninstallId, setUninstallId] = useState<string | null>(null);
  const [forceRemove, setForceRemove] = useState(false);
  const [localTarget, setLocalTarget] = useState<{
    path: string;
    mode: "folder" | "package";
    trusted: boolean;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [verifyReport, setVerifyReport] = useState<{
    id: string;
    report: PluginValidationReport;
  } | null>(null);
  const [preflightReports, setPreflightReports] = useState<
    Record<string, NativePreflightReport>
  >({});
  const [runtime, setRuntime] = useState<PluginRuntimeData | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const catalogue = state?.catalogue ?? null;
  const installedPlugins = state?.installed ?? [];

  const installedById = useMemo(
    () => new Map(installedPlugins.map((plugin) => [plugin.manifest.id, plugin])),
    [installedPlugins],
  );
  const catalogueById = useMemo(
    () => new Map((catalogue?.plugins ?? []).map((entry) => [entry.manifest.id, entry])),
    [catalogue],
  );

  const detailInstalled = detailId ? installedById.get(detailId) ?? null : null;
  const detailEntry = detailId ? catalogueById.get(detailId) ?? null : null;
  const settingsInstalled = settingsId ? installedById.get(settingsId) ?? null : null;
  const installEntry = installTarget ? catalogueById.get(installTarget.id) ?? null : null;
  const uninstallPlugin = uninstallId ? installedById.get(uninstallId) ?? null : null;

  const filteredEntries = useMemo(() => {
    const entries = catalogue?.plugins ?? [];
    const search = query.trim().toLowerCase();
    return entries.filter((entry) => {
      const manifest = entry.manifest;
      if (category !== "all" && manifest.category !== category) return false;
      if (typeFilter !== "all" && manifest.type !== typeFilter) return false;
      if (!search) return true;
      return [manifest.name, manifest.description, manifest.author, manifest.id, ...manifest.tags].some(
        (value) => value.toLowerCase().includes(search),
      );
    });
  }, [catalogue, category, typeFilter, query]);

  const showFeatured =
    tab === "browse" && query.trim() === "" && category === "all" && typeFilter === "all";
  const featured = showFeatured
    ? filteredEntries.filter((entry) => entry.featured)
    : [];
  const remaining = showFeatured
    ? filteredEntries.filter((entry) => !entry.featured)
    : filteredEntries;

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of catalogue?.plugins ?? []) {
      counts[entry.manifest.category] = (counts[entry.manifest.category] ?? 0) + 1;
    }
    return counts;
  }, [catalogue]);

  const updates = installedPlugins.filter((plugin) => plugin.update);
  const history = [...(state?.history ?? [])].reverse();

  const dependents = uninstallPlugin
    ? installedPlugins.filter((plugin) =>
        plugin.manifest.dependencies.some(
          (dependency) => dependency.id === uninstallPlugin.manifest.id && !dependency.optional,
        ),
      )
    : [];

  const detailEnabled = detailInstalled?.enabled ?? false;
  const detailIsFrontend = detailInstalled?.manifest.type === "frontend";

  useEffect(() => {
    if (!detailId || !detailEnabled || !detailIsFrontend) {
      setRuntime(null);
      return;
    }
    if (!isTauri()) {
      setRuntime({
        pluginId: detailId,
        generatedAt: new Date().toISOString(),
        values: previewRuntimeValues(),
      });
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    const fetchData = async () => {
      try {
        const data = await commands.pluginRuntimeData(detailId);
        if (!cancelled) setRuntime(data);
      } catch {
        if (!cancelled) setRuntime(null);
      }
    };
    void fetchData();
    timer = window.setInterval(fetchData, 3000);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [detailId, detailEnabled, detailIsFrontend]);

  useEffect(() => {
    if (!detailId) return;
    if (!installedById.has(detailId) && !catalogueById.has(detailId)) setDetailId(null);
  }, [detailId, installedById, catalogueById]);

  useEffect(() => {
    if (settingsId && !installedById.has(settingsId)) setSettingsId(null);
  }, [settingsId, installedById]);

  function guardPreview(): boolean {
    if (previewMode) {
      toast(
        "Preview only",
        "Run the installed desktop app to install, enable or remove plugins.",
        "error",
      );
      return false;
    }
    return true;
  }

  async function runAction<T>(options: {
    key: string;
    errorTitle: string;
    action: () => Promise<T>;
    onSuccess?: (result: T) => void;
  }) {
    if (!guardPreview()) return;
    if (busyKey) return;
    setBusyKey(options.key);
    try {
      const result = await options.action();
      options.onSuccess?.(result);
    } catch (error) {
      toast(options.errorTitle, errorMessage(error), "error");
    } finally {
      setBusyKey(null);
    }
  }

  const handleInstall = (id: string, version?: string) => {
    if (!guardPreview()) return;
    setInstallTarget({ id, version });
  };

  const confirmCatalogueInstall = () => {
    if (!installTarget) return;
    const { id, version } = installTarget;
    void runAction({
      key: `install:${id}`,
      errorTitle: "Installation failed",
      action: () => commands.installPlugin(id, version),
      onSuccess: (result) => {
        setStoreState(result.state);
        setInstallTarget(null);
        const plugin = result.state.installed.find((item) => item.manifest.id === id);
        toast(
          "Plugin installed",
          `${plugin?.manifest.name ?? id} is installed but disabled. Review its permissions, then enable it when you are ready.`,
          "success",
        );
        for (const warning of result.warnings) {
          toast("Installation note", warning, "default");
        }
      },
    });
  };

  const handleToggle = (id: string, enabled: boolean) => {
    if (!guardPreview()) return;
    void runAction({
      key: `toggle:${id}`,
      errorTitle: enabled ? "Could not enable plugin" : "Could not disable plugin",
      action: () => commands.setPluginEnabled(id, enabled),
      onSuccess: (next) => {
        setStoreState(next);
        toast(
          enabled ? "Plugin enabled" : "Plugin disabled",
          enabled
            ? "The host re-ran compatibility and dependency checks before enabling it."
            : "The plugin stopped contributing to Lucent. Its settings are preserved.",
          "success",
        );
      },
    });
  };

  const openUninstall = (id: string) => {
    if (!guardPreview()) return;
    setForceRemove(false);
    setUninstallId(id);
  };

  const confirmUninstall = () => {
    if (!uninstallId) return;
    const id = uninstallId;
    void runAction({
      key: `uninstall:${id}`,
      errorTitle: "Uninstall failed",
      action: () => commands.uninstallPlugin(id, forceRemove),
      onSuccess: (next) => {
        setStoreState(next);
        setUninstallId(null);
        setDetailId((current) => (current === id ? null : current));
        setSettingsId((current) => (current === id ? null : current));
        toast(
          "Plugin uninstalled",
          "Its payload, settings and snapshots were removed from this device.",
          "success",
        );
      },
    });
  };

  const handleVerify = (id: string) => {
    if (!guardPreview()) return;
    void runAction({
      key: `verify:${id}`,
      errorTitle: "Verification failed",
      action: () => commands.verifyPlugin(id),
      onSuccess: (report) => {
        setVerifyReport({ id, report });
        toast(
          report.valid ? "Plugin verified" : "Verification found problems",
          report.valid
            ? "Package file hashes and the manifest match the registry."
            : report.errors.join(" ") || "Review the diagnostics in the plugin details.",
          report.valid ? "success" : "error",
        );
      },
    });
  };

  const handlePreflight = (id: string) => {
    if (!guardPreview()) return;
    void runAction({
      key: `preflight:${id}`,
      errorTitle: "Native preflight failed",
      action: () => commands.pluginNativePreflight(id),
      onSuccess: (report) => {
        setPreflightReports((previous) => ({ ...previous, [id]: report }));
        toast(
          report.runtimeAvailable ? "Native runtime available" : "Native runtime unavailable",
          report.blockers[0] ??
            "This build ships no native injector, so the module cannot be loaded.",
          report.runtimeAvailable ? "success" : "error",
        );
      },
    });
  };

  const handleSaveSettings = (id: string, settings: Record<string, unknown>) => {
    void runAction({
      key: `settings:${id}`,
      errorTitle: "Could not save settings",
      action: () => commands.savePluginSettings(id, settings),
      onSuccess: (next) => {
        setStoreState(next);
        setSettingsId(null);
        toast(
          "Settings saved",
          "A configuration snapshot was stored so you can roll back later.",
          "success",
        );
      },
    });
  };

  const handleRollback = (id: string, snapshotId: string) => {
    void runAction({
      key: `rollback:${id}`,
      errorTitle: "Rollback failed",
      action: () => commands.rollbackPlugin(id, snapshotId),
      onSuccess: (next) => {
        setStoreState(next);
        toast(
          "Rolled back",
          "The selected snapshot was restored and the plugin was re-validated.",
          "success",
        );
      },
    });
  };

  const handleRefresh = async () => {
    if (!guardPreview()) return;
    if (busyKey) return;
    setBusyKey("catalogue");
    const ok = await refresh();
    setBusyKey(null);
    if (ok) {
      toast("Catalogue refreshed", "Signed catalogue fetched from the GitHub catalogue.", "success");
    } else {
      toast(
        "Catalogue refresh failed",
        usePluginStore.getState().error ??
          "The bundled offline catalogue is still available and remains verified.",
        "error",
      );
    }
  };

  const handleAllowUnsigned = (allow: boolean) => {
    void runAction({
      key: "allow-unsigned",
      errorTitle: "Could not change signing policy",
      action: () => commands.setPluginAllowUnsigned(allow),
      onSuccess: (next) => {
        setStoreState(next);
        toast(
          allow ? "Unsigned packages allowed" : "Unsigned packages blocked",
          allow
            ? "Remote packages without a trusted Ed25519 signature can now be installed. This weakens supply-chain protection."
            : "Only packages signed by a trusted key are accepted.",
          allow ? "error" : "success",
        );
      },
    });
  };

  const handleNativeConsent = (consented: boolean) => {
    void runAction({
      key: "native-consent",
      errorTitle: "Could not update native consent",
      action: () => commands.setPluginNativeConsent(consented),
      onSuccess: (next) => {
        setStoreState(next);
        toast(
          consented ? "Native consent recorded" : "Native consent withdrawn",
          "No native runtime is included in this build. The setting is stored for a future runtime and never enables a module.",
          "default",
        );
      },
    });
  };

  const chooseLocal = async (mode: "folder" | "package") => {
    if (!guardPreview()) return;
    try {
      const selected = await openDialog(
        mode === "folder"
          ? { directory: true, multiple: false, title: "Choose a plugin folder" }
          : {
              directory: false,
              multiple: false,
              title: "Choose a plugin package",
              filters: [{ name: "Lucent plugin package", extensions: ["json"] }],
            },
      );
      const path = Array.isArray(selected) ? selected[0] : selected;
      if (!path) return;
      setLocalTarget({ path, mode, trusted: false });
    } catch (error) {
      toast("Could not open the file picker", errorMessage(error), "error");
    }
  };

  const confirmLocalInstall = () => {
    if (!localTarget || !localTarget.trusted) return;
    const path = localTarget.path;
    void runAction({
      key: "local-install",
      errorTitle: "Local installation failed",
      action: () => commands.installLocalPlugin(path, true),
      onSuccess: (result) => {
        setStoreState(result.state);
        setLocalTarget(null);
        toast(
          "Local plugin installed",
          "You explicitly trusted an unsigned local package. Native plugins remain disabled because no runtime is shipped.",
          "success",
        );
        for (const warning of result.warnings) {
          toast("Installation note", warning, "default");
        }
      },
    });
  };

  if (!state) {
    return (
      <div className="flex min-h-[360px] flex-col items-center justify-center gap-3">
        <LoaderCircle
          size={22}
          className={cn("text-accent", loading && "animate-spin")}
        />
        <p className="text-[12px] text-muted">
          {storeError ?? "Loading the local plugin registry…"}
        </p>
        <Button variant="secondary" size="sm" onClick={() => void load()}>
          <RefreshCw size={12} /> Retry
        </Button>
      </div>
    );
  }

  const detailVerification =
    verifyReport && detailId && verifyReport.id === detailId ? verifyReport.report : null;
  const detailPreflight = detailId ? preflightReports[detailId] ?? null : null;

  return (
    <div className="space-y-5 pb-10">
      <SectionHeader
        eyebrow="Modules"
        title="Marketplace"
        description="Install independent modules that extend Lucent. Frontend modules are declarative data; native modules are privileged metadata and stay disabled in this build."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleRefresh()}
              disabled={previewMode || busyKey !== null}
            >
              <RefreshCw size={13} className={busyKey === "catalogue" ? "animate-spin" : undefined} />
              Refresh catalogue
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void chooseLocal("package")}
              disabled={previewMode || busyKey !== null}
            >
              <Upload size={13} /> Install from disk
            </Button>
          </div>
        }
      />

      <Panel className="relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-accent/[0.07] blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
              Catalogue
            </p>
            <h2 className="mt-1 font-display text-[22px] font-medium tracking-[-0.025em]">
              {catalogue?.name ?? "Lucent Plugin Catalogue"}
            </h2>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              {catalogue?.notices[0] ??
                "Signed, hash-verified modules for the desktop, taskbar, File Explorer, Start menu and window surfaces."}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="chip">{state.catalogueSource}</span>
              <span className="chip">
                Windows {state.windows.version} · build {state.windows.build}
              </span>
              <span className="chip">{state.windows.architecture}</span>
              <span className="chip">registry · {state.installed.length}</span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <Stat label="Available" value={catalogue?.plugins.length ?? 0} />
            <Stat label="Installed" value={state.installed.length} />
            <Stat
              label="Updates"
              value={state.updatesAvailable}
              accent={state.updatesAvailable > 0}
            />
          </div>
        </div>
      </Panel>

      {!previewMode && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[var(--line)] bg-white/[0.02] px-4 py-3">
          <Info size={15} className="mt-0.5 shrink-0 text-[var(--text-tertiary)]" />
          <div>
            <p className="text-[11.5px] font-medium text-[var(--text-primary)]">
              Windows effects are limited to allowlisted per-user settings
            </p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">
              Installing a module changes Lucent's plugin registry. Enabling one may also write a
              small, allowlisted set of HKCU settings (for example taskbar, Explorer or animation
              options); the previous values are backed up and restored on disable or uninstall. No
              HKLM keys, protected files or process injection are used, and native modules stay
              disabled because no injection runtime ships.
            </p>
          </div>
        </div>
      )}

      {previewMode && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.05] px-4 py-3">
          <TriangleAlert size={15} className="mt-0.5 shrink-0 text-[#ffcf8a]" />
          <div>
            <p className="text-[11.5px] font-medium text-[#ffcf8a]">Browser preview — read only</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#ffcf8a]/75">
              This page is using the signed demo catalogue and a fixed demo registry. Install,
              enable, uninstall, save and rollback are disabled. Open the installed desktop app to
              manage real plugins.
            </p>
          </div>
        </div>
      )}

      {storeError && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[#ff8a8a]/25 bg-[#ff8a8a]/[0.05] px-4 py-3 text-[11px] text-[#ffb4b4]">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{storeError}</span>
          <CopyErrorButton text={storeError} />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--line)] bg-white/[0.02] p-1">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const count =
              item.id === "installed"
                ? state.installed.length
                : item.id === "updates"
                  ? state.updatesAvailable
                  : item.id === "history"
                    ? state.history.length
                    : item.id === "browse"
                      ? catalogue?.plugins.length ?? 0
                      : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "focus-ring flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] transition-colors",
                  active
                    ? "bg-white/[0.08] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:bg-white/[0.04] hover:text-[var(--text-primary)]",
                )}
              >
                <Icon size={13} className={active ? "text-accent" : undefined} />
                {item.label}
                {count > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[8.5px] tabular",
                      item.id === "updates" && count > 0
                        ? "bg-accent/15 text-accent"
                        : "bg-white/[0.06] text-[var(--text-tertiary)]",
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 text-[9.5px] text-faint">
          <ShieldCheck size={11} className="text-accent" />
          Hash and signature verification before install
        </div>
      </div>

      {tab === "browse" && (
        <div className="space-y-5">
          <Panel className="p-3.5">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="relative min-w-0 flex-1">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]"
                />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search modules, tags or authors…"
                  aria-label="Search modules"
                  className="focus-ring h-9 w-full rounded-[9px] border border-[var(--line)] bg-white/[0.04] pl-9 pr-3 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors hover:bg-white/[0.06]"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 text-[10px] text-faint">
                  <SlidersHorizontal size={11} /> Type
                </span>
                <div className="flex rounded-lg border border-[var(--line)] bg-white/[0.02] p-0.5">
                  {(["all", "frontend", "native"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setTypeFilter(value)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[10.5px] capitalize transition-colors",
                        typeFilter === value
                          ? "bg-white/[0.08] text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <CategoryChip
                active={category === "all"}
                label="All modules"
                count={catalogue?.plugins.length ?? 0}
                onClick={() => setCategory("all")}
              />
              {PLUGIN_CATEGORIES.map((item) => (
                <CategoryChip
                  key={item.id}
                  active={category === item.id}
                  label={item.label}
                  count={categoryCounts[item.id] ?? 0}
                  icon={<CategoryIcon category={item.id} size={11} />}
                  onClick={() => setCategory(item.id)}
                />
              ))}
            </div>
          </Panel>

          {featured.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles size={13} className="text-accent" />
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-faint">
                  Featured modules
                </h3>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {featured.map((entry) => (
                  <CatalogueCard
                    key={entry.manifest.id}
                    entry={entry}
                    installed={installedById.get(entry.manifest.id)}
                    windows={state.windows}
                    previewMode={previewMode}
                    busy={busyKey !== null}
                    featured
                    onDetails={() => setDetailId(entry.manifest.id)}
                    onInstall={(version) => handleInstall(entry.manifest.id, version)}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-faint">
                  {showFeatured ? "All modules" : "Filtered modules"}
                </h3>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {category === "all" ? "Every category" : categoryBlurb(category)} ·{" "}
                  {filteredEntries.length} result{filteredEntries.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            {remaining.length === 0 ? (
              <EmptyState
                icon={<Search size={18} />}
                title="No modules match"
                description="Try a different search term, category or plugin type. The catalogue includes frontend and native entries."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setQuery("");
                      setCategory("all");
                      setTypeFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {remaining.map((entry) => (
                  <CatalogueCard
                    key={entry.manifest.id}
                    entry={entry}
                    installed={installedById.get(entry.manifest.id)}
                    windows={state.windows}
                    previewMode={previewMode}
                    busy={busyKey !== null}
                    onDetails={() => setDetailId(entry.manifest.id)}
                    onInstall={(version) => handleInstall(entry.manifest.id, version)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "installed" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-faint">
                Installed modules
              </h3>
              <p className="mt-0.5 text-[10.5px] text-muted">
                {state.installed.length} on this device · {state.updatesAvailable} update
                {state.updatesAvailable === 1 ? "" : "s"} available
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setTab("browse")}>
              <Store size={12} /> Browse more
            </Button>
          </div>
          {state.installed.length === 0 ? (
            <EmptyState
              icon={<Boxes size={18} />}
              title="Nothing installed yet"
              description="Browse the catalogue and install a declarative module. New installations start disabled so you can review permissions first."
              action={
                <Button variant="primary" size="sm" onClick={() => setTab("browse")}>
                  Browse modules
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {state.installed.map((plugin) => (
                <InstalledCard
                  key={plugin.manifest.id}
                  plugin={plugin}
                  previewMode={previewMode}
                  busy={busyKey !== null}
                  onDetails={() => setDetailId(plugin.manifest.id)}
                  onConfigure={() => setSettingsId(plugin.manifest.id)}
                  onToggle={(enabled) => handleToggle(plugin.manifest.id, enabled)}
                  onUninstall={() => openUninstall(plugin.manifest.id)}
                  onUpdate={() =>
                    plugin.update && handleInstall(plugin.manifest.id, plugin.update.version)
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "updates" && (
        <div className="space-y-4">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-faint">
              Available updates
            </h3>
            <p className="mt-0.5 text-[10.5px] text-muted">
              Updates are installed from the verified catalogue and keep a package snapshot for
              rollback.
            </p>
          </div>
          {updates.length === 0 ? (
            <EmptyState
              icon={<CheckCircle size={18} />}
              title="Everything is current"
              description="No installed module has a newer catalogue version. Refresh the catalogue to check GitHub again."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleRefresh()}
                  disabled={previewMode || busyKey !== null}
                >
                  <RefreshCw size={12} /> Refresh
                </Button>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {updates.map((plugin) => (
                <UpdateRow
                  key={plugin.manifest.id}
                  plugin={plugin}
                  previewMode={previewMode}
                  busy={busyKey !== null}
                  onDetails={() => setDetailId(plugin.manifest.id)}
                  onUpdate={() =>
                    plugin.update && handleInstall(plugin.manifest.id, plugin.update.version)
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "history" && (
        <div className="space-y-4">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-faint">
              Installation history
            </h3>
            <p className="mt-0.5 text-[10.5px] text-muted">
              Every install, update, configuration change, verification and rollback is recorded
              locally.
            </p>
          </div>
          {history.length === 0 ? (
            <EmptyState
              icon={<History size={18} />}
              title="No history yet"
              description="Installing, enabling or configuring a module writes an entry here. History survives restarts."
            />
          ) : (
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-[var(--line)]">
                {history.map((entry) => (
                  <HistoryRow key={entry.id} entry={entry} />
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}

      {tab === "security" && (
        <SecurityTab
          state={state}
          previewMode={previewMode}
          busy={busyKey !== null}
          onRefresh={() => void handleRefresh()}
          onAllowUnsigned={handleAllowUnsigned}
          onNativeConsent={handleNativeConsent}
          onChooseLocal={(mode) => void chooseLocal(mode)}
        />
      )}

      <PluginDetailsModal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        entry={detailEntry}
        installed={detailInstalled}
        state={state}
        previewMode={previewMode}
        busyKey={busyKey}
        runtime={runtime}
        previewValues={previewMode ? previewRuntimeValues() : undefined}
        verification={detailVerification}
        preflight={detailPreflight}
        onInstall={handleInstall}
        onUninstall={openUninstall}
        onToggle={handleToggle}
        onConfigure={(plugin) => setSettingsId(plugin.manifest.id)}
        onVerify={handleVerify}
        onPreflight={handlePreflight}
      />

      {settingsInstalled && (
        <PluginSettingsModal
          open={settingsId !== null}
          onClose={() => setSettingsId(null)}
          installed={settingsInstalled}
          previewMode={previewMode}
          busyKey={busyKey}
          onSave={handleSaveSettings}
          onRollback={handleRollback}
        />
      )}

      <Modal
        open={installTarget !== null}
        onClose={() => setInstallTarget(null)}
        title={`Install ${installEntry?.manifest.name ?? "module"}?`}
        description="The installer verifies the package hash, signature, manifest, compatibility and dependencies before writing anything."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setInstallTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={confirmCatalogueInstall}
              disabled={
                previewMode ||
                busyKey !== null ||
                !installEntry ||
                installEntry.manifest.type === "native"
              }
            >
              <Download size={13} /> Install verified package
            </Button>
          </>
        }
      >
        {installEntry && <InstallSummary entry={installEntry} version={installTarget?.version} />}
      </Modal>

      <Modal
        open={uninstallId !== null}
        onClose={() => setUninstallId(null)}
        title={`Uninstall ${uninstallPlugin?.manifest.name ?? "module"}?`}
        description="This removes the installed payload, configuration, snapshots and history for this module on this device."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setUninstallId(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={confirmUninstall}
              disabled={previewMode || busyKey !== null || (dependents.length > 0 && !forceRemove)}
            >
              <Trash2 size={13} /> Uninstall
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-[10px] border border-[#ff8a8a]/20 bg-[#ff8a8a]/[0.04] px-3 py-2.5 text-[10.5px] leading-relaxed text-[#ffb4b4]">
            <TriangleAlert size={13} className="mt-0.5 shrink-0" />
            <span>
              This action cannot be undone. The packaged files are deleted from the Lucent plugin
              root and the module stops contributing immediately.
            </span>
          </div>
          {dependents.length > 0 && (
            <div className="rounded-[10px] border border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.05] p-3">
              <p className="text-[10.5px] font-medium text-[#ffcf8a]">
                Required by {dependents.map((plugin) => plugin.manifest.name).join(", ")}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-[#ffcf8a]/80">
                Those modules must be removed too, because their dependency would be missing.
              </p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-[10.5px] text-[var(--text-secondary)]">
                  Remove dependent modules too
                </span>
                <Toggle
                  checked={forceRemove}
                  onChange={setForceRemove}
                  label="Remove dependent modules too"
                />
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={localTarget !== null}
        onClose={() => setLocalTarget(null)}
        title="Install a local module"
        description="Local packages are not signed by the catalogue key. You must explicitly trust this source."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setLocalTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={confirmLocalInstall}
              disabled={previewMode || busyKey !== null || !localTarget?.trusted}
            >
              <Upload size={13} /> Install trusted package
            </Button>
          </>
        }
      >
        {localTarget && (
          <div className="space-y-3">
            <div className="rounded-[10px] border border-[var(--line)] bg-black/15 px-3 py-2.5">
              <p className="text-[9.5px] uppercase tracking-[0.14em] text-faint">
                {localTarget.mode === "folder" ? "Plugin folder" : "Package file"}
              </p>
              <p className="mt-1 break-all font-mono text-[10.5px] text-[var(--text-secondary)]">
                {localTarget.path}
              </p>
            </div>
            <div className="rounded-[10px] border border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.05] px-3 py-2.5 text-[10.5px] leading-relaxed text-[#ffcf8a]">
              <p className="flex items-center gap-1.5 font-medium">
                <ShieldAlert size={13} /> Unsigned local code path
              </p>
              <p className="mt-1 text-[#ffcf8a]/80">
                {localTarget.mode === "folder"
                  ? "The folder must contain a valid manifest.json. Frontend folders are read as declarative packages. Native folders install metadata and a module binary as privileged, but the binary is never loaded by this build."
                  : "Package JSON is parsed and validated, but the hash is only recorded locally because there is no publisher signature to check against a trusted key."}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setLocalTarget((current) =>
                  current ? { ...current, trusted: !current.trusted } : current,
                )
              }
              className={cn(
                "flex w-full items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-left transition-colors",
                localTarget.trusted
                  ? "border-accent/35 bg-accent/[0.06]"
                  : "border-[var(--line)] bg-white/[0.02] hover:bg-white/[0.04]",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                  localTarget.trusted
                    ? "border-accent bg-accent text-[#101408]"
                    : "border-[var(--line-strong)]",
                )}
              >
                {localTarget.trusted && <CheckCircle size={11} />}
              </span>
              <span className="text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
                I trust this local package and understand it can change Lucent behaviour. I will
                only install packages I obtained from a source I trust.
              </span>
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Cards and small pieces                                                     */
/* -------------------------------------------------------------------------- */

function Stat({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: number;
  accent?: boolean;
}) {
  return (
    <div className="min-w-[86px] rounded-[12px] border border-[var(--line)] bg-black/15 px-3 py-2.5 text-center">
      <p
        className={cn(
          "tabular font-display text-[22px] font-medium tracking-[-0.03em]",
          accent ? "text-accent" : "text-[var(--text-primary)]",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[9px] uppercase tracking-[0.14em] text-faint">{label}</p>
    </div>
  );
}

function CategoryChip({
  active,
  label,
  count,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  icon?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "focus-ring inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] transition-colors",
        active
          ? "border-accent/35 bg-accent/[0.08] text-accent"
          : "border-[var(--line)] bg-white/[0.02] text-[var(--text-secondary)] hover:bg-white/[0.05] hover:text-[var(--text-primary)]",
      )}
    >
      {icon}
      {label}
      <span className={cn("tabular text-[9px]", active ? "text-accent/70" : "text-faint")}>
        {count}
      </span>
    </button>
  );
}

function CatalogueCard({
  entry,
  installed,
  windows,
  previewMode,
  busy,
  featured = false,
  onDetails,
  onInstall,
}: {
  entry: PluginCatalogueEntry;
  installed?: InstalledPluginView;
  windows: WindowsInfo;
  previewMode: boolean;
  busy: boolean;
  featured?: boolean;
  onDetails: () => void;
  onInstall: (version?: string) => void;
}) {
  const manifest = entry.manifest;
  const isNative = manifest.type === "native";
  const update = installed?.update ?? null;
  const accent = manifest.screenshots.find((shot) => shot.accent)?.accent ?? "#B6F09C";

  return (
    <Panel
      className={cn(
        "group relative flex h-full flex-col overflow-hidden p-4 transition-colors hover:border-white/20",
        featured && "bg-white/[0.012]",
      )}
    >
      <span
        className="absolute inset-x-0 top-0 h-px opacity-70"
        style={{ background: `linear-gradient(90deg, transparent, ${accent}80, transparent)` }}
      />
      <button type="button" onClick={onDetails} className="flex items-start gap-3 text-left">
        <PluginAvatar manifest={manifest} settings={installed?.settings} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h4 className="truncate text-[13px] font-medium">{manifest.name}</h4>
            {featured && <Sparkles size={11} className="shrink-0 text-accent" />}
          </div>
          <p className="mt-0.5 truncate text-[10px] text-faint">
            {manifest.author} · v{manifest.version}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={manifest.category} />
            <TypeBadge type={manifest.type} />
          </div>
        </div>
      </button>

      <p className="mt-2.5 line-clamp-2 text-[11.5px] leading-relaxed text-muted">
        {manifest.description}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <CompatibilityBadge manifest={manifest} windows={windows} />
        {installed && <StatusBadge status={installed.status} />}
        {installed && <VerifiedBadge verified={installed.verified} />}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <span className="flex items-center gap-2.5 text-[9.5px] text-faint">
          <span className="inline-flex items-center gap-1">
            <Download size={10} /> {formatDownloads(entry.downloads)}
          </span>
          {entry.rating != null && (
            <span className="inline-flex items-center gap-1">
              <Sparkles size={10} className="text-[#e8d48b]" /> {entry.rating.toFixed(1)}
            </span>
          )}
        </span>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={onDetails}>
            Details
          </Button>
          {installed ? (
            update ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onInstall(update.version)}
                disabled={previewMode || busy}
              >
                <Download size={11} /> Update
              </Button>
            ) : (
              <span className="chip">Installed</span>
            )
          ) : isNative ? (
            <Button variant="secondary" size="sm" onClick={onDetails} disabled={false}>
              Browse only
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onInstall()}
              disabled={previewMode || busy}
            >
              <Download size={11} /> Install
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}

function InstalledCard({
  plugin,
  previewMode,
  busy,
  onDetails,
  onConfigure,
  onToggle,
  onUninstall,
  onUpdate,
}: {
  plugin: InstalledPluginView;
  previewMode: boolean;
  busy: boolean;
  onDetails: () => void;
  onConfigure: () => void;
  onToggle: (enabled: boolean) => void;
  onUninstall: () => void;
  onUpdate: () => void;
}) {
  const manifest = plugin.manifest;
  const isNative = manifest.type === "native";
  return (
    <Panel className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onDetails} className="flex min-w-0 items-start gap-3 text-left">
          <PluginAvatar manifest={manifest} settings={plugin.settings} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="truncate text-[13px] font-medium">{manifest.name}</h4>
              <span className="rounded border border-[var(--line)] bg-white/[0.03] px-1 py-0.5 font-mono text-[9px] text-faint">
                v{manifest.version}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-faint">
              {manifest.author} · {categoryLabel(manifest.category)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={plugin.status} />
              <TypeBadge type={manifest.type} />
              <VerifiedBadge verified={plugin.verified} />
              {plugin.effectsState && plugin.effectsState.count > 0 && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[8.5px]",
                    plugin.effectsState.applied
                      ? "border-accent/25 bg-accent/[0.07] text-accent"
                      : "border-[var(--line)] bg-white/[0.03] text-faint",
                  )}
                >
                  <Sparkles size={9} />
                  {plugin.effectsState.applied
                    ? `${plugin.effectsState.count} effect${plugin.effectsState.count === 1 ? "" : "s"} applied`
                    : "Windows effects"}
                </span>
              )}
            </div>
          </div>
        </button>
        <Button variant="ghost" size="sm" onClick={onDetails}>
          Details <ChevronRight size={11} />
        </Button>
      </div>

      {plugin.statusDetail && (
        <p className="mt-2.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-[#ffcf8a]">
          <TriangleAlert size={11} className="mt-0.5 shrink-0" /> {plugin.statusDetail}
        </p>
      )}

      {plugin.update && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-accent/25 bg-accent/[0.05] px-2.5 py-1.5">
          <span className="text-[10px] text-accent">
            v{plugin.update.version} available
            {plugin.update.size ? ` · ${formatBytes(plugin.update.size)}` : ""}
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={onUpdate}
            disabled={previewMode || busy}
          >
            <Download size={11} /> Update
          </Button>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
        <div className="flex items-center gap-2">
          <Toggle
            checked={plugin.enabled}
            onChange={onToggle}
            disabled={previewMode || busy || isNative}
            label={`Enable ${manifest.name}`}
          />
          <span className="text-[10px] text-faint">
            {isNative ? "Blocked · no runtime" : plugin.enabled ? "Enabled" : "Disabled"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={onConfigure}>
            <Settings2 size={12} /> Settings
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-[#ffb4b4]/80 hover:text-[#ffb4b4]"
            onClick={onUninstall}
            disabled={previewMode || busy}
            aria-label={`Uninstall ${manifest.name}`}
          >
            <Trash2 size={13} />
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function UpdateRow({
  plugin,
  previewMode,
  busy,
  onDetails,
  onUpdate,
}: {
  plugin: InstalledPluginView;
  previewMode: boolean;
  busy: boolean;
  onDetails: () => void;
  onUpdate: () => void;
}) {
  const update = plugin.update;
  if (!update) return null;
  return (
    <Panel className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <PluginAvatar manifest={plugin.manifest} settings={plugin.settings} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[12.5px] font-medium">{plugin.manifest.name}</h4>
            <span className="font-mono text-[9.5px] text-faint">
              v{plugin.manifest.version} → v{update.version}
            </span>
          </div>
          <p className="mt-0.5 line-clamp-1 text-[10.5px] text-muted">
            {update.changelog ?? "No changelog was published for this release."}
          </p>
          <p className="mt-1 text-[9px] text-faint">
            {formatDate(update.publishedAt)}
            {update.size ? ` · ${formatBytes(update.size)}` : ""}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onDetails}>
          Details
        </Button>
        <Button variant="primary" size="sm" onClick={onUpdate} disabled={previewMode || busy}>
          <Download size={12} /> Install update
        </Button>
      </div>
    </Panel>
  );
}

function HistoryRow({ entry }: { entry: PluginHistoryEntry }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span
        className={cn(
          "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
          entry.success
            ? "border-accent/20 bg-accent/[0.05] text-accent"
            : "border-[#ff8a8a]/20 bg-[#ff8a8a]/[0.05] text-[#ffb4b4]",
        )}
      >
        {entry.success ? <BadgeCheck size={13} /> : <TriangleAlert size={13} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px]">
          <span className="font-medium">{actionLabel(entry.action)}</span>{" "}
          <span className="text-[var(--text-secondary)]">{entry.pluginName}</span>{" "}
          <span className="text-faint">v{entry.version}</span>
        </p>
        {entry.detail && (
          <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{entry.detail}</p>
        )}
        <p className="mt-1 flex items-center gap-1 text-[9px] text-faint">
          <Clock3 size={9} /> {formatDateTime(entry.at)}
        </p>
      </div>
      <span
        className={cn(
          "shrink-0 rounded-full border px-2 py-0.5 text-[8.5px] uppercase tracking-[0.1em]",
          entry.success
            ? "border-accent/20 bg-accent/[0.05] text-accent"
            : "border-[#ff8a8a]/20 bg-[#ff8a8a]/[0.05] text-[#ffb4b4]",
        )}
      >
        {entry.success ? "ok" : "failed"}
      </span>
    </li>
  );
}

function SecurityTab({
  state,
  previewMode,
  busy,
  onRefresh,
  onAllowUnsigned,
  onNativeConsent,
  onChooseLocal,
}: {
  state: PluginSnapshotState;
  previewMode: boolean;
  busy: boolean;
  onRefresh: () => void;
  onAllowUnsigned: (allow: boolean) => void;
  onNativeConsent: (consented: boolean) => void;
  onChooseLocal: (mode: "folder" | "package") => void;
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-12">
      <div className="space-y-4 xl:col-span-8">
        <Panel className="p-5">
          <SectionHeader
            eyebrow="Trust"
            title="Package signing and permissions"
            description="Remote catalogue packages must match a known SHA-256 hash and carry an Ed25519 signature from a trusted key."
          />
          <div className="mt-3 divide-y divide-[var(--line)]">
            <SettingRowLocal
              icon={<KeyRound size={14} />}
              title="Allow unsigned remote packages"
              description="Off by default. Turning this on accepts remote packages with no trusted signature and weakens supply-chain protection."
              control={
                <Toggle
                  checked={state.allowUnsigned}
                  onChange={onAllowUnsigned}
                  disabled={previewMode || busy}
                  label="Allow unsigned remote packages"
                />
              }
            />
            <SettingRowLocal
              icon={<ShieldCheck size={14} />}
              title="Frontend permissions"
              description="Declarative views receive data only through one permission-gated bridge. They cannot invoke arbitrary Tauri commands."
              control={<span className="chip">gated</span>}
            />
            <SettingRowLocal
              icon={<ShieldAlert size={14} />}
              title="Native privileges"
              description="Native modules are clearly labelled as trusted, privileged code. Process isolation is not a security sandbox."
              control={<span className="chip">privileged</span>}
            />
          </div>
          <div className="mt-4">
            <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
              <KeyRound size={11} /> Trusted keys
            </p>
            <ul className="space-y-1.5">
              {state.trustedKeys.map((key) => (
                <li
                  key={key.keyId}
                  className="flex items-center justify-between gap-3 rounded-[9px] border border-[var(--line)] bg-black/10 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[10.5px] text-[var(--text-secondary)]">{key.name}</p>
                    <p className="truncate font-mono text-[9px] text-faint">{key.keyId}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] uppercase tracking-[0.1em]",
                      key.builtIn
                        ? "bg-accent/10 text-accent"
                        : "bg-white/[0.05] text-[var(--text-tertiary)]",
                    )}
                  >
                    {key.builtIn ? "built-in" : "user"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
              Verify a publisher's key fingerprint out of band before trusting it. The demo key in
              this repository is development-only and must be replaced for any public catalogue.
            </p>
          </div>
        </Panel>

        <Panel className="p-5">
          <SectionHeader
            eyebrow="Native runtime"
            title="Optional native modules"
            description="This build has no injection runtime. Native plugins can be inspected as metadata but never loaded."
          />
          <div
            className={cn(
              "mt-3 flex items-start gap-2 rounded-[10px] border px-3 py-2.5 text-[10.5px] leading-relaxed",
              state.nativeRuntime.runtimeAvailable
                ? "border-accent/25 bg-accent/[0.05] text-accent"
                : "border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.05] text-[#ffcf8a]",
            )}
          >
            {state.nativeRuntime.runtimeAvailable ? (
              <ShieldCheck size={14} className="mt-0.5 shrink-0" />
            ) : (
              <ShieldAlert size={14} className="mt-0.5 shrink-0" />
            )}
            <div>
              <p className="font-medium">
                {state.nativeRuntime.runtimeAvailable
                  ? "Native runtime reported available"
                  : "Native runtime unavailable"}
              </p>
              <p className="mt-0.5 opacity-80">{state.nativeRuntime.detail}</p>
            </div>
          </div>
          <div className="mt-3 divide-y divide-[var(--line)]">
            <SettingRowLocal
              icon={<Shield size={14} />}
              title="I understand native modules are privileged"
              description="Records consent for a future runtime. It does not enable a module or ship an injector."
              control={
                <Toggle
                  checked={state.nativeRuntime.consented}
                  onChange={onNativeConsent}
                  disabled={previewMode || busy}
                  label="Native execution consent"
                />
              }
            />
            <SettingRowLocal
              icon={<Layers size={14} />}
              title="Process targeting policy"
              description={state.nativeRuntime.policy}
              control={<span className="chip">explicit</span>}
            />
            <SettingRowLocal
              icon={<BadgeCheck size={14} />}
              title="Injection supported"
              description="Whether this build can load a native module into a targeted process."
              control={
                <span className="chip">
                  {state.nativeRuntime.injectionSupported ? "yes" : "no"}
                </span>
              }
            />
          </div>
          <p className="mt-3 text-[9.5px] leading-relaxed text-faint">
            Native plugins are installed only from a local folder, marked trusted and disabled by
            default. Wildcard targets, protected processes and unknown executables are rejected by
            the host. No native DLL is shipped with this repository.
          </p>
        </Panel>

        <Panel className="p-5">
          <SectionHeader
            eyebrow="Catalogue"
            title="GitHub-hosted modules"
            description="The catalogue is fetched over HTTPS and cached locally. If refresh fails, the bundled offline copy remains verified."
          />
          <div className="mt-3 space-y-1.5">
            <InfoRow label="Source" value={state.catalogueSource} />
            <InfoRow label="Generated" value={formatDateTime(state.catalogue.generatedAt)} />
            <InfoRow label="Fetched" value={formatDateTime(state.catalogueFetchedAt)} />
            <InfoRow label="Modules" value={String(state.catalogue.plugins.length)} />
            {state.catalogueError && (
              <div className="flex items-start gap-2 rounded-[8px] border border-[#ff8a8a]/20 bg-[#ff8a8a]/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-[#ffb4b4]">
                <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  {state.catalogueError}
                </p>
                <CopyErrorButton text={state.catalogueError} />
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={onRefresh}
              disabled={previewMode || busy}
            >
              <RefreshCw size={12} /> Refresh from GitHub
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onChooseLocal("folder")}
              disabled={previewMode || busy}
            >
              <FolderOpen size={12} /> Install local folder
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onChooseLocal("package")}
              disabled={previewMode || busy}
            >
              <Upload size={12} /> Install local package
            </Button>
          </div>
        </Panel>
      </div>

      <div className="space-y-4 xl:col-span-4">
        <Panel className="p-5">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
            <HardDrive size={11} /> Local storage
          </p>
          <p className="mt-3 break-all rounded-[8px] border border-[var(--line)] bg-black/15 px-2.5 py-2 font-mono text-[9.5px] text-[var(--text-secondary)]">
            {state.pluginRoot}
          </p>
          <div className="mt-3 space-y-1.5">
            <InfoRow label="Registry" value="plugins/registry.json" />
            <InfoRow label="Payloads" value="installed/<id>/<version>" />
            <InfoRow label="Snapshots" value="snapshots/<id>" />
            <InfoRow label="Unsigned" value={state.allowUnsigned ? "allowed" : "blocked"} />
          </div>
          <p className="mt-3 text-[9.5px] leading-relaxed text-faint">
            Installation is staged and applied atomically. A failed package does not replace a
            working version.
          </p>
        </Panel>

        <Panel className="p-5">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
            <ShieldCheck size={11} /> Security model
          </p>
          <ul className="mt-3 space-y-2 text-[10px] leading-relaxed text-muted">
            <li className="flex items-start gap-1.5">
              <CheckCircle size={11} className="mt-0.5 shrink-0 text-accent" />
              Declarative frontend views execute no third-party JavaScript and cannot call Tauri
              commands directly.
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle size={11} className="mt-0.5 shrink-0 text-accent" />
              Manifests, entry points, file paths, config schema, compatibility and dependencies are
              validated by Rust before install.
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle size={11} className="mt-0.5 shrink-0 text-accent" />
              Configuration changes create snapshots; updates keep the previous package so rollback
              is possible.
            </li>
            <li className="flex items-start gap-1.5">
              <TriangleAlert size={11} className="mt-0.5 shrink-0 text-[#ffcf8a]" />
              Process isolation here is an engineering boundary, not a security sandbox.
            </li>
            <li className="flex items-start gap-1.5">
              <TriangleAlert size={11} className="mt-0.5 shrink-0 text-[#ffcf8a]" />
              No native injector is included, and Lucent does not modify protected Windows files or
              bypass OS security.
            </li>
          </ul>
        </Panel>

        <Panel className="p-5">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
            <Package size={11} /> Package pipeline
          </p>
          <ol className="mt-3 space-y-2">
            {[
              "Fetch package over HTTPS",
              "Verify SHA-256 and Ed25519 signature",
              "Validate manifest, files, permissions and view",
              "Check Windows build, architecture and dependencies",
              "Stage, hash-check and commit atomically",
              "Record history and package snapshot",
            ].map((step, index) => (
              <li key={step} className="flex items-start gap-2 text-[10px] leading-relaxed text-muted">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-white/[0.03] text-[8.5px] text-faint">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}

function InstallSummary({
  entry,
  version,
}: {
  entry: PluginCatalogueEntry;
  version?: string;
}) {
  const manifest = entry.manifest;
  const selected =
    entry.versions.find((item) => item.version === version) ??
    entry.versions[entry.versions.length - 1];
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <PluginAvatar manifest={manifest} />
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium">{manifest.name}</p>
          <p className="text-[10px] text-faint">
            {manifest.author} · v{selected?.version ?? manifest.version} · {categoryLabel(manifest.category)}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <TypeBadge type={manifest.type} />
            <CategoryBadge category={manifest.category} />
          </div>
        </div>
      </div>
      <div className="space-y-1.5 rounded-[10px] border border-[var(--line)] bg-black/10 p-3">
        <InfoRow label="Package SHA-256" value={shortHash(selected?.sha256)} />
        <InfoRow label="Signature key" value={selected?.keyId ?? "Unsigned"} />
        <InfoRow label="Size" value={formatBytes(selected?.size ?? 0)} />
        <InfoRow label="Published" value={formatDate(selected?.publishedAt)} />
        <InfoRow
          label="Windows build"
          value={manifest.compatibility.minBuild ? `≥ ${manifest.compatibility.minBuild}` : "Any"}
        />
      </div>
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-faint">
          <KeyRound size={11} /> Requested permissions
        </p>
        {manifest.permissions.length === 0 ? (
          <p className="text-[10.5px] text-muted">No runtime permissions requested.</p>
        ) : (
          <ul className="space-y-1.5">
            {manifest.permissions.map((permission) => {
              const meta = permissionMeta(permission);
              return (
                <li key={permission} className="flex items-start justify-between gap-3 rounded-[8px] border border-[var(--line)] px-2.5 py-1.5">
                  <div>
                    <p className="text-[10.5px] text-[var(--text-secondary)]">{meta.label}</p>
                    <p className="text-[9px] text-faint">{meta.detail}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-1.5 py-0.5 text-[8px] uppercase tracking-[0.1em]",
                      meta.level === "high"
                        ? "bg-[#ff8a8a]/10 text-[#ffb4b4]"
                        : "bg-accent/10 text-accent",
                    )}
                  >
                    {meta.level}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="flex items-start gap-1.5 rounded-[9px] border border-accent/20 bg-accent/[0.04] px-2.5 py-2 text-[9.5px] leading-relaxed text-accent/85">
        <ShieldCheck size={12} className="mt-0.5 shrink-0" />
        The plugin is installed disabled. Nothing in this package executes automatically, and
        frontend views are rendered as declarative data by the host.
      </p>
    </div>
  );
}

function SettingRowLocal({
  icon,
  title,
  description,
  control,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  control: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white/[0.03] text-[var(--text-secondary)]">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium">{title}</p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{description}</p>
        </div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[10px]">
      <span className="shrink-0 text-faint">{label}</span>
      <span className="min-w-0 truncate text-right text-[var(--text-secondary)]">{value}</span>
    </div>
  );
}

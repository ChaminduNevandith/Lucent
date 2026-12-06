import { useEffect } from "react";
import {
  BriefcaseBusiness,
  Gamepad2,
  Blocks,
  ChevronDown,
  LayoutDashboard,
  PanelsTopLeft,
  Palette,
  Settings2,
  SlidersHorizontal,
  Store,
  Zap,
  Feather,
  Sparkles,
  Circle,
  Video,
} from "lucide-react";
import type { PageId, PerformanceMode } from "../../types";
import { navItems } from "../../lib/navigation";
import { useUiStore } from "../../stores/ui";
import { useConfig, useConfigStore } from "../../stores/config";
import { usePluginStore } from "../../stores/plugins";
import { commands, errorMessage } from "../../lib/tauri";
import { Logo } from "../ui/Logo";
import { cn } from "../../lib/utils";

const icons: Record<PageId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  widgets: Blocks,
  marketplace: Store,
  appearance: Palette,
  windows: SlidersHorizontal,
  wallpaper: Video,
  layouts: PanelsTopLeft,
  settings: Settings2,
};

const modes: { key: PerformanceMode; label: string; icon: typeof Zap }[] = [
  { key: "performance", label: "Performance", icon: Feather },
  { key: "balanced", label: "Balanced", icon: Circle },
  { key: "visual", label: "Visual", icon: Sparkles },
  { key: "work", label: "Work", icon: BriefcaseBusiness },
  { key: "gaming", label: "Gaming", icon: Gamepad2 },
];

export function Sidebar() {
  const page = useUiStore((s) => s.page);
  const setPage = useUiStore((s) => s.setPage);
  const config = useConfig();
  const toast = useUiStore((s) => s.toast);
  const saving = useConfigStore((s) => s.saving);
  const configError = useConfigStore((s) => s.error);
  const updatesAvailable = usePluginStore((s) => s.state?.updatesAvailable ?? 0);
  const loadPlugins = usePluginStore((s) => s.load);

  useEffect(() => {
    void loadPlugins(true);
  }, [loadPlugins]);

  const setMode = async (mode: PerformanceMode) => {
    try {
      await commands.setPerformanceMode(mode);
    } catch (error) {
      toast("Could not change profile", errorMessage(error), "error");
    }
  };

  const activeMode = modes.find((m) => m.key === config.settings.performanceMode) ?? modes[1];
  const ModeIcon = activeMode.icon;

  return (
    <aside className="sidebar-surface flex w-[232px] shrink-0 flex-col">
      <div className="flex h-[68px] shrink-0 items-center gap-2.5 px-5">
        <Logo size={27} className="text-[var(--text-primary)]" />
        <div className="leading-none">
          <span className="font-display text-[15px] font-semibold tracking-[-0.01em]">Lucent</span>
          <span className="ml-2 align-middle text-[9px] font-medium uppercase tracking-[0.14em] text-faint">
            desktop
          </span>
        </div>
      </div>

      <nav className="mt-3 flex flex-1 flex-col gap-0.5 px-3" aria-label="Main">
        <p className="mb-2 px-3 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-faint">
          Compose
        </p>
        {navItems.map((item) => {
          const Icon = icons[item.id];
          const active = page === item.id;
          const badge =
            item.id === "marketplace" && updatesAvailable > 0
              ? String(updatesAvailable)
              : item.badge;
          return (
            <button
              key={item.id}
              onClick={() => setPage(item.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-9 items-center gap-3 rounded-[9px] px-3 text-[12.5px] transition-all duration-150",
                active
                  ? "bg-white/[0.065] font-medium text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-white/[0.035] hover:text-[var(--text-primary)]",
              )}
            >
              {active && (
                <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-accent" />
              )}
              <Icon
                size={15.5}
                strokeWidth={1.7}
                className={active ? "text-accent" : "text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]"}
              />
              <span className="flex-1 text-left">{item.label}</span>
              {badge && (
                <span
                  className={cn(
                    "rounded-full border px-1.5 py-0.5 text-[9px] tabular",
                    item.id === "marketplace" && updatesAvailable > 0
                      ? "border-accent/30 bg-accent/10 text-accent"
                      : "border-[var(--line)] bg-white/[0.04] text-[var(--text-tertiary)]",
                  )}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-3 pb-4">
        <div className="rounded-[14px] border border-[var(--line)] bg-white/[0.025] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
              Profile
            </span>
            <ChevronDown size={12} className="text-[var(--text-tertiary)]" />
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <ModeIcon size={14} className="text-accent" />
            <span className="text-[12px] font-medium">{activeMode.label}</span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg border border-[var(--line)] bg-black/10 p-0.5">
            {modes.map((mode) => (
              <button
                key={mode.key}
                onClick={() => void setMode(mode.key)}
                className={cn(
                  "flex h-6 items-center justify-center gap-1 rounded-[6px] text-[9.5px] transition-colors",
                  config.settings.performanceMode === mode.key
                    ? "bg-white/[0.09] text-[var(--text-primary)]"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]",
                )}
                title={mode.label}
              >
                <mode.icon size={10} />
                <span className="hidden xl:inline">{mode.label.slice(0, 4)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between px-1.5">
          <span className="text-[9.5px] text-faint">v0.1.0 · local</span>
          <span
            title={configError ?? undefined}
            className={cn(
              "flex items-center gap-1.5 text-[9.5px]",
              saving ? "text-accent" : configError ? "text-[#ffb4b4]" : "text-faint",
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                saving
                  ? "animate-pulse bg-accent"
                  : configError
                    ? "bg-[#ff8a8a]"
                    : "bg-[var(--text-tertiary)]/60",
              )}
            />
            {saving ? "Saving" : configError ? "Sync issue" : "Saved"}
          </span>
        </div>
      </div>
    </aside>
  );
}

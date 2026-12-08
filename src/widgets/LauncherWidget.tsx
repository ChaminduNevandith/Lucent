import { useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, Pin, Search, Settings2, X } from "lucide-react";
import type { AppEntry, Shortcut, WidgetInstance } from "../types";
import { commands, errorMessage } from "../lib/tauri";
import { useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { cn } from "../lib/utils";

export function LauncherWidget({
  instance,
  preview,
  compact,
}: {
  instance: WidgetInstance;
  preview?: boolean;
  compact?: boolean;
}) {
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
  const toast = useUiStore((s) => s.toast);
  const s = instance.settings;
  const showSearch = s.showSearch !== false;
  const columns = Math.min(8, Math.max(3, Number(s.columns) || 5));
  const iconSize = Math.min(72, Math.max(32, Number(s.iconSize) || 54));
  const pinnedIds = (s.shortcutIds as string[] | undefined) ?? [];
  const group = (s.group as string) || "All";
  const [query, setQuery] = useState("");
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pinned = useMemo(() => {
    const all: Shortcut[] = config.shortcuts;
    const selected = all.filter((a) => pinnedIds.includes(a.id));
    return selected.filter((a) => group === "All" || a.group === group).slice(0, 12);
  }, [config.shortcuts, pinnedIds, group]);

  useEffect(() => {
    if (preview) return;
    let disposed = false;
    setSearching(true);
    void commands.listApps(false)
      .then((list) => { if (!disposed) setApps(list); })
      .catch((error) => { if (!disposed) toast("App search failed", errorMessage(error), "error"); })
      .finally(() => { if (!disposed) setSearching(false); });
    return () => { disposed = true; };
  }, [preview, toast]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? apps.filter((app) => app.name.toLowerCase().includes(term)) : apps;
  }, [apps, query]);
  const logoFor = (shortcut: Shortcut) =>
    apps.find((app) => app.path.toLowerCase() === shortcut.path.toLowerCase())?.icon
    ?? apps.find((app) => app.name.toLowerCase() === shortcut.name.toLowerCase())?.icon;

  const launch = async (path: string) => {
    try {
      await commands.launchApp(path);
      setQuery("");
      setBrowseOpen(false);
    } catch (error) {
      toast("Could not launch app", errorMessage(error), "error");
    }
  };

  const pinApp = (app: AppEntry) => {
    update((draft) => {
      let shortcut = draft.shortcuts.find((item) => item.path.toLowerCase() === app.path.toLowerCase());
      if (!shortcut) {
        shortcut = { id: app.id, name: app.name, path: app.path, group: app.group || "Apps" };
        draft.shortcuts.push(shortcut);
      }
      const widget = draft.widgets.find((item) => item.id === instance.id);
      if (!widget) return;
      const ids = Array.isArray(widget.settings.shortcutIds) ? widget.settings.shortcutIds as string[] : [];
      if (!ids.includes(shortcut.id)) widget.settings.shortcutIds = [...ids, shortcut.id].slice(0, 16);
      if (widget.settings.group !== "All" && widget.settings.group !== app.group) widget.settings.group = "All";
    });
    toast(`${app.name} pinned`, "Added to Dock shortcuts.", "success");
    setQuery("");
    setBrowseOpen(false);
  };

  const configure = async () => {
    if (preview) {
      toast("Open the widget library to pin applications.");
      return;
    }
    try {
      await commands.openWidgetSettings(instance.id);
    } catch (error) {
      toast("Could not open Dock settings", errorMessage(error), "error");
    }
  };

  return (
    <div className={cn("flex h-full w-full flex-col", compact ? "p-4" : "p-[4cqw]")}>
      <div className="flex shrink-0 items-center justify-between gap-2">
        {showSearch ? (
          <div className="relative flex-1" data-no-drag>
            <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setBrowseOpen(true)}
              placeholder="Browse installed apps"
              className="h-7 w-full rounded-lg border border-white/[0.09] bg-white/[0.04] pl-7 pr-7 text-white/80 outline-none transition-colors placeholder:text-white/25 focus:border-white/20 focus:bg-white/[0.06]"
              style={{ fontSize: "max(11px, 2.9cqw)" }}
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/70"
              >
                <X size={11} />
              </button>
            )}
          </div>
        ) : (
          <span className="text-white/35" style={{ fontSize: "3cqw" }}>
            Quick launch
          </span>
        )}
        <button
          data-no-drag
          onClick={configure}
          aria-label="Configure launcher"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white/25 transition-colors hover:bg-white/[0.07] hover:text-white/70"
        >
          <Settings2 size={12} />
        </button>
      </div>

      {(query.trim() || browseOpen) ? (
        <div className="mt-[2cqw] min-h-0 flex-1 overflow-y-auto scrollbar-none" data-no-drag>
          {searching && results.length === 0 && (
            <p className="py-2 text-white/25" style={{ fontSize: "3cqw" }}>Scanning Start Menu…</p>
          )}
          {!searching && results.length === 0 && (
            <p className="py-2 text-white/25" style={{ fontSize: "3cqw" }}>No matching applications</p>
          )}
          {results.map((app) => (
            <div key={app.id} className="flex w-full items-center gap-1 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-white/[0.06]">
            <button onClick={() => void launch(app.path)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title={`Open ${app.name}`}>
              <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-md bg-white/[0.045] text-white/55">
                {app.icon ? <img src={app.icon} alt="" className="h-6 w-6 object-contain" /> : <AppWindow size={13} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-white/80" style={{ fontSize: "3.1cqw" }}>{app.name}</span>
                <span className="block truncate text-white/25" style={{ fontSize: "2.4cqw" }}>{app.group}</span>
              </span>
            </button>
            <button onClick={() => pinApp(app)} disabled={pinnedIds.some((id) => config.shortcuts.some((item) => item.id === id && item.path.toLowerCase() === app.path.toLowerCase()))} aria-label={`Pin ${app.name} to Dock`} title="Pin to Dock" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white/40 hover:bg-white/10 hover:text-white disabled:opacity-30"><Pin size={12} /></button>
            </div>
          ))}
        </div>
      ) : pinned.length === 0 ? (
        <button
          onClick={() => { if (showSearch) { setBrowseOpen(true); inputRef.current?.focus(); } else { void configure(); } }}
          className="mt-[2cqw] flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/10 text-center transition-colors hover:border-white/20 hover:bg-white/[0.02]"
        >
          <AppWindow size={16} className="text-white/25" />
          <span className="text-white/50" style={{ fontSize: "3.2cqw" }}>Pin your first app</span>
          <span className="text-white/25" style={{ fontSize: "2.5cqw" }}>{showSearch ? "Browse installed apps above" : "Configure Dock to pin apps"}</span>
        </button>
      ) : (
        <div
          className="mt-[2cqw] grid min-h-0 flex-1 content-start gap-x-[2cqw] gap-y-[2.8cqw] overflow-y-auto py-[1cqw] scrollbar-none"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          data-no-drag
        >
          {pinned.map((shortcut) => (
            <button
              key={shortcut.id}
              onClick={() => void launch(shortcut.path)}
              className="group flex min-w-0 flex-col items-center gap-1.5"
              title={`${shortcut.name}${shortcut.group !== "All" ? ` · ${shortcut.group}` : ""}`}
            >
              <span className="flex aspect-square w-full items-center justify-center rounded-[15px] border border-white/[0.12] bg-white/[0.055] text-[17px] font-medium text-white/75 shadow-sm transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-white/25 group-hover:bg-white/[0.11] group-hover:shadow-lg group-hover:text-white" style={{ maxWidth: iconSize }}>
                {logoFor(shortcut) ? (
                  <img src={logoFor(shortcut) ?? ""} alt="" className="h-[82%] w-[82%] object-contain" />
                ) : shortcut.icon ? (
                  <span style={{ fontSize: "max(12px, 3.8cqw)" }}>{shortcut.icon}</span>
                ) : (
                  shortcut.name.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="w-full truncate text-center text-white/55 transition-colors group-hover:text-white/85" style={{ fontSize: "max(10px, 2.5cqw)" }}>
                {shortcut.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

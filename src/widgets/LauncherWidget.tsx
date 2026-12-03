import { useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, Search, Settings2, X } from "lucide-react";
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
  const toast = useUiStore((s) => s.toast);
  const s = instance.settings;
  const showSearch = s.showSearch !== false;
  const columns = Math.min(8, Math.max(3, Number(s.columns) || 5));
  const pinnedIds = (s.shortcutIds as string[] | undefined) ?? [];
  const group = (s.group as string) || "All";
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AppEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pinned = useMemo(() => {
    const all: Shortcut[] = config.shortcuts;
    const selected = all.filter((a) => pinnedIds.includes(a.id));
    return selected.filter((a) => group === "All" || a.group === group).slice(0, 12);
  }, [config.shortcuts, pinnedIds, group]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    let disposed = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void commands
        .listApps(false)
        .then((apps) => {
          if (disposed) return;
          const q = query.trim().toLowerCase();
          setResults(
            apps
              .filter((a) => a.name.toLowerCase().includes(q) || a.group.toLowerCase().includes(q))
              .slice(0, 6),
          );
        })
        .catch((error) => {
          if (!disposed) toast("App search failed", errorMessage(error), "error");
        })
        .finally(() => {
          if (!disposed) setSearching(false);
        });
    }, 180);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [query, toast]);

  const launch = async (path: string) => {
    try {
      await commands.launchApp(path);
      setQuery("");
    } catch (error) {
      toast("Could not launch app", errorMessage(error), "error");
    }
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
              placeholder="Search applications"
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

      {query.trim() ? (
        <div className="mt-[2cqw] min-h-0 flex-1 overflow-y-auto scrollbar-none" data-no-drag>
          {searching && results.length === 0 && (
            <p className="py-2 text-white/25" style={{ fontSize: "3cqw" }}>Scanning Start Menu…</p>
          )}
          {!searching && results.length === 0 && (
            <p className="py-2 text-white/25" style={{ fontSize: "3cqw" }}>No matching applications</p>
          )}
          {results.map((app) => (
            <button
              key={app.id}
              onClick={() => void launch(app.path)}
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-white/[0.06]"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.045] text-white/55">
                <AppWindow size={11} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-white/80" style={{ fontSize: "3.1cqw" }}>{app.name}</span>
                <span className="block truncate text-white/25" style={{ fontSize: "2.4cqw" }}>{app.group}</span>
              </span>
            </button>
          ))}
        </div>
      ) : pinned.length === 0 ? (
        <button
          onClick={configure}
          className="mt-[2cqw] flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/10 text-center transition-colors hover:border-white/20 hover:bg-white/[0.02]"
        >
          <AppWindow size={16} className="text-white/25" />
          <span className="text-white/50" style={{ fontSize: "3.2cqw" }}>Pin your first app</span>
          <span className="text-white/25" style={{ fontSize: "2.5cqw" }}>From the widget library</span>
        </button>
      ) : (
        <div
          className="mt-[2cqw] grid flex-1 content-center gap-[1.8cqw]"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          data-no-drag
        >
          {pinned.map((shortcut) => (
            <button
              key={shortcut.id}
              onClick={() => void launch(shortcut.path)}
              className="group flex flex-col items-center gap-1"
              title={`${shortcut.name}${shortcut.group !== "All" ? ` · ${shortcut.group}` : ""}`}
            >
              <span className="flex aspect-square w-full max-w-[38px] items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.045] text-[13px] font-medium text-white/65 transition-all duration-150 group-hover:border-white/20 group-hover:bg-white/[0.09] group-hover:text-white">
                {shortcut.icon ? (
                  <span style={{ fontSize: "max(12px, 3.8cqw)" }}>{shortcut.icon}</span>
                ) : (
                  shortcut.name.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="w-full truncate text-center text-white/40 transition-colors group-hover:text-white/70" style={{ fontSize: "2.5cqw" }}>
                {shortcut.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

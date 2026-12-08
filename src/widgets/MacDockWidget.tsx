import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { AppEntry, Shortcut, WidgetInstance } from "../types";
import { useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { commands, errorMessage, isTauri } from "../lib/tauri";

export function MacDockWidget({ instance, preview = false }: { instance: WidgetInstance; preview?: boolean }) {
  const shortcuts = useConfigStore((state) => state.config.shortcuts);
  const toast = useUiStore((state) => state.toast);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const ids = Array.isArray(instance.settings.shortcutIds) ? instance.settings.shortcutIds as string[] : [];
  const limit = Math.min(16, Math.max(3, Number(instance.settings.maxApps) || 8));
  const iconSize = Math.min(72, Math.max(32, Number(instance.settings.iconSize) || 58));
  const pinned = useMemo(() => ids.map((id) => shortcuts.find((item) => item.id === id))
    .filter((item): item is Shortcut => Boolean(item)).slice(0, limit), [ids, shortcuts, limit]);

  useEffect(() => {
    if (preview || !isTauri()) return;
    let disposed = false;
    void commands.listApps(false).then((list) => { if (!disposed) setApps(list); }).catch(() => {});
    return () => { disposed = true; };
  }, [preview]);

  const logoFor = (shortcut: Shortcut) => apps.find((app) => app.path.toLowerCase() === shortcut.path.toLowerCase())?.icon
    ?? apps.find((app) => app.name.toLowerCase() === shortcut.name.toLowerCase())?.icon;

  const launch = async (shortcut: Shortcut) => {
    if (preview) return;
    try { await commands.launchApp(shortcut.path); }
    catch (error) { toast("Could not launch app", errorMessage(error), "error"); }
  };

  const addApps = async () => {
    if (preview) return;
    try { await commands.openWidgetSettings(instance.id); }
    catch (error) { toast("Could not open app picker", errorMessage(error), "error"); }
  };

  return <div className="flex h-full w-full items-center justify-center px-3 py-2" data-no-drag>
    <div className="flex min-w-0 max-w-full items-end gap-2 overflow-x-auto px-2 py-2 scrollbar-none" onMouseLeave={() => setHovered(null)}>
      {pinned.map((shortcut) => {
        const logo = logoFor(shortcut);
        return <button key={shortcut.id} type="button" onClick={() => void launch(shortcut)} onMouseEnter={() => setHovered(shortcut.id)}
          aria-label={`Launch ${shortcut.name}`} title={shortcut.name}
          className="group relative flex shrink-0 items-center justify-center border border-white/45 bg-white/65 shadow-[0_5px_14px_rgba(0,0,0,.18)] transition-transform duration-150 hover:-translate-y-2 hover:scale-110"
          style={{ width: iconSize, height: iconSize, borderRadius: Math.round(iconSize * 0.26), transform: hovered === shortcut.id ? "translateY(-6px) scale(1.1)" : undefined }}>
          {logo ? <img src={logo} alt="" className="h-[82%] w-[82%] object-contain" />
            : <span className="font-semibold text-slate-700" style={{ fontSize: Math.round(iconSize * 0.38) }}>{shortcut.icon || shortcut.name.slice(0, 1).toUpperCase()}</span>}
          <span className="absolute -bottom-1 h-1 w-1 rounded-full bg-slate-600/45" />
        </button>;
      })}
      {pinned.length > 0 && <span className="mx-1 h-10 w-px shrink-0 self-center bg-slate-600/20" />}
      <button type="button" onClick={() => void addApps()} aria-label="Add apps to Mac Dock" title="Add apps"
        className="flex shrink-0 items-center justify-center self-center border border-white/45 bg-white/45 text-slate-700 transition-colors hover:bg-white/80"
        style={{ width: iconSize - 6, height: iconSize - 6, borderRadius: Math.round(iconSize * 0.24) }}>
        <Plus size={Math.round(iconSize * 0.41)} strokeWidth={1.8} />
      </button>
    </div>
  </div>;
}

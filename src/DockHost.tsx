import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { AppEntry, Shortcut } from "./types";
import { commands, errorMessage, isTauri } from "./lib/tauri";
import { useConfigStore } from "./stores/config";
import { useThemeEffect } from "./hooks/useTheme";
import { motionEnabled } from "./lib/motion";
import { Logo } from "./components/ui/Logo";

export function DockHost() {
  const config = useConfigStore((state) => state.config);
  const loaded = useConfigStore((state) => state.loaded);
  const load = useConfigStore((state) => state.load);
  const configError = useConfigStore((state) => state.error);
  const [hovered, setHovered] = useState<number | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apps, setApps] = useState<AppEntry[]>([]);
  useThemeEffect(config);

  useEffect(() => {
    void load();
  }, [load]);

  const launcher = config.widgets.find((widget) => widget.kind === "launcher");
  const shortcutIds = (launcher?.settings.shortcutIds as string[] | undefined) ?? [];
  const shortcuts = shortcutIds
    .map((id) => config.shortcuts.find((shortcut) => shortcut.id === id))
    .filter((shortcut): shortcut is Shortcut => Boolean(shortcut));
  const animationsEnabled = motionEnabled(config);

  useEffect(() => {
    if (!loaded || shortcuts.length === 0 || !isTauri()) return;
    let disposed = false;
    void commands.listApps(false).then((list) => { if (!disposed) setApps(list); }).catch(() => {});
    return () => { disposed = true; };
  }, [loaded, shortcutIds.join(",")]);

  const appLogo = (shortcut: Shortcut) => apps.find((app) => app.path.toLowerCase() === shortcut.path.toLowerCase())?.icon
    ?? apps.find((app) => app.name.toLowerCase() === shortcut.name.toLowerCase())?.icon;

  const openLauncher = async () => {
    if (!isTauri()) {
      setError("Pin and launch apps from the Lucent desktop app.");
      return;
    }
    try {
      if (launcher) await commands.openWidgetSettings(launcher.id);
      else await commands.openMain();
    } catch (reason) {
      setError(errorMessage(reason));
    }
  };

  const launch = async (shortcut: Shortcut) => {
    if (!isTauri()) {
      setError("App launching is available in the Lucent desktop app.");
      return;
    }
    if (animationsEnabled) setLaunchingId(shortcut.id);
    try {
      await commands.launchApp(shortcut.path);
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      if (animationsEnabled) {
        window.setTimeout(() => {
          setLaunchingId((current) => current === shortcut.id ? null : current);
        }, 520);
      }
    }
  };

  return (
    <div className={`dock-host ${isTauri() ? "dock-native" : "dock-preview"}`}>
      {!loaded ? (
        <div className="dock-loading" role="status" aria-label="Loading dock">
          <Logo size={20} className="text-accent" />
          <span className="loading-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
      ) : (
        <div className="dock-content">
          <div
            className="dock-panel"
            onMouseLeave={() => setHovered(null)}
          >
            <div className="dock-items">
              {shortcuts.map((shortcut, index) => {
                const distance = !animationsEnabled || hovered === null ? 3 : Math.abs(index - hovered);
                const scale = distance === 0 ? 1.34 : distance === 1 ? 1.12 : 1;
                const lift = distance === 0 ? -9 : distance === 1 ? -3 : 0;
                return (
                  <button
                    key={shortcut.id}
                    type="button"
                    className={`dock-icon${launchingId === shortcut.id ? " dock-icon-launching" : ""}`}
                    title={shortcut.name}
                    aria-label={`Launch ${shortcut.name}`}
                    onMouseEnter={() => setHovered(index)}
                    onClick={() => void launch(shortcut)}
                    style={{ transform: `translateY(${lift}px) scale(${scale})` }}
                  >
                    <span className="dock-icon-art">
                      {appLogo(shortcut) ? <img src={appLogo(shortcut) ?? ""} alt="" className="dock-app-logo" /> : shortcut.icon || shortcut.name.slice(0, 1).toUpperCase()}
                    </span>
                  </button>
                );
              })}
            </div>
            <span className="dock-separator" aria-hidden="true" />
            <button
              type="button"
              className="dock-home"
              title="Open Lucent"
              aria-label="Open Lucent"
              onClick={() => {
                if (!isTauri()) {
                  setError("Open the desktop app to manage your dock.");
                  return;
                }
                void commands.openMain().catch((reason) => setError(errorMessage(reason)));
              }}
            >
              <Logo size={25} className="text-accent" />
            </button>
            {shortcuts.length === 0 && (
              <button type="button" className="dock-add" onClick={() => void openLauncher()}>
                <Plus size={14} /> Pin apps
              </button>
            )}
          </div>
          {(error || configError) && (
            <p className="dock-error" role="status">
              {error ?? configError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

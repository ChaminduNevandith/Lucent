import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { WidgetSurface, WidgetRenderer } from "./widgets/WidgetHost";
import { useConfigStore } from "./stores/config";
import { useThemeEffect } from "./hooks/useTheme";
import { isTauri, on } from "./lib/tauri";
import { Logo } from "./components/ui/Logo";

export function WidgetHost({ instanceId }: { instanceId: string }) {
  const config = useConfigStore((s) => s.config);
  const loaded = useConfigStore((s) => s.loaded);
  const load = useConfigStore((s) => s.load);
  useThemeEffect(config);
  const instance = config.widgets.find((w) => w.id === instanceId);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    document.documentElement.classList.add("widget-mode");
    document.body.classList.add("widget-mode");
    const unlisten = on<{ page: string }>("navigate", () => {});
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (!loaded || !instance || !isTauri()) return;
    void getCurrentWindow()
      .show()
      .catch((error) => console.error("Could not show widget window", error));
  }, [loaded, instance?.id]);

  useEffect(() => {
    document.documentElement.style.setProperty("--font-scale", String(config.theme.fontScale));
  }, [config.theme.fontScale]);

  if (!loaded) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Logo size={20} className="text-white/30" />
      </div>
    );
  }

  if (!instance) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-[var(--radius)] border border-white/10 bg-black/30 p-4 text-center text-[11px] text-white/40">
        Widget not found
      </div>
    );
  }

  return (
    <WidgetSurface instance={instance}>
      <WidgetRenderer instance={instance} />
    </WidgetSurface>
  );
}

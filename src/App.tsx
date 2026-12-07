import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ComponentType } from "react";
import type { PageId } from "./types";
import { useConfigStore } from "./stores/config";
import { useUiStore } from "./stores/ui";
import { isTauri, on } from "./lib/tauri";
import { motionEnabled, motionSeconds } from "./lib/motion";
import { useThemeEffect } from "./hooks/useTheme";
import { Sidebar } from "./components/layout/Sidebar";
import { TopBar } from "./components/layout/TopBar";
import { Toasts } from "./components/ui/Toasts";
import { Logo } from "./components/ui/Logo";
import { WidgetConfigurator } from "./components/widgets/WidgetConfigurator";
import { DashboardPage } from "./pages/Dashboard";
import { WidgetsPage } from "./pages/Widgets";
import { MarketplacePage } from "./pages/Marketplace";
import { AppearancePage } from "./pages/Appearance";
import { WindowsPage } from "./pages/Windows";
import { WallpaperPage } from "./pages/Wallpaper";
import { LayoutsPage } from "./pages/Layouts";
import { SettingsPage } from "./pages/Settings";

const pages: Record<PageId, ComponentType> = {
  dashboard: DashboardPage,
  widgets: WidgetsPage,
  marketplace: MarketplacePage,
  appearance: AppearancePage,
  windows: WindowsPage,
  wallpaper: WallpaperPage,
  layouts: LayoutsPage,
  settings: SettingsPage,
};

const validPages: PageId[] = [
  "dashboard",
  "widgets",
  "marketplace",
  "appearance",
  "windows",
  "wallpaper",
  "layouts",
  "settings",
];

export default function App() {
  const config = useConfigStore((s) => s.config);
  const loaded = useConfigStore((s) => s.loaded);
  const load = useConfigStore((s) => s.load);
  const page = useUiStore((s) => s.page);
  const setPage = useUiStore((s) => s.setPage);
  const openDrawer = useUiStore((s) => s.openWidgetDrawer);
  const toast = useUiStore((s) => s.toast);
  const animationsEnabled = motionEnabled(config);
  useThemeEffect(config);
  const Page = pages[page];

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void on<string>("wallpaper-error", (message) => {
      toast("Wallpaper playback issue", message, "error");
    }).then((stop) => {
      unlisten = stop;
    });
    return () => unlisten?.();
  }, [toast]);

  useEffect(() => {
    document.body.classList.remove("widget-mode");
    document.documentElement.classList.remove("widget-mode");
    document.title = "Lucent — Control Center";
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    void on<{ page?: string; widgetId?: string }>("navigate", (payload) => {
      if (payload.page && validPages.includes(payload.page as PageId)) {
        setPage(payload.page as PageId);
      }
      if (payload.widgetId) {
        openDrawer(payload.widgetId);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [setPage, openDrawer]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!event.ctrlKey) return;
      const index = Number(event.key);
      if (index >= 1 && index <= 8) {
        event.preventDefault();
        setPage(validPages[index - 1]);
      }
      if (event.key === ",") {
        event.preventDefault();
        setPage("settings");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setPage]);

  useEffect(() => {
    if (isTauri()) {
      void getCurrentWindow().show();
    }
  }, [loaded]);

  if (!loaded) {
    return (
      <div className="main-canvas flex h-full w-full flex-col items-center justify-center gap-4">
        <motion.div
          initial={animationsEnabled ? { opacity: 0, scale: 0.94 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: motionSeconds(0.5, config) }}
          className="flex flex-col items-center"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.03]">
            <Logo size={32} className="text-[var(--text-primary)]" />
          </div>
          <p className="mt-5 font-display text-[15px] tracking-[0.14em] text-[var(--text-primary)]/80">
            LUCENT
          </p>
          <div className="mt-3 flex h-4 items-center gap-1.5" role="status" aria-label="Loading Lucent">
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className="loading-dot"
                style={{ animationDelay: `${dot * 140}ms` }}
              />
            ))}
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="main-canvas flex h-full w-full overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="relative min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1360px] px-7 py-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={page}
                initial={animationsEnabled ? { opacity: 0, y: 7 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={animationsEnabled ? { opacity: 0, y: -4 } : undefined}
                transition={
                  animationsEnabled
                    ? { duration: motionSeconds(0.18, config), ease: [0.22, 1, 0.36, 1] }
                    : { duration: 0 }
                }
              >
                <Page />
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>
      <Toasts />
      <WidgetConfigurator />
    </div>
  );
}

import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";

const App = lazy(() => import("./App"));
const WidgetHost = lazy(() => import("./WidgetHost").then((module) => ({ default: module.WidgetHost })));
const WallpaperHost = lazy(() => import("./WallpaperHost").then((module) => ({ default: module.WallpaperHost })));
const DockHost = lazy(() => import("./DockHost").then((module) => ({ default: module.DockHost })));

const params = new URLSearchParams(window.location.search);
const isWidget = params.get("window") === "widget";
const isWallpaper = params.get("window") === "wallpaper";
const isDock = params.get("window") === "dock";
const widgetId = params.get("id");

if (isWidget) {
  document.documentElement.classList.add("widget-mode");
  document.body.classList.add("widget-mode");
}
if (isWallpaper) {
  document.documentElement.classList.add("wallpaper-mode");
  document.body.classList.add("wallpaper-mode");
}
if (isDock) {
  document.documentElement.classList.add("dock-mode");
  document.body.classList.add("dock-mode");
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Suspense fallback={null}>
    {isWallpaper ? (
      <WallpaperHost />
    ) : isDock ? (
      <DockHost />
    ) : isWidget && widgetId ? (
      <WidgetHost instanceId={widgetId} />
    ) : isWidget ? (
      <div className="flex h-full items-center justify-center text-[12px] text-white/40">
        Widget identifier missing
      </div>
    ) : (
      <App />
    )}
    </Suspense>
  </React.StrictMode>,
);

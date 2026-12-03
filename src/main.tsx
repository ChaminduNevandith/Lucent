import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { WidgetHost } from "./WidgetHost";
import { WallpaperHost } from "./WallpaperHost";
import { DockHost } from "./DockHost";
import "./styles.css";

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
  </React.StrictMode>,
);

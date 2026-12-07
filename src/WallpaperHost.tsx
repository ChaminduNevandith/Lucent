import { useCallback, useEffect, useRef } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useConfigStore } from "./stores/config";
import { isTauri } from "./lib/tauri";

export function WallpaperHost() {
  const config = useConfigStore((state) => state.config);
  const loaded = useConfigStore((state) => state.loaded);
  const load = useConfigStore((state) => state.load);
  const videoRef = useRef<HTMLVideoElement>(null);
  const wallpaper = config.wallpaper;
  const source = wallpaper.videoPath ? convertFileSrc(wallpaper.videoPath) : undefined;
  const monitor = new URLSearchParams(window.location.search).get("monitor") ?? "0";

  const playVideo = useCallback(
    (video: HTMLVideoElement) => {
      if (!loaded || !wallpaper.enabled || wallpaper.paused) return;
      void video.play().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "The video could not be played.";
        void emit("wallpaper-error", `Display ${Number(monitor) + 1}: ${message}`);
      });
    },
    [loaded, monitor, wallpaper.enabled, wallpaper.paused],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const video = videoRef.current;
    if (!loaded || !video || !wallpaper.enabled || wallpaper.paused) {
      video?.pause();
      return;
    }
    playVideo(video);
  }, [loaded, monitor, playVideo, wallpaper.enabled, wallpaper.paused, wallpaper.videoPath]);

  const reveal = (video: HTMLVideoElement) => {
    if (!wallpaper.enabled || !isTauri()) return;
    void getCurrentWindow()
      .show()
      .then(() => playVideo(video))
      .catch((error) => {
        console.error("Could not show wallpaper window", error);
        void emit("wallpaper-error", "Could not show the live wallpaper window.");
      });
  };

  return (
    <video
      ref={videoRef}
      className="wallpaper-video"
      src={source}
      autoPlay={wallpaper.enabled && !wallpaper.paused}
      muted
      loop
      playsInline
      preload="auto"
      onPause={(event) => playVideo(event.currentTarget)}
      onEnded={(event) => {
        const video = event.currentTarget;
        if (!wallpaper.enabled || wallpaper.paused) return;
        video.currentTime = 0;
        playVideo(video);
      }}
      onCanPlay={(event) => reveal(event.currentTarget)}
      onError={() => {
        void emit("wallpaper-error", `Display ${Number(monitor) + 1}: the video format or file is unavailable.`);
      }}
      aria-hidden="true"
    />
  );
}

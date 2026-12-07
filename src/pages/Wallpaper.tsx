import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Monitor, Pause, Play, Square, Trash2, Video } from "lucide-react";
import { useConfig, useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { useMonitors } from "../hooks/useSystem";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import type { AppConfig } from "../types";
import { Button } from "../components/ui/Button";
import { Panel, SectionHeader } from "../components/ui/Panel";
import { Toggle } from "../components/ui/Toggle";
import { cn } from "../lib/utils";

export function WallpaperPage() {
  const config = useConfig();
  const replace = useConfigStore((state) => state.replace);
  const toast = useUiStore((state) => state.toast);
  const monitors = useMonitors();
  const [busy, setBusy] = useState(false);
  const wallpaper = config.wallpaper;
  const fileName = wallpaper.videoPath?.split(/[\\/]/).pop() ?? null;

  const applyVideo = async () => {
    if (!isTauri()) {
      toast("Choose a video in Lucent", "The native file picker is available in the desktop app.", "error");
      return;
    }
    setBusy(true);
    try {
      const selected = await open({
        title: "Add a live wallpaper video",
        multiple: false,
        directory: false,
        filters: [{ name: "Video files", extensions: ["mp4", "webm"] }],
      });
      if (typeof selected !== "string") return;
      const next = await commands.setWallpaper(selected);
      replace(next);
      toast("Wallpaper saved and applied", "It’s now saved in your wallpaper library.", "success");
    } catch (error) {
      toast("Could not apply wallpaper", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const applySavedVideo = async (path: string) => {
    setBusy(true);
    try {
      const next = await commands.setWallpaper(path);
      replace(next);
      toast("Live wallpaper changed", "The selected saved video is now applied to your desktop.", "success");
    } catch (error) {
      toast("Could not apply wallpaper", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const removeSavedVideo = async (path: string) => {
    const wasActive = wallpaper.videoPath?.toLowerCase() === path.toLowerCase();
    setBusy(true);
    try {
      const next = await commands.removeSavedWallpaper(path);
      replace(next);
      toast(
        wasActive ? "Wallpaper removed" : "Saved wallpaper removed",
        wasActive
          ? "Playback stopped and the current wallpaper was cleared. The video file was kept."
          : "Removed from Lucent’s library. The video file was kept.",
        "success",
      );
    } catch (error) {
      toast("Could not remove saved wallpaper", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const control = async (action: "play" | "pause" | "stop") => {
    setBusy(true);
    try {
      const next: AppConfig = await commands.setWallpaperPlayback(action);
      replace(next);
      if (action === "stop") {
        toast("Wallpaper stopped", "Your selected video is kept for later.", "success");
      }
    } catch (error) {
      toast("Could not control wallpaper", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const setRestoreOnStartup = async (restoreOnStartup: boolean) => {
    try {
      const next = await commands.setWallpaperRestoreOnStartup(restoreOnStartup);
      replace(next);
    } catch (error) {
      toast("Could not update startup setting", errorMessage(error), "error");
    }
  };

  const status = !wallpaper.enabled
    ? "Stopped"
    : wallpaper.paused
      ? "Paused"
      : "Playing";

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        eyebrow="Desktop"
        title="Live Wallpaper Engine"
        description="Play a local video behind your desktop icons across all connected displays."
      />

      <div className="grid grid-cols-12 gap-4">
        <Panel className="col-span-12 p-5 lg:col-span-7">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/[0.05] text-accent">
              <Video size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[13px] font-medium">
                  {fileName ?? "No wallpaper selected"}
                </h2>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-[0.12em]",
                    wallpaper.enabled && !wallpaper.paused
                      ? "border-accent/25 bg-accent/[0.06] text-accent"
                      : "border-[var(--line)] text-faint",
                  )}
                >
                  {status}
                </span>
              </div>
              <p className="mt-1 break-all text-[10px] leading-relaxed text-faint">
                {wallpaper.videoPath ?? "Choose a local MP4 or WebM video to get started."}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" size="md" disabled={busy} onClick={() => void applyVideo()}>
              <FolderOpen size={13} /> Add wallpaper
            </Button>
            {wallpaper.videoPath && (
              <>
                {!wallpaper.enabled ? (
                  <Button variant="secondary" size="md" disabled={busy} onClick={() => void control("play")}>
                    <Play size={13} /> Start
                  </Button>
                ) : wallpaper.paused ? (
                  <Button variant="secondary" size="md" disabled={busy} onClick={() => void control("play")}>
                    <Play size={13} /> Resume
                  </Button>
                ) : (
                  <Button variant="secondary" size="md" disabled={busy} onClick={() => void control("pause")}>
                    <Pause size={13} /> Pause
                  </Button>
                )}
                {wallpaper.enabled && (
                  <Button variant="ghost" size="md" disabled={busy} onClick={() => void control("stop")}>
                    <Square size={12} /> Stop
                  </Button>
                )}
              </>
            )}
          </div>

          <p className="mt-4 text-[9.5px] leading-relaxed text-faint">
            MP4 (H.264) and WebM files are supported when their codecs are available in WebView2.
            Playback is muted and loops continuously.
          </p>
        </Panel>

        <Panel className="col-span-12 p-5 lg:col-span-5">
          <SectionHeader eyebrow="Displays" title="Wallpaper coverage" />
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-[var(--line)] bg-white/[0.02] p-3.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-white/[0.03]">
              <Monitor size={15} className="text-accent/80" />
            </div>
            <div>
              <p className="text-[11px] font-medium">All connected displays</p>
              <p className="mt-0.5 text-[9.5px] text-faint">
                {monitors.length || 1} {monitors.length === 1 ? "display" : "displays"} detected
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-4 border-t border-[var(--line)] pt-4">
            <div>
              <p className="text-[10.5px] font-medium">Restore on startup</p>
              <p className="mt-1 text-[9px] leading-relaxed text-faint">
                Resume this wallpaper when Lucent starts.
              </p>
            </div>
            <Toggle
              label="Restore live wallpaper on startup"
              checked={wallpaper.restoreOnStartup}
              onChange={(value) => void setRestoreOnStartup(value)}
            />
          </div>
        </Panel>
      </div>

      <Panel className="p-5">
        <SectionHeader
          eyebrow="Library"
          title="Saved wallpapers"
          description="Choose a saved video to apply it to your Windows desktop."
        />
        {wallpaper.savedVideos.length === 0 ? (
          <p className="mt-4 text-[10px] text-faint">
            No saved wallpapers yet. Add a video above to save it here.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {wallpaper.savedVideos.map((path) => {
              const isCurrent = wallpaper.videoPath?.toLowerCase() === path.toLowerCase();
              const savedFileName = path.split(/[\\/]/).pop() || path;
              return (
                <div
                  key={path}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] bg-white/[0.02] p-3"
                >
                  <Video size={15} className="shrink-0 text-accent/80" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium">{savedFileName}</p>
                    <p className="truncate text-[9px] text-faint">{path}</p>
                  </div>
                  <Button
                    variant={isCurrent ? "primary" : "secondary"}
                    size="sm"
                    disabled={busy || isCurrent}
                    onClick={() => void applySavedVideo(path)}
                  >
                    {isCurrent ? "Current" : "Apply"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    aria-label={`Remove ${savedFileName} from saved wallpapers`}
                    onClick={() => void removeSavedVideo(path)}
                  >
                    <Trash2 size={13} /> Remove
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-[9px] text-faint">
          Removing a wallpaper only removes it from Lucent’s library; the original video file stays on your computer.
        </p>
      </Panel>

      <Panel className="p-4">
        <p className="text-[10px] leading-relaxed text-muted">
          Lucent attaches wallpaper surfaces to the Windows desktop layer and checks for Explorer
          restarts, reattaching when the desktop host is recreated. Large or high-frame-rate videos
          can increase GPU and battery use.
        </p>
      </Panel>
    </div>
  );
}

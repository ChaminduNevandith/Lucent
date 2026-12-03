import { useEffect, useRef, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, Music2, Disc3 } from "lucide-react";
import type { WidgetInstance } from "../types";
import { commands, errorMessage } from "../lib/tauri";
import { useMedia, useVisible } from "../hooks/useSystem";
import { cn } from "../lib/utils";
import { useUiStore } from "../stores/ui";

const fmt = (ms: number | null | undefined) => {
  if (ms == null || !Number.isFinite(ms)) return "0:00";
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function MediaWidget({ instance, compact }: { instance: WidgetInstance; compact?: boolean }) {
  const s = instance.settings;
  const media = useMedia(true);
  const visible = useVisible();
  const toast = useUiStore((st) => st.toast);
  const [position, setPosition] = useState(media.positionMs ?? 0);
  const base = useRef({ position: media.positionMs ?? 0, at: Date.now() });

  useEffect(() => {
    base.current = { position: media.positionMs ?? 0, at: Date.now() };
    setPosition(media.positionMs ?? 0);
  }, [media.positionMs, media.title]);

  useEffect(() => {
    if (!visible || media.status !== "playing") return;
    const timer = window.setInterval(() => {
      const next = base.current.position + (Date.now() - base.current.at);
      setPosition(media.durationMs ? Math.min(media.durationMs, next) : next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [visible, media.status, media.durationMs]);

  const act = async (action: "play_pause" | "next" | "previous") => {
    try {
      await commands.mediaAction(action);
    } catch (error) {
      toast("Media control failed", errorMessage(error), "error");
    }
  };

  const progress =
    media.durationMs && media.durationMs > 0
      ? Math.min(100, (position / media.durationMs) * 100)
      : 0;
  const showArtwork = s.showArtwork !== false && Boolean(media.artwork);
  const showProgress = s.showProgress !== false;

  if (!media.available) {
    return (
      <div className={cn("flex h-full w-full flex-col items-center justify-center gap-2", compact ? "p-4" : "p-[6cqw]")}>
        <div className="flex h-[14cqw] w-[14cqw] min-h-9 min-w-9 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.035] text-white/25">
          <Music2 size="42%" strokeWidth={1.5} />
        </div>
        <p className="text-white/55" style={{ fontSize: "4.2cqw" }}>
          Nothing playing
        </p>
        <p className="text-center text-white/25" style={{ fontSize: "3cqw" }}>
          Windows media sessions appear here
        </p>
      </div>
    );
  }

  return (
    <div className={cn("flex h-full w-full flex-col", compact ? "p-4" : "p-[4.4cqw]")}>
      <div className="flex min-h-0 flex-1 items-center gap-[4cqw]">
        {showArtwork ? (
          <img
            src={media.artwork ?? ""}
            alt=""
            draggable={false}
            className="aspect-square h-[20cqw] max-h-[88%] min-h-[34px] w-auto shrink-0 rounded-[1.6cqw] object-cover shadow-[0_8px_24px_-10px_rgba(0,0,0,0.7)]"
          />
        ) : (
          <div className="flex aspect-square h-[20cqw] max-h-[88%] min-h-[34px] w-auto shrink-0 items-center justify-center rounded-[1.6cqw] border border-white/10 bg-gradient-to-br from-white/[0.07] to-transparent text-white/30">
            {media.status === "playing" ? (
              <Disc3 size="38%" className="animate-[spin_8s_linear_infinite]" strokeWidth={1.3} />
            ) : (
              <Music2 size="38%" strokeWidth={1.4} />
            )}
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="mb-[1.6cqw] flex items-center gap-1.5 text-white/35" style={{ fontSize: "2.8cqw" }}>
            <span className="flex h-3 items-end gap-[1px]">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn("w-[2px] rounded-full bg-accent/80", media.status === "playing" ? "animate-pulse-soft" : "opacity-30")}
                  style={{ height: `${[50, 100, 65][i]}%`, animationDelay: `${i * 180}ms` }}
                />
              ))}
            </span>
            <span className="uppercase tracking-[0.16em]">{media.status === "playing" ? "Now playing" : "Paused"}</span>
          </div>
          <p className="truncate font-medium leading-tight text-white/90" style={{ fontSize: "4.6cqw", letterSpacing: "-0.02em" }} title={media.title ?? ""}>
            {media.title || "Unknown track"}
          </p>
          <p className="mt-[0.8cqw] truncate text-white/45" style={{ fontSize: "3.4cqw" }}>
            {media.artist || "Unknown artist"}
          </p>

          <div className="mt-[2.4cqw] flex items-center gap-2">
            <ControlButton label="Previous" onClick={() => void act("previous")}>
              <SkipBack size={13} fill="currentColor" />
            </ControlButton>
            <ControlButton
              label={media.status === "playing" ? "Pause" : "Play"}
              primary
              onClick={() => void act("play_pause")}
            >
              {media.status === "playing" ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-[1px]" />}
            </ControlButton>
            <ControlButton label="Next" onClick={() => void act("next")}>
              <SkipForward size={13} fill="currentColor" />
            </ControlButton>
          </div>
        </div>
      </div>

      {showProgress && (
        <div className="mt-[2.4cqw]" data-no-drag>
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between tabular text-white/30" style={{ fontSize: "2.7cqw" }}>
            <span>{fmt(position)}</span>
            <span>{fmt(media.durationMs)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function ControlButton({
  children,
  label,
  onClick,
  primary,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      data-no-drag
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex items-center justify-center rounded-full transition-all duration-150 active:scale-95",
        primary
          ? "h-[8.4cqw] w-[8.4cqw] min-h-7 min-w-7 bg-accent text-[#0b0e08] hover:brightness-110"
          : "h-[7.2cqw] w-[7.2cqw] min-h-6 min-w-6 border border-white/10 bg-white/[0.045] text-white/60 hover:bg-white/10 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

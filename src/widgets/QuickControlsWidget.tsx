import { useEffect, useRef, useState } from "react";
import {
  Bluetooth,
  Monitor,
  Moon,
  Network,
  Power,
  SlidersHorizontal,
  Sun,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { BrightnessInfo, WidgetInstance } from "../types";
import { commands, errorMessage } from "../lib/tauri";
import { useVolume } from "../hooks/useSystem";
import { useUiStore } from "../stores/ui";
import { cn } from "../lib/utils";

const linkMeta = {
  network: { label: "Network", icon: Network, page: "network" },
  bluetooth: { label: "Bluetooth", icon: Bluetooth, page: "bluetooth" },
  power: { label: "Power", icon: Power, page: "power" },
  display: { label: "Display", icon: Monitor, page: "display" },
  sound: { label: "Sound", icon: Volume2, page: "sound" },
} as const;

export function QuickControlsWidget({ instance, compact }: { instance: WidgetInstance; compact?: boolean }) {
  const s = instance.settings;
  const { volume, setVolume, toggleMute } = useVolume(true);
  const [brightness, setBrightness] = useState<BrightnessInfo>({ brightness: 0, available: false });
  const [localVolume, setLocalVolume] = useState(0);
  const [localBrightness, setLocalBrightness] = useState(0);
  const volumeTimer = useRef<number | null>(null);
  const brightnessTimer = useRef<number | null>(null);
  const toast = useUiStore((st) => st.toast);

  useEffect(() => {
    setLocalVolume(Math.round(volume.volume * 100));
  }, [volume.volume]);

  useEffect(() => {
    let disposed = false;
    void commands
      .getBrightness()
      .then((info) => {
        if (!disposed) {
          setBrightness(info);
          setLocalBrightness(Math.round(info.brightness));
        }
      })
      .catch(() => {
        if (!disposed) setBrightness({ brightness: 0, available: false });
      });
    return () => {
      disposed = true;
    };
  }, []);

  const commitVolume = (value: number) => {
    setLocalVolume(value);
    if (volumeTimer.current) window.clearTimeout(volumeTimer.current);
    volumeTimer.current = window.setTimeout(() => {
      void setVolume(value / 100).catch((error) =>
        toast("Volume unavailable", errorMessage(error), "error"),
      );
    }, 90);
  };

  const commitBrightness = (value: number) => {
    setLocalBrightness(value);
    if (brightnessTimer.current) window.clearTimeout(brightnessTimer.current);
    brightnessTimer.current = window.setTimeout(() => {
      void commands
        .setBrightness(value)
        .then(setBrightness)
        .catch((error) => toast("Brightness unavailable", errorMessage(error), "error"));
    }, 120);
  };

  const open = async (page: string) => {
    try {
      await commands.openWindowsSettings(page);
    } catch (error) {
      toast("Could not open Windows settings", errorMessage(error), "error");
    }
  };

  const links = ((s.links as string[]) ?? ["network", "bluetooth", "power", "display"]).filter(
    (key) => key in linkMeta,
  ) as (keyof typeof linkMeta)[];

  const VolIcon = volume.muted ? VolumeX : localVolume > 50 ? Volume2 : Volume1;

  return (
    <div className={cn("flex h-full w-full flex-col", compact ? "p-4" : "p-[4.8cqw]")}>
      <div className="mb-[2.4cqw] flex items-center justify-between">
        <span className="flex items-center gap-1.5 uppercase tracking-[0.16em] text-white/35" style={{ fontSize: "2.9cqw" }}>
          <SlidersHorizontal size={11} /> Switches
        </span>
        <span className="h-1.5 w-1.5 rounded-full bg-accent/70" />
      </div>

      <div className="space-y-[2.6cqw]">
        {s.showVolume !== false && (
          <div>
            <div className="mb-[1cqw] flex items-center justify-between">
              <button
                data-no-drag
                onClick={() =>
                  void toggleMute().catch((error) =>
                    toast("Mute unavailable", errorMessage(error), "error"),
                  )
                }
                className="flex items-center gap-1.5 text-white/55 transition-colors hover:text-white/90"
                style={{ fontSize: "3cqw" }}
                aria-label="Toggle mute"
              >
                <VolIcon size="1.2em" />
                <span>Volume</span>
              </button>
              <span className="tabular text-white/35" style={{ fontSize: "2.8cqw" }}>
                {volume.available ? `${localVolume}%` : "Unavailable"}
              </span>
            </div>
            <input
              data-no-drag
              aria-label="System volume"
              type="range"
              min={0}
              max={100}
              value={localVolume}
              disabled={!volume.available}
              onChange={(e) => commitVolume(Number(e.target.value))}
              className="w-full disabled:opacity-30"
              style={{ ["--range-progress" as string]: `${localVolume}%`, height: 3 }}
            />
          </div>
        )}

        {s.showBrightness !== false && (
          <div>
            <div className="mb-[1cqw] flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-white/55" style={{ fontSize: "3cqw" }}>
                {localBrightness > 55 ? <Sun size="1.2em" /> : <Moon size="1.2em" />}
                Brightness
              </span>
              <span className="tabular text-white/35" style={{ fontSize: "2.8cqw" }}>
                {brightness.available ? `${localBrightness}%` : "Not exposed"}
              </span>
            </div>
            <input
              data-no-drag
              aria-label="Display brightness"
              type="range"
              min={0}
              max={100}
              value={localBrightness}
              disabled={!brightness.available}
              onChange={(e) => commitBrightness(Number(e.target.value))}
              className="w-full disabled:opacity-30"
              style={{ ["--range-progress" as string]: `${localBrightness}%`, height: 3 }}
            />
          </div>
        )}
      </div>

      {s.showLinks !== false && links.length > 0 && (
        <div className="mt-auto grid gap-[1.4cqw] border-t border-white/[0.07] pt-[2.4cqw]" style={{ gridTemplateColumns: `repeat(${Math.min(4, links.length)}, minmax(0,1fr))` }}>
          {links.slice(0, 4).map((key) => {
            const meta = linkMeta[key];
            const Icon = meta.icon;
            return (
              <button
                key={key}
                data-no-drag
                onClick={() => void open(meta.page)}
                className="group flex flex-col items-center gap-[0.8cqw] rounded-lg py-[1.2cqw] text-white/40 transition-colors hover:bg-white/[0.055] hover:text-white/75"
                title={`Open Windows ${meta.label} settings`}
              >
                <Icon size="4cqw" style={{ width: "4cqw", height: "4cqw", minWidth: 13, minHeight: 13 }} strokeWidth={1.6} />
                <span style={{ fontSize: "2.4cqw" }}>{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import type { AppInfo, MediaInfo, Metrics, MonitorInfo, VolumeInfo } from "../types";
import { commands, errorMessage, isTauri, on } from "../lib/tauri";
import { getCurrentWindow } from "@tauri-apps/api/window";

const emptyMetrics: Metrics = {
  timestamp: 0,
  cpu: 0,
  ramUsed: 0,
  ramTotal: 0,
  ramPercent: 0,
  gpu: null,
  cpuTemp: null,
  gpuTemp: null,
  downloadBps: 0,
  uploadBps: 0,
  diskUsed: 0,
  diskTotal: 0,
  uptimeSecs: 0,
  intervalMs: 1000,
};

/**
 * One shared system-metrics subscription per window. The Rust service owns
 * sampling; widgets only render the event payload. Pausing when the document
 * is hidden keeps idle CPU near zero.
 */
export function useMetrics(enabled = true): { metrics: Metrics; live: boolean } {
  const [metrics, setMetrics] = useState<Metrics>(emptyMetrics);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let subscribed = false;
    const label = isTauri() ? getCurrentWindow().label : "main";

    const setSubscription = async (on: boolean) => {
      if (subscribed === on) return;
      subscribed = on;
      try {
        await commands.subscribeMetrics(on, label);
      } catch {
        /* backend gone */
      }
    };

    const bind = async () => {
      unlisten = await on<Metrics>("system-metrics", (payload) => {
        if (!disposed) {
          setMetrics(payload);
          setLive(true);
        }
      });
      if (document.visibilityState === "visible") {
        await setSubscription(true);
        try {
          const initial = await commands.getMetrics();
          if (!disposed && initial && initial.timestamp > 0) {
            setMetrics(initial);
            setLive(true);
          }
        } catch {
          /* no data yet */
        }
      }
    };

    void bind();
    const onVisibility = () => {
      void setSubscription(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void setSubscription(false);
      unlisten?.();
    };
  }, [enabled]);

  return { metrics, live };
}

export function useMedia(enabled = true): MediaInfo {
  const [media, setMedia] = useState<MediaInfo>({
    available: false,
    title: null,
    artist: null,
    album: null,
    status: "none",
    artwork: null,
    appId: null,
    positionMs: null,
    durationMs: null,
  });

  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const refresh = async () => {
      try {
        const info = await commands.getMedia();
        if (!disposed) setMedia(info);
      } catch {
        /* ignore */
      }
    };
    void on<MediaInfo>("media-changed", (payload) => {
      if (!disposed) setMedia(payload);
    }).then((fn) => {
      unlisten = fn;
    });
    if (document.visibilityState === "visible") void refresh();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      unlisten?.();
    };
  }, [enabled]);

  return media;
}

export function useMonitors(): MonitorInfo[] {
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    void commands.getMonitors().then((list) => {
      if (!disposed) setMonitors(list);
    });
    return () => {
      disposed = true;
    };
  }, []);
  return monitors;
}

export function useVolume(active = true): {
  volume: VolumeInfo;
  setVolume: (value: number) => Promise<void>;
  toggleMute: () => Promise<void>;
} {
  const [volume, setVolume] = useState<VolumeInfo>({ volume: 0, muted: false, available: false });
  useEffect(() => {
    if (!active || !isTauri()) return;
    let disposed = false;
    void commands.getVolume().then((v) => {
      if (!disposed) setVolume(v);
    });
    return () => {
      disposed = true;
    };
  }, [active]);
  return {
    volume,
    setVolume: async (value: number) => {
      const next = await commands.setVolume(value);
      setVolume(next);
    },
    toggleMute: async () => {
      const next = await commands.setMuted(!volume.muted);
      setVolume(next);
    },
  };
}

export function useAppInfo(): { info: AppInfo | null; error: string | null } {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    void commands.getAppInfo().then(setInfo).catch((reason) => setError(errorMessage(reason)));
  }, []);
  return { info, error };
}

/** Aligned clock tick that only re-renders when the displayed unit changes. */
export function useClock(showSeconds: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const tick = () => {
      setNow(new Date());
      const delay = showSeconds ? 1000 - (Date.now() % 1000) : 60_000 - (Date.now() % 60_000);
      timer = window.setTimeout(tick, Math.max(200, delay + 15));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [showSeconds]);
  return now;
}

export function useVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

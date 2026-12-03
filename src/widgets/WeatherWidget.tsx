import { useEffect, useState } from "react";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  Settings2,
  Sun,
  Wind,
  RefreshCw,
} from "lucide-react";
import type { WeatherReport, WidgetInstance } from "../types";
import { commands, errorMessage } from "../lib/tauri";
import { useVisible } from "../hooks/useSystem";
import { useUiStore } from "../stores/ui";
import { cn } from "../lib/utils";

export function weatherIcon(code: number, isDay = true) {
  if (code === 0) return isDay ? Sun : Moon;
  if (code <= 2) return isDay ? CloudSun : CloudMoon;
  if (code === 3) return Cloud;
  if (code <= 48) return CloudFog;
  if (code <= 57) return CloudDrizzle;
  if (code <= 67) return CloudRain;
  if (code <= 77) return CloudSnow;
  if (code <= 82) return CloudRain;
  if (code <= 86) return CloudSnow;
  return CloudLightning;
}

const weatherLabel = (code: number): string => {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Showers";
  if (code <= 86) return "Snow showers";
  return "Thunderstorm";
};

function useWeather(instance: WidgetInstance) {
  const s = instance.settings;
  const location = s.location as { latitude?: number; longitude?: number; name?: string } | null;
  const units = (s.units as string) || "metric";
  const visible = useVisible();
  const [report, setReport] = useState<WeatherReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!location?.latitude || !location?.longitude) {
      setReport(null);
      setError(null);
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    const load = async (force = false) => {
      setLoading(true);
      try {
        const data = await commands.getWeather(instance.id, force);
        if (!disposed) {
          setReport(data);
          setError(null);
        }
      } catch (err) {
        if (!disposed) setError(errorMessage(err));
      } finally {
        if (!disposed) setLoading(false);
      }
    };
    void load();
    // Backend cache guarantees at most one upstream request per 15 min.
    if (visible) timer = window.setInterval(() => void load(false), 15 * 60_000);
    return () => {
      disposed = true;
      if (timer) window.clearInterval(timer);
    };
  }, [instance.id, location?.latitude, location?.longitude, units, visible]);

  return { report, error, loading, configured: Boolean(location?.latitude && location?.longitude) };
}

export function WeatherWidget({
  instance,
  preview,
  compact,
}: {
  instance: WidgetInstance;
  preview?: boolean;
  compact?: boolean;
}) {
  const s = instance.settings;
  const { report, error, loading, configured } = useWeather(instance);
  const toast = useUiStore((st) => st.toast);
  const showForecast = s.forecast !== false;
  const units = (s.units as string) || "metric";
  const deg = units === "imperial" ? "°F" : "°C";

  const configure = () => {
    if (preview) {
      toast("Open the widget library to configure Atmos.");
    } else {
      void commands.openWidgetSettings(instance.id);
    }
  };

  if (!configured) {
    return (
      <div className={cn("flex h-full w-full flex-col items-center justify-center gap-2 text-center", compact ? "p-4" : "p-[6cqw]")}>
        <div className="flex h-[13cqw] w-[13cqw] min-h-9 min-w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.035] text-white/30">
          <CloudSun size="46%" strokeWidth={1.4} />
        </div>
        <p className="text-white/60" style={{ fontSize: "4.2cqw" }}>
          Weather, set to your sky
        </p>
        <p className="text-white/25" style={{ fontSize: "3cqw" }}>
          Powered by Open-Meteo · only when configured
        </p>
        <button
          data-no-drag
          onClick={configure}
          className="mt-[1.6cqw] flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-white/70 transition-colors hover:bg-white/10"
          style={{ fontSize: "3cqw" }}
        >
          <Settings2 size="1.2em" />
          Set a location
        </button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-[6cqw] text-center">
        <CloudRain className="text-white/30" size="16%" strokeWidth={1.4} />
        <p className="text-white/55" style={{ fontSize: "3.8cqw" }}>
          Weather unavailable
        </p>
        <p className="line-clamp-2 text-white/25" style={{ fontSize: "2.8cqw" }}>
          {error}
        </p>
        <button
          data-no-drag
          onClick={configure}
          className="mt-1 flex items-center gap-1 text-accent/80 hover:text-accent"
          style={{ fontSize: "3cqw" }}
        >
          <RefreshCw size="1em" /> Retry setup
        </button>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-white/30">
        <RefreshCw size={14} className={cn(loading && "animate-spin")} />
        <span style={{ fontSize: "3.4cqw" }}>Reading the sky…</span>
      </div>
    );
  }

  const Icon = weatherIcon(report.current.code, report.current.isDay);
  const locName = report.location || (s.location as { name?: string } | null)?.name || "Local";

  return (
    <div className={cn("flex h-full w-full flex-col", compact ? "p-4" : "p-[4.6cqw]")}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1 text-white/40" style={{ fontSize: "3cqw" }}>
          <MapPin size="1.1em" />
          <span className="truncate">{locName}</span>
        </div>
        <span className="shrink-0 uppercase tracking-[0.14em] text-white/25" style={{ fontSize: "2.7cqw" }}>
          {report.stale ? "cached" : "live"}
        </span>
      </div>

      <div className="mt-[1.8cqw] flex items-center justify-between gap-2">
        <div>
          <div className="flex items-start">
            <span className="font-display leading-none tracking-[-0.06em] text-white/95" style={{ fontSize: "17cqw" }}>
              {Math.round(report.current.temperature)}
            </span>
            <span className="mt-[1.2cqw] text-white/45" style={{ fontSize: "5cqw" }}>
              {deg}
            </span>
          </div>
          <p className="mt-[0.6cqw] text-white/65" style={{ fontSize: "3.8cqw" }}>
            {report.current.description || weatherLabel(report.current.code)}
          </p>
        </div>
        <div className="flex flex-col items-center text-accent">
          <Icon size="16cqw" strokeWidth={1.15} style={{ width: "16cqw", height: "16cqw", minWidth: 38, minHeight: 38 }} />
        </div>
      </div>

      <div className="mt-[2cqw] flex items-center gap-[3.4cqw] text-white/40" style={{ fontSize: "2.9cqw" }}>
        <span className="flex items-center gap-1">
          <Droplets size="1.1em" /> {Math.round(report.current.humidity)}%
        </span>
        <span className="flex items-center gap-1">
          <Wind size="1.1em" /> {Math.round(report.current.wind)} {units === "imperial" ? "mph" : "km/h"}
        </span>
        <span>Feels {Math.round(report.current.apparent)}°</span>
      </div>

      {showForecast && report.daily.length > 0 && (
        <div className="mt-auto flex items-end justify-between gap-1 border-t border-white/[0.07] pt-[2.4cqw]">
          {report.daily.slice(0, 4).map((day) => {
            const DayIcon = weatherIcon(day.code, true);
            return (
              <div key={day.date} className="flex flex-col items-center gap-[0.8cqw]">
                <span className="uppercase tracking-[0.08em] text-white/30" style={{ fontSize: "2.5cqw" }}>
                  {new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" })}
                </span>
                <DayIcon size="4cqw" strokeWidth={1.5} className="text-white/55" style={{ width: "4cqw", height: "4cqw", minWidth: 12, minHeight: 12 }} />
                <span className="tabular text-white/70" style={{ fontSize: "2.9cqw" }}>
                  {Math.round(day.max)}°
                  <span className="text-white/25"> {Math.round(day.min)}°</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

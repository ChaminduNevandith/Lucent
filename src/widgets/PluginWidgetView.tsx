import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { InstalledPluginView, PluginRuntimeData } from "../types";
import { commands, errorMessage } from "../lib/tauri";
import { PluginPreview, PluginPreviewBoundary } from "../components/marketplace/PluginPreview";
import { CopyErrorButton } from "../components/ui/CopyErrorButton";
import { cn } from "../lib/utils";

export function PluginWidgetView({ pluginId }: { pluginId: string | null }) {
  const [plugin, setPlugin] = useState<InstalledPluginView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<PluginRuntimeData | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const refreshPlugin = useCallback(async () => {
    if (!pluginId) {
      setPlugin(null);
      setLoading(false);
      return;
    }
    try {
      const state = await commands.pluginState();
      setPlugin(state.installed.find((item) => item.manifest.id === pluginId) ?? null);
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, [pluginId]);

  useEffect(() => {
    void refreshPlugin();
    const timer = window.setInterval(() => void refreshPlugin(), 10000);
    return () => window.clearInterval(timer);
  }, [refreshPlugin]);

  const enabledFrontend = Boolean(
    plugin?.enabled &&
      plugin.status === "ready" &&
      plugin.manifest.type === "frontend" &&
      (plugin.manifest.category === "desktop-widget" ||
        plugin.manifest.category === "system-monitor") &&
      plugin.ui?.elements.length,
  );
  const hasDataSources = Boolean(plugin?.ui?.elements.some((element) => element.source));

  useEffect(() => {
    if (!pluginId || !enabledFrontend || !hasDataSources) {
      setRuntime(null);
      setRuntimeError(null);
      return;
    }
    let cancelled = false;
    const refreshRuntime = async () => {
      try {
        const next = await commands.pluginRuntimeData(pluginId);
        if (!cancelled) {
          setRuntime(next);
          setRuntimeError(null);
        }
      } catch (reason) {
        if (!cancelled) {
          setRuntime(null);
          setRuntimeError(errorMessage(reason));
        }
      }
    };
    void refreshRuntime();
    const timer = window.setInterval(() => void refreshRuntime(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pluginId, enabledFrontend, hasDataSources]);

  if (loading) {
    return <Notice>Loading plugin widget…</Notice>;
  }
  if (error) {
    return (
      <Notice error copy={error}>
        {error}
      </Notice>
    );
  }
  if (!plugin) {
    return <Notice>Plugin unavailable. Remove this widget or reinstall its plugin.</Notice>;
  }
  if (!plugin.enabled || plugin.status !== "ready") {
    return (
      <Notice>
        {plugin.enabled
          ? plugin.statusDetail ?? "This plugin is not ready to render."
          : "Enable this plugin in Marketplace to show its desktop widget."}
      </Notice>
    );
  }
  if (!enabledFrontend) {
    return <Notice>This plugin does not provide an eligible desktop widget view.</Notice>;
  }

  return (
    <div className="h-full w-full overflow-auto">
      {runtimeError && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[#ffb36b]/20 bg-[#4a311a]/30 px-2.5 py-1.5 text-[10px] text-[#ffd1a3]">
          <p className="min-w-0 flex-1">Live plugin data is unavailable: {runtimeError}</p>
          <CopyErrorButton text={runtimeError} className="text-[#ffd1a3]/70 hover:text-[#ffe6c7]" />
        </div>
      )}
      <PluginPreviewBoundary>
        <PluginPreview
          manifest={plugin.manifest}
          ui={plugin.ui}
          settings={plugin.settings}
          runtime={runtime}
          live={hasDataSources && runtime !== null}
          className={cn("min-h-full")}
        />
      </PluginPreviewBoundary>
    </div>
  );
}

function Notice({
  children,
  error = false,
  copy,
}: {
  children: ReactNode;
  error?: boolean;
  copy?: string;
}) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={cn(
        "flex h-full min-h-24 flex-col items-center justify-center gap-2 rounded-xl border p-4 text-center text-[11px]",
        error
          ? "border-[#ff8a8a]/20 bg-[#3a1b1b]/40 text-[#ffb4b4]"
          : "border-white/10 bg-black/20 text-white/55",
      )}
    >
      <div className="min-w-0 whitespace-pre-wrap break-words">{children}</div>
      {error && copy && <CopyErrorButton text={copy} showLabel />}
    </div>
  );
}

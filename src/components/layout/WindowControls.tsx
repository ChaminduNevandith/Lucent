import { useEffect } from "react";
import { Minus, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { commands, errorMessage, isTauri } from "../../lib/tauri";
import { useConfig, useConfigStore } from "../../stores/config";
import { useUiStore } from "../../stores/ui";
import { IconButton } from "../ui/Button";

export function WindowControls({ compact = false }: { compact?: boolean }) {
  const config = useConfig();
  const commitNow = useConfigStore((state) => state.commitNow);
  const toast = useUiStore((state) => state.toast);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onFocusChanged(({ payload }) => {
        if (payload) document.documentElement.classList.remove("window-leaving");
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((error) => toast("Could not track window focus", errorMessage(error), "error"));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [toast]);

  const runWindowAction = (action: () => Promise<void>, label: string) => {
    if (!isTauri()) return;
    const run = () => {
      void action().catch((error) => {
        document.documentElement.classList.remove("window-leaving");
        toast(label, errorMessage(error), "error");
      });
    };
    if (!config.settings.animations || config.settings.performanceMode === "performance") {
      run();
      return;
    }
    document.documentElement.classList.add("window-leaving");
    window.setTimeout(run, 160);
  };

  const minimize = () => runWindowAction(() => getCurrentWindow().minimize(), "Could not minimize Lucent");
  const toggleMaximize = () => {
    if (!isTauri()) return;
    void getCurrentWindow()
      .toggleMaximize()
      .catch((error) => toast("Could not resize Lucent", errorMessage(error), "error"));
  };
  const close = () => {
    if (!isTauri()) return;
    runWindowAction(async () => {
      await commitNow();
      if (config.settings.runInBackground) await commands.hideMain();
      else await commands.quit();
    }, "Could not close Lucent");
  };

  if (compact) {
    return (
      <div className="flex items-center gap-0.5">
        <IconButton onClick={minimize} aria-label="Minimize" className="h-7 w-7">
          <Minus size={14} />
        </IconButton>
        <IconButton onClick={close} aria-label="Close to tray" className="h-7 w-7 hover:bg-[#ff8a8a]/15 hover:text-[#ffb4b4]">
          <X size={14} />
        </IconButton>
      </div>
    );
  }

  return (
    <div className="no-drag flex items-center">
      <button
        onClick={minimize}
        aria-label="Minimize"
        className="flex h-9 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-white/[0.07] hover:text-[var(--text-primary)]"
      >
        <Minus size={15} />
      </button>
      <button
        onClick={toggleMaximize}
        aria-label="Maximize"
        className="flex h-9 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-white/[0.07] hover:text-[var(--text-primary)]"
      >
        <Square size={11} />
      </button>
      <button
        onClick={close}
        aria-label={config.settings.runInBackground ? "Close to tray" : "Close Lucent"}
        className="flex h-9 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[#ff8a8a]/15 hover:text-[#ffb4b4]"
      >
        <X size={15} />
      </button>
    </div>
  );
}

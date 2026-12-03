import { Minus, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { commands, isTauri } from "../../lib/tauri";
import { useConfig } from "../../stores/config";
import { IconButton } from "../ui/Button";

export function WindowControls({ compact = false }: { compact?: boolean }) {
  const config = useConfig();
  const minimize = () => {
    if (isTauri()) void getCurrentWindow().minimize();
  };
  const toggleMaximize = () => {
    if (isTauri()) void getCurrentWindow().toggleMaximize();
  };
  const close = () => {
    if (!isTauri()) return;
    if (config.settings.runInBackground) {
      void commands.hideMain();
    } else {
      void commands.quit();
    }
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

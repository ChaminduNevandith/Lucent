import { Command, Wifi, Zap } from "lucide-react";
import { pageMeta } from "../../lib/navigation";
import { useUiStore } from "../../stores/ui";
import { useConfig } from "../../stores/config";
import { WindowControls } from "./WindowControls";
import { Kbd } from "../ui/Panel";
import { cn } from "../../lib/utils";

export function TopBar() {
  const page = useUiStore((s) => s.page);
  const config = useConfig();
  const meta = pageMeta[page];

  return (
    <header
      data-tauri-drag-region
      className="titlebar-drag flex h-[68px] shrink-0 items-center justify-between gap-4 border-b border-[var(--line)] px-7"
    >
      <div className="flex items-center gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-faint">
              {meta.eyebrow}
            </span>
            <span className="h-1 w-1 rounded-full bg-[var(--text-tertiary)]/50" />
            <span className="text-[10px] text-faint">Lucent</span>
          </div>
          <h1 className="mt-0.5 font-display text-[17px] font-medium tracking-[-0.02em]">
            {meta.title}
          </h1>
        </div>
      </div>

      <div className="no-drag flex items-center gap-3">
        <div className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] bg-white/[0.025] px-2.5 py-1 md:flex">
          <Kbd>
            <Command size={9} className="inline" /> 1–6
          </Kbd>
          <span className="text-[9.5px] text-faint">navigate</span>
        </div>
        <div className="hidden items-center gap-1.5 text-[10px] text-[var(--text-secondary)] sm:flex">
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              config.settings.performanceMode === "performance"
                ? "bg-[#8fb8ff]"
                : config.settings.performanceMode === "visual"
                  ? "bg-accent"
                  : "bg-[#e8d48b]",
            )}
          />
          <span className="capitalize">{config.settings.performanceMode}</span>
        </div>
        <div className="hidden items-center gap-1.5 text-[10px] text-[var(--text-tertiary)] lg:flex">
          <Wifi size={11} />
          <span>Local only</span>
        </div>
        <div className="mx-1 h-4 w-px bg-[var(--line)]" />
        <div className="flex items-center gap-1 text-[10px] text-[var(--text-tertiary)]">
          <Zap size={11} className="text-accent" />
          <span className="hidden sm:inline">
            {config.settings.batteryFriendly ? "Battery saver" : "Native"}
          </span>
        </div>
        <WindowControls />
      </div>
    </header>
  );
}

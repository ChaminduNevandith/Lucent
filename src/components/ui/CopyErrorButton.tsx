/**
 * Small "copy this error" affordance used next to error messages.
 *
 * Shows a check for a moment after a successful copy so the action is
 * observable without adding another toast. The button is intentionally
 * icon-first; pass `showLabel` where there is room for text.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "../../lib/clipboard";
import { cn } from "../../lib/utils";

interface CopyErrorButtonProps {
  text: string;
  className?: string;
  showLabel?: boolean;
  label?: string;
}

export function CopyErrorButton({
  text,
  className,
  showLabel = false,
  label = "Copy error",
}: CopyErrorButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={copied ? "Copied" : label}
      aria-label={copied ? "Copied" : label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[10px] text-[#ffb4b4]/70 transition-colors hover:bg-white/[0.06] hover:text-[#ffd1d1] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#ffb4b4]/60",
        className,
      )}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {showLabel && <span>{copied ? "Copied" : "Copy"}</span>}
    </button>
  );
}

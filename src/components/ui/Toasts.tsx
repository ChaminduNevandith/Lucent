import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, X } from "lucide-react";
import { useUiStore } from "../../stores/ui";
import { cn } from "../../lib/utils";
import { CopyErrorButton } from "./CopyErrorButton";

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[310px] flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 400, damping: 32 }}
            className={cn(
              "glass-panel pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3",
              toast.tone === "error" && "border-[#ff8a8a]/25",
            )}
          >
            <div className="mt-0.5 text-[var(--text-secondary)]">
              {toast.tone === "success" ? (
                <CheckCircle2 size={15} className="text-accent" />
              ) : (
                <Info size={15} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted">
                  {toast.description}
                </p>
              )}
            </div>
            {toast.tone === "error" && (
              <CopyErrorButton
                text={[toast.title, toast.description].filter(Boolean).join("\n")}
                className="mt-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              />
            )}
            <button
              onClick={() => dismiss(toast.id)}
              className="text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

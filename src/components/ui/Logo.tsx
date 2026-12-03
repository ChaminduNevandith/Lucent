import { cn } from "../../lib/utils";

/** Original Lucent mark: stacked panes of light with one accented signal pane. */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={cn("shrink-0", className)}
      aria-label="Lucent"
    >
      <rect
        x="2.5"
        y="2.5"
        width="20"
        height="20"
        rx="6.5"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.4"
      />
      <rect
        x="9.5"
        y="9.5"
        width="20"
        height="20"
        rx="6.5"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.4"
      />
      <path
        d="M14.5 23.5V13.5L21 20V10"
        stroke="rgb(var(--accent))"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

import { cn } from "../../lib/utils";

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}

export function Toggle({ checked, onChange, disabled, label, className }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-[38px] shrink-0 rounded-full border transition-colors duration-200 focus-ring disabled:opacity-40",
        checked
          ? "border-transparent bg-accent"
          : "border-[var(--line-strong)] bg-white/[0.06]",
        className,
      )}
    >
      <span
        className={cn(
          "absolute left-0 top-1/2 h-[16px] w-[16px] -translate-y-1/2 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-[19px]" : "translate-x-[3px]",
        )}
        style={checked ? { backgroundColor: "#0c0f0a" } : undefined}
      />
    </button>
  );
}

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  className?: string;
  format?: (value: number) => string;
  label: string;
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  className,
  format,
  label,
}: SliderProps) {
  const progress = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--range-progress" as string]: `${progress}%` }}
        className="w-full flex-1 cursor-pointer"
      />
      <span className="tabular w-14 shrink-0 text-right text-[11px] font-medium text-[var(--text-secondary)]">
        {format ? format(value) : value}
      </span>
    </div>
  );
}

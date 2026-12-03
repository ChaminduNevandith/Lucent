import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-[12px] font-medium text-[var(--text-primary)]">{label}</span>
        {hint && <span className="text-[10.5px] text-faint">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cn(
          "focus-ring h-9 w-full appearance-none rounded-[9px] border border-[var(--line)] bg-white/[0.04] px-3 pr-8 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-white/[0.06]",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={13}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]"
      />
    </div>
  );
}

export function TextInput({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "focus-ring h-9 w-full rounded-[9px] border border-[var(--line)] bg-white/[0.04] px-3 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors hover:bg-white/[0.06]",
        className,
      )}
      {...props}
    />
  );
}

export function SettingRow({
  title,
  description,
  control,
  icon,
  className,
}: {
  title: string;
  description?: string;
  control: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-6 border-b border-[var(--line)] py-4 last:border-0",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white/[0.03] text-[var(--text-secondary)]">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium">{title}</p>
          {description && (
            <p className="mt-0.5 max-w-md text-[11.5px] leading-relaxed text-muted">{description}</p>
          )}
        </div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

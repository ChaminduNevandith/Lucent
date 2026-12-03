import React from "react";
import { cn } from "../../lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-[#101408] hover:brightness-105 active:brightness-95 shadow-[0_8px_24px_-10px_rgb(var(--accent)/0.7)] font-semibold",
  secondary:
    "bg-white/[0.07] hover:bg-white/[0.11] text-[var(--text-primary)] border border-[var(--line)]",
  ghost:
    "bg-transparent hover:bg-white/[0.06] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
  outline:
    "bg-transparent border border-[var(--line-strong)] hover:bg-white/[0.05] text-[var(--text-primary)]",
  danger:
    "bg-[#3a1b1b]/70 text-[#ffb4b4] border border-[#ff8a8a]/20 hover:bg-[#4a2020]/80",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[12px] rounded-lg gap-1.5",
  md: "h-[38px] px-4 text-[13px] rounded-[10px] gap-2",
  lg: "h-11 px-5 text-sm rounded-xl gap-2",
  icon: "h-8 w-8 rounded-lg",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap transition-all duration-150 focus-ring disabled:pointer-events-none disabled:opacity-40",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";

export function IconButton({
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("text-[var(--text-secondary)] hover:text-[var(--text-primary)]", className)}
      {...props}
    />
  );
}

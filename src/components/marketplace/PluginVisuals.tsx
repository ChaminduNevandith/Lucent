import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AppWindow,
  CheckCircle,
  FolderOpen,
  LayoutDashboard,
  LayoutGrid,
  PanelBottom,
  Palette,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type {
  PluginCategory,
  PluginManifest,
  PluginStatus,
  PluginType,
  WindowsInfo,
} from "../../types";
import {
  accentFor,
  categoryAccent,
  categoryLabel,
  evaluateCompatibility,
  statusMeta,
} from "../../lib/pluginUi";
import { cn } from "../../lib/utils";

export const categoryIcons: Record<PluginCategory, LucideIcon> = {
  "desktop-widget": LayoutDashboard,
  theme: Palette,
  taskbar: PanelBottom,
  "file-explorer": FolderOpen,
  "window-appearance": AppWindow,
  "window-animation": Sparkles,
  "start-menu": LayoutGrid,
  "system-monitor": Activity,
};

export function CategoryIcon({
  category,
  size = 14,
  className,
}: {
  category: PluginCategory;
  size?: number;
  className?: string;
}) {
  const Icon = categoryIcons[category] ?? Sparkles;
  return <Icon size={size} className={className} />;
}

export function PluginAvatar({
  manifest,
  settings,
  size = "md",
  className,
}: {
  manifest: PluginManifest;
  settings?: Record<string, unknown>;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const accent = accentFor(manifest, settings);
  const dimension =
    size === "lg" ? "h-14 w-14 rounded-[16px]" : size === "sm" ? "h-9 w-9 rounded-[10px]" : "h-11 w-11 rounded-[12px]";
  const iconSize = size === "lg" ? 24 : size === "sm" ? 16 : 19;
  const Icon = categoryIcons[manifest.category] ?? Sparkles;
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center border",
        dimension,
        className,
      )}
      style={{
        borderColor: `${accent}45`,
        background: `linear-gradient(145deg, ${accent}26, rgba(255,255,255,0.03))`,
        color: accent,
      }}
    >
      <Icon size={iconSize} strokeWidth={1.7} />
      {manifest.type === "native" && (
        <span
          className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--bg-elevated)] text-[#ffcf8a]"
          title="Native, privileged plugin"
        >
          <ShieldAlert size={9} />
        </span>
      )}
    </span>
  );
}

const statusToneClasses: Record<string, string> = {
  ok: "border-accent/30 bg-accent/10 text-accent",
  muted: "border-[var(--line)] bg-white/[0.04] text-[var(--text-secondary)]",
  warn: "border-[#ffcf8a]/25 bg-[#ffcf8a]/10 text-[#ffcf8a]",
  danger: "border-[#ff8a8a]/25 bg-[#ff8a8a]/10 text-[#ffb4b4]",
};

export function StatusBadge({
  status,
  className,
}: {
  status: PluginStatus;
  className?: string;
}) {
  const meta = statusMeta(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9.5px] font-medium",
        statusToneClasses[meta.tone],
        className,
      )}
      title={meta.description}
    >
      <span className="h-1 w-1 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}

export function CategoryBadge({
  category,
  className,
}: {
  category: PluginCategory;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-white/[0.035] px-2 py-0.5 text-[9.5px] text-[var(--text-secondary)]",
        className,
      )}
    >
      <CategoryIcon category={category} size={10} />
      {categoryLabel(category)}
    </span>
  );
}

export function TypeBadge({
  type,
  className,
}: {
  type: PluginType;
  className?: string;
}) {
  if (type === "native") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.08] px-2 py-0.5 text-[9.5px] text-[#ffcf8a]",
          className,
        )}
        title="Native plugins are trusted, privileged code."
      >
        <ShieldAlert size={10} /> Native · privileged
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-white/[0.035] px-2 py-0.5 text-[9.5px] text-[var(--text-tertiary)]",
        className,
      )}
      title="Declarative data rendered by the host. No third-party JavaScript runs."
    >
      <ShieldCheck size={10} /> Declarative
    </span>
  );
}

export function VerifiedBadge({
  verified,
  className,
}: {
  verified: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9.5px]",
        verified
          ? "border-accent/25 bg-accent/[0.07] text-accent"
          : "border-[var(--line)] bg-white/[0.035] text-[var(--text-tertiary)]",
        className,
      )}
    >
      {verified ? <ShieldCheck size={10} /> : <ShieldAlert size={10} />}
      {verified ? "Signature verified" : "Unverified"}
    </span>
  );
}

export function CompatibilityBadge({
  manifest,
  windows,
  className,
}: {
  manifest: PluginManifest;
  windows: WindowsInfo;
  className?: string;
}) {
  const { compatible } = evaluateCompatibility(manifest, windows);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9.5px]",
        compatible
          ? "border-accent/25 bg-accent/[0.07] text-accent"
          : "border-[#ff8a8a]/25 bg-[#ff8a8a]/[0.08] text-[#ffb4b4]",
        className,
      )}
    >
      {compatible ? <CheckCircle size={10} /> : <TriangleAlert size={10} />}
      {compatible ? "Compatible" : "Incompatible"}
    </span>
  );
}

export function AccentDot({ accent }: { accent?: string }) {
  const color = accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : "#B6F09C";
  return (
    <span
      className="inline-block h-1.5 w-1.5 rounded-full"
      style={{ backgroundColor: color, boxShadow: `0 0 0 3px ${color}18` }}
    />
  );
}

export function CategoryAccentBar({ category }: { category: PluginCategory }) {
  const accent = categoryAccent(category);
  return (
    <span
      className="absolute inset-x-0 top-0 h-px"
      style={{ background: `linear-gradient(90deg, transparent, ${accent}80, transparent)` }}
    />
  );
}

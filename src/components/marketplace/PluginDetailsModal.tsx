import type { ReactNode } from "react";
import {
  BadgeCheck,
  Boxes,
  CheckCircle,
  ChevronRight,
  CircleSlash,
  Clock3,
  Download,
  FolderOpen,
  KeyRound,
  Lock,
  Package,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import type {
  InstalledPluginView,
  NativePreflightReport,
  PluginCatalogueEntry,
  PluginManifest,
  PluginRuntimeData,
  PluginScreenshot,
  PluginSnapshotState,
  PluginValidationReport,
} from "../../types";
import { Button } from "../ui/Button";
import { CopyErrorButton } from "../ui/CopyErrorButton";
import { Modal } from "../ui/Modal";
import { PluginPreview, PluginPreviewBoundary } from "./PluginPreview";
import {
  CategoryBadge,
  CategoryIcon,
  CompatibilityBadge,
  PluginAvatar,
  StatusBadge,
  TypeBadge,
  VerifiedBadge,
} from "./PluginVisuals";
import {
  compareVersions,
  dependencySatisfied,
  evaluateCompatibility,
  formatDate,
  formatDownloads,
  permissionMeta,
  shortHash,
} from "../../lib/pluginUi";
import { cn, formatBytes } from "../../lib/utils";

interface PluginDetailsModalProps {
  open: boolean;
  onClose: () => void;
  entry: PluginCatalogueEntry | null;
  installed: InstalledPluginView | null;
  state: PluginSnapshotState;
  previewMode: boolean;
  busyKey: string | null;
  runtime: PluginRuntimeData | null;
  previewValues?: Record<string, unknown>;
  verification: PluginValidationReport | null;
  preflight?: NativePreflightReport | null;
  onInstall: (id: string, version?: string) => void;
  onUninstall: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onConfigure: (installed: InstalledPluginView) => void;
  onVerify: (id: string) => void;
  onPreflight: (id: string) => void;
}

export function PluginDetailsModal({
  open,
  onClose,
  entry,
  installed,
  state,
  previewMode,
  busyKey,
  runtime,
  previewValues,
  verification,
  preflight,
  onInstall,
  onUninstall,
  onToggle,
  onConfigure,
  onVerify,
  onPreflight,
}: PluginDetailsModalProps) {
  const manifest: PluginManifest | null = installed?.manifest ?? entry?.manifest ?? null;
  if (!manifest) return null;

  const versions = [...(entry?.versions ?? [])].sort((a, b) =>
    compareVersions(b.version, a.version),
  );
  const latest = versions[0] ?? null;
  const isNative = manifest.type === "native";
  const busy = busyKey !== null;
  const compatibility = evaluateCompatibility(manifest, state.windows);
  const dependencies = manifest.dependencies ?? [];
  const screenshots = manifest.screenshots ?? [];
  const installedById = new Map(
    state.installed.map((plugin) => [plugin.manifest.id, plugin.manifest.version]),
  );
  const report = preflight ?? installed?.nativePreflight ?? null;

  const installedDependents = state.installed.filter(
    (candidate) =>
      candidate.manifest.id !== manifest.id &&
      candidate.manifest.dependencies.some(
        (dependency) => dependency.id === manifest.id && !dependency.optional,
      ),
  );

  const installVersion = (version?: string) => {
    onInstall(manifest.id, version);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={manifest.name}
      description={`${manifest.author} · ${manifest.id}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X size={13} /> Close
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {installed && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onVerify(installed.manifest.id)}
                  disabled={previewMode || busy}
                >
                  <ShieldCheck size={13} /> Verify
                </Button>
                {isNative && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onPreflight(installed.manifest.id)}
                    disabled={previewMode || busy}
                  >
                    <ShieldAlert size={13} /> Preflight
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onConfigure(installed)}
                  disabled={busy}
                >
                  <Sparkles size={13} /> Settings
                </Button>
                {!isNative && (
                  <Button
                    variant={installed.enabled ? "outline" : "primary"}
                    size="sm"
                    onClick={() => onToggle(installed.manifest.id, !installed.enabled)}
                    disabled={previewMode || busy}
                  >
                    {installed.enabled ? (
                      <>
                        <CircleSlash size={13} /> Disable
                      </>
                    ) : (
                      <>
                        <CheckCircle size={13} /> Enable
                      </>
                    )}
                  </Button>
                )}
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => onUninstall(installed.manifest.id)}
                  disabled={previewMode || busy}
                >
                  Uninstall
                </Button>
              </>
            )}
            {!installed && (
              <>
                {isNative ? (
                  <Button variant="secondary" size="sm" disabled>
                    <Lock size={13} /> Native install unavailable
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => installVersion(latest?.version)}
                    disabled={previewMode || busy || !latest}
                  >
                    <Download size={13} /> Install latest
                  </Button>
                )}
              </>
            )}
            {installed?.update && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => installVersion(installed.update?.version)}
                disabled={previewMode || busy}
              >
                <Download size={13} /> Update to {installed.update.version}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <PluginAvatar manifest={manifest} settings={installed?.settings} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-[21px] font-medium tracking-[-0.02em]">
                  {manifest.name}
                </h3>
                <span className="rounded-md border border-[var(--line)] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                  v{installed?.manifest.version ?? manifest.version}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] text-muted">{manifest.description}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <CategoryBadge category={manifest.category} />
                <TypeBadge type={manifest.type} />
                <CompatibilityBadge manifest={manifest} windows={state.windows} />
                {installed && <StatusBadge status={installed.status} />}
                {installed && <VerifiedBadge verified={installed.verified} />}
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 text-right text-[10px] text-faint">
            {entry?.downloads != null && (
              <span className="inline-flex items-center gap-1.5">
                <Download size={11} /> {formatDownloads(entry.downloads)} installs
              </span>
            )}
            {entry?.rating != null && (
              <span className="inline-flex items-center gap-1.5">
                <Sparkles size={11} className="text-[#e8d48b]" /> {entry.rating.toFixed(1)} rating
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Package size={11} /> {formatBytes(latest?.size ?? 0)}
            </span>
          </div>
        </div>

        {manifest.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {manifest.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-[var(--line)] bg-white/[0.02] px-2 py-0.5 text-[9.5px] text-faint"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {installed?.statusDetail && (
          <div className="flex items-start gap-2 rounded-[12px] border border-[#ffcf8a]/20 bg-[#ffcf8a]/[0.04] px-3 py-2.5 text-[11px] leading-relaxed text-[#ffcf8a]">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            <span>{installed.statusDetail}</span>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <DetailSection title="Preview" icon={<Sparkles size={13} />}>
              <PluginPreviewBoundary>
                <PluginPreview
                  manifest={manifest}
                  ui={installed?.ui ?? entry?.manifest.ui}
                  settings={installed?.settings}
                  runtime={runtime}
                  previewValues={previewValues}
                  live={Boolean(!previewMode && installed?.enabled && !isNative)}
                />
              </PluginPreviewBoundary>
              {previewMode && (
                <p className="mt-2 text-[10px] leading-relaxed text-faint">
                  Browser preview: the view is rendered from declarative package data using demo
                  values. No plugin code runs.
                </p>
              )}
            </DetailSection>

            {screenshots.length > 0 && (
              <DetailSection title="Screenshots" icon={<FolderOpen size={13} />}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {screenshots.map((shot, index) => (
                    <ScreenshotTile key={`${shot.title}-${index}`} shot={shot} />
                  ))}
                </div>
              </DetailSection>
            )}

            {manifest.changelog && (
              <DetailSection title="Latest changelog" icon={<Clock3 size={13} />}>
                <p className="whitespace-pre-wrap text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                  {manifest.changelog}
                </p>
              </DetailSection>
            )}

            {installed && (
              <DetailSection title="Diagnostics" icon={<BadgeCheck size={13} />}>
                {verification ? (
                  <VerificationReport report={verification} />
                ) : (
                  <div className="space-y-1.5">
                    <Row label="Package SHA-256" value={shortHash(installed.packageSha256)} mono />
                    <Row label="Signature key" value={installed.signature?.keyId ?? "Unsigned"} mono />
                    <Row label="Verified" value={installed.verified ? "Yes" : "No"} />
                    <Row label="Source" value={installed.source} />
                    <Row label="Installed" value={formatDate(installed.installedAt)} />
                    <Row label="Updated" value={formatDate(installed.updatedAt)} />
                    <p className="pt-1 text-[10px] leading-relaxed text-faint">
                      <button
                        type="button"
                        className="text-accent underline-offset-2 hover:underline disabled:opacity-40"
                        onClick={() => onVerify(installed.manifest.id)}
                        disabled={previewMode || busy}
                      >
                        Re-run verification
                      </button>{" "}
                      checks package files and the manifest against the recorded hashes.
                    </p>
                  </div>
                )}
              </DetailSection>
            )}
          </div>

          <div className="space-y-4 lg:col-span-4">
            <DetailSection title="Compatibility" icon={<CategoryIcon category={manifest.category} size={13} />}>
              <div className="space-y-1.5">
                <Row
                  label="Windows"
                  value={manifest.compatibility.windows.map((version) => `Windows ${version}`).join(" · ")}
                />
                <Row
                  label="Minimum build"
                  value={manifest.compatibility.minBuild?.toString() ?? "Any"}
                />
                <Row label="Architecture" value={manifest.compatibility.architectures.join(" / ")} />
                <Row label="Your device" value={`Windows ${state.windows.version} · ${state.windows.build} · ${state.windows.architecture}`} />
              </div>
              {compatibility.issues.length > 0 ? (
                <ul className="mt-2.5 space-y-1.5">
                  {compatibility.issues.map((issue) => (
                    <li key={issue} className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-[#ffb4b4]">
                      <TriangleAlert size={11} className="mt-0.5 shrink-0" /> {issue}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2.5 flex items-center gap-1.5 text-[10.5px] text-accent">
                  <CheckCircle size={11} /> This device is supported.
                </p>
              )}
            </DetailSection>

            <DetailSection title="Permissions" icon={<KeyRound size={13} />}>
              {manifest.permissions.length === 0 ? (
                <p className="flex items-center gap-1.5 text-[10.5px] text-muted">
                  <ShieldCheck size={12} className="text-accent" /> No runtime permissions requested.
                </p>
              ) : (
                <ul className="space-y-2">
                  {manifest.permissions.map((permission) => {
                    const meta = permissionMeta(permission);
                    return (
                      <li key={permission} className="rounded-[10px] border border-[var(--line)] bg-black/10 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-medium">{meta.label}</span>
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-[8.5px] uppercase tracking-[0.1em]",
                              meta.level === "high"
                                ? "bg-[#ff8a8a]/10 text-[#ffb4b4]"
                                : meta.level === "medium"
                                  ? "bg-[#ffcf8a]/10 text-[#ffcf8a]"
                                  : "bg-accent/10 text-accent",
                            )}
                          >
                            {meta.level}
                          </span>
                        </div>
                        <p className="mt-1 text-[9.5px] leading-relaxed text-faint">{meta.detail}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
                Frontend views never receive unrestricted Tauri commands. Data crosses one gated
                bridge after the host checks the declared permission.
              </p>
            </DetailSection>

            {manifest.effects && manifest.effects.registry.length > 0 && (
              <DetailSection title="Windows effects" icon={<Sparkles size={13} />}>
                <p className="text-[10.5px] leading-relaxed text-muted">
                  When this plugin is enabled, Lucent writes the allowlisted per-user (HKCU)
                  settings below. The previous values are backed up first and restored when the
                  plugin is disabled, uninstalled or rolled back. No HKLM or protected keys are
                  touched.
                </p>
                <ul className="mt-2.5 space-y-2">
                  {manifest.effects.registry.map((effect) => (
                    <li
                      key={`${effect.key}\\${effect.value}`}
                      className="rounded-[10px] border border-[var(--line)] bg-black/10 px-2.5 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] text-[var(--text-primary)]">
                          {effect.value}
                        </span>
                        <span className="shrink-0 rounded-full bg-white/[0.05] px-1.5 py-0.5 text-[8.5px] uppercase tracking-[0.1em] text-faint">
                          {effect.kind}
                        </span>
                      </div>
                      <p className="mt-1 text-[9.5px] leading-relaxed text-faint">
                        {effect.description ?? "Allowlisted per-user setting."}
                      </p>
                      <p className="mt-0.5 font-mono text-[8.5px] text-faint">
                        HKCU\{effect.key}
                        {effect.configKey ? ` · from ${effect.configKey}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {installed?.effectsState?.applied ? (
                    <span className="flex items-center gap-1.5 rounded-full bg-accent/10 px-2 py-0.5 text-[9px] text-accent">
                      <CheckCircle size={10} /> Applied now
                    </span>
                  ) : (
                    <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[9px] text-faint">
                      Pending — applied when enabled
                    </span>
                  )}
                  {manifest.effects.restartExplorer && (
                    <span className="flex items-center gap-1.5 rounded-full bg-[#ffcf8a]/10 px-2 py-0.5 text-[9px] text-[#ffcf8a]">
                      <TriangleAlert size={10} /> Explorer restart may be required
                    </span>
                  )}
                </div>
              </DetailSection>
            )}

            {dependencies.length > 0 && (
              <DetailSection title="Dependencies" icon={<Boxes size={13} />}>
                <ul className="space-y-1.5">
                  {dependencies.map((dependency) => {
                    const version = installedById.get(dependency.id);
                    const satisfied = dependencySatisfied(version, dependency.version);
                    return (
                      <li
                        key={dependency.id}
                        className="flex items-center justify-between gap-2 rounded-[9px] border border-[var(--line)] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                            {dependency.id}
                          </p>
                          <p className="text-[9px] text-faint">{dependency.version}</p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 text-[9px]",
                            satisfied ? "text-accent" : dependency.optional ? "text-faint" : "text-[#ffb4b4]",
                          )}
                        >
                          {version
                            ? satisfied
                              ? `v${version}`
                              : `v${version} (too old)`
                            : dependency.optional
                              ? "Optional"
                              : "Missing"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </DetailSection>
            )}

            {installedDependents.length > 0 && (
              <DetailSection title="Required by" icon={<Boxes size={13} />}>
                <p className="text-[10.5px] leading-relaxed text-muted">
                  {installedDependents.map((plugin) => plugin.manifest.name).join(", ")}
                </p>
              </DetailSection>
            )}

            {isNative && (
              <div className="rounded-[12px] border border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.045] p-3">
                <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#ffcf8a]">
                  <ShieldAlert size={13} /> Native plugin · privileged code
                </p>
                <p className="mt-1.5 text-[10px] leading-relaxed text-[#ffcf8a]/80">
                  Native modules run with the privileges of the Lucent process. This build ships no
                  injector, so native plugins are installed disabled and the runtime is reported as
                  unavailable. Process isolation is not a security sandbox.
                </p>
                {manifest.native && (
                  <div className="mt-2.5 space-y-1">
                    <Row label="Elevation" value={manifest.native.requiresElevation ? "Required" : "Not required"} />
                    <Row label="API version" value={manifest.native.apiVersion ?? "—"} />
                    <Row
                      label="Targets"
                      value={manifest.native.targets.map((target) => target.executable).join(", ")}
                    />
                  </div>
                )}
                {report && <NativeReport report={report} />}
              </div>
            )}
          </div>
        </div>

        {versions.length > 0 && (
          <DetailSection title="Version history" icon={<Package size={13} />}>
            <div className="divide-y divide-[var(--line)]">
              {versions.map((version) => {
                const current = installed?.manifest.version === version.version;
                return (
                  <div key={version.version} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="font-mono text-[11px] text-[var(--text-primary)]">v{version.version}</span>
                      {version.version === latest?.version && (
                        <span className="rounded-full border border-accent/25 bg-accent/[0.07] px-1.5 py-0.5 text-[8.5px] text-accent">
                          latest
                        </span>
                      )}
                      <span className="text-[9.5px] text-faint">
                        {formatDate(version.publishedAt)} · {formatBytes(version.size ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {version.keyId && (
                        <span className="hidden items-center gap-1 text-[8.5px] text-faint sm:inline-flex">
                          <KeyRound size={9} /> {version.keyId}
                        </span>
                      )}
                      {current ? (
                        <span className="inline-flex items-center gap-1 text-[9.5px] text-accent">
                          <CheckCircle size={11} /> Installed
                        </span>
                      ) : isNative ? (
                        <span className="text-[9.5px] text-faint">Browse only</span>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => installVersion(version.version)}
                          disabled={previewMode || busy}
                        >
                          {installed
                            ? compareVersions(version.version, installed.manifest.version) > 0
                              ? "Update"
                              : "Switch"
                            : "Install"}
                          <ChevronRight size={11} />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </DetailSection>
        )}

        <div className="rounded-[12px] border border-[var(--line)] bg-white/[0.02] p-3">
          <p className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--text-secondary)]">
            <ShieldCheck size={12} className="text-accent" /> Installation policy
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-faint">
            Catalogue packages are verified by SHA-256 hash and Ed25519 signature before extraction.
            Manifests, compatibility, dependencies and view sources are validated by the Rust host.
            Any failure aborts the install and leaves the current version untouched.
          </p>
        </div>
      </div>
    </Modal>
  );
}

function DetailSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[14px] border border-[var(--line)] bg-white/[0.018] p-3.5">
      <h4 className="mb-2.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
        {icon} {title}
      </h4>
      {children}
    </section>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[10.5px]">
      <span className="shrink-0 text-faint">{label}</span>
      <span className={cn("min-w-0 truncate text-right text-[var(--text-secondary)]", mono && "font-mono text-[9.5px]")}>
        {value}
      </span>
    </div>
  );
}

function ScreenshotTile({ shot }: { shot: PluginScreenshot }) {
  const accent = shot.accent && /^#[0-9a-fA-F]{6}$/.test(shot.accent) ? shot.accent : "#B6F09C";
  if (shot.url) {
    return (
      <figure className="overflow-hidden rounded-[10px] border border-[var(--line)]">
        <img src={shot.url} alt={shot.title} className="h-32 w-full object-cover" />
        <figcaption className="px-2.5 py-1.5 text-[9.5px] text-faint">{shot.title}</figcaption>
      </figure>
    );
  }
  return (
    <figure
      className="overflow-hidden rounded-[10px] border p-3"
      style={{
        borderColor: `${accent}30`,
        background: `linear-gradient(145deg, ${accent}20, rgba(255,255,255,0.02) 60%)`,
      }}
    >
      <div className="flex h-24 flex-col justify-end">
        <div className="mb-2 flex gap-1">
          <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: `${accent}90` }} />
          <span className="h-1.5 w-5 rounded-full bg-white/10" />
        </div>
        <p className="text-[11px] font-medium text-[var(--text-primary)]">{shot.title}</p>
      </div>
      <figcaption className="mt-1 text-[9px] text-faint">Declarative screenshot placeholder</figcaption>
    </figure>
  );
}

function VerificationReport({ report }: { report: PluginValidationReport }) {
  return (
    <div className="space-y-1.5">
      <div
        className={cn(
          "flex items-start gap-2 rounded-[9px] border px-2.5 py-2 text-[10.5px]",
          report.valid
            ? "border-accent/25 bg-accent/[0.05] text-accent"
            : "border-[#ff8a8a]/25 bg-[#ff8a8a]/[0.05] text-[#ffb4b4]",
        )}
      >
        {report.valid ? <CheckCircle size={13} className="mt-0.5" /> : <TriangleAlert size={13} className="mt-0.5" />}
        <span>{report.valid ? "Hashes and manifest verified." : "Verification found problems."}</span>
      </div>
      {report.errors.length > 0 && (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            {report.errors.map((error) => (
              <p key={error} className="text-[10px] leading-relaxed text-[#ffb4b4]">
                {error}
              </p>
            ))}
          </div>
          <CopyErrorButton text={report.errors.join("\n")} />
        </div>
      )}
      {report.warnings.map((warning) => (
        <p key={warning} className="text-[10px] leading-relaxed text-[#ffcf8a]">
          {warning}
        </p>
      ))}
      <Row label="Package SHA-256" value={shortHash(report.packageSha256)} mono />
      <Row label="Signature" value={report.signature?.keyId ?? "Unsigned"} mono />
      <Row label="Compatibility" value={report.compatibility ?? "—"} />
      {report.dependencyIssues.map((issue) => (
        <p key={issue} className="text-[10px] leading-relaxed text-[#ffcf8a]">
          {issue}
        </p>
      ))}
    </div>
  );
}

function NativeReport({ report }: { report: NativePreflightReport }) {
  return (
    <div className="mt-2.5 space-y-1.5 rounded-[9px] border border-[var(--line)] bg-black/15 p-2.5">
      <Row label="Runtime available" value={report.runtimeAvailable ? "Yes" : "No"} />
      <Row label="Ready for injection" value={report.readyForInjection ? "Yes" : "No"} />
      {report.moduleArchitecture && <Row label="Module" value={report.moduleArchitecture} />}
      {report.targets.map((target) => (
        <Row
          key={target.executable}
          label={target.executable}
          value={
            target.allowed
              ? target.runningPid
                ? `PID ${target.runningPid}`
                : "Not running"
              : target.reason || "Blocked"
          }
        />
      ))}
      {report.blockers.map((blocker) => (
        <p key={blocker} className="text-[9.5px] leading-relaxed text-[#ffb4b4]">
          {blocker}
        </p>
      ))}
      {report.warnings.map((warning) => (
        <p key={warning} className="text-[9.5px] leading-relaxed text-[#ffcf8a]">
          {warning}
        </p>
      ))}
    </div>
  );
}

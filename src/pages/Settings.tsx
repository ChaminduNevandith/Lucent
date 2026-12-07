import { useEffect, useState } from "react";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import {
  AlarmClock,
  BatteryCharging,
  CircleHelp,
  Cpu,
  FolderOpen,
  Gauge,
  Info,
  LogOut,
  Monitor,
  Power,
  RefreshCw,
  BriefcaseBusiness,
  Gamepad2,
  Shield,
  Sparkles,
  Zap,
} from "lucide-react";
import type { PerformanceMode } from "../types";
import { useConfig, useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { useAppInfo } from "../hooks/useSystem";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import { Button } from "../components/ui/Button";
import { CopyErrorButton } from "../components/ui/CopyErrorButton";
import { Panel, SectionHeader } from "../components/ui/Panel";
import { SettingRow } from "../components/ui/Field";
import { Toggle } from "../components/ui/Toggle";
import { Modal } from "../components/ui/Modal";
import { cn } from "../lib/utils";

const profiles: {
  key: PerformanceMode;
  name: string;
  icon: typeof Gauge;
  description: string;
  points: string[];
}[] = [
  {
    key: "performance",
    name: "Performance",
    icon: Zap,
    description: "Least motion, longest sampling interval, minimal effects.",
    points: ["2.5s telemetry", "Motion disabled", "Blur capped"],
  },
  {
    key: "balanced",
    name: "Balanced",
    icon: Gauge,
    description: "Native 1s telemetry with restrained transitions.",
    points: ["1s telemetry", "Subtle motion", "Normal effects"],
  },
  {
    key: "visual",
    name: "Visual",
    icon: Sparkles,
    description: "Full transitions and the richest surface treatment.",
    points: ["1s telemetry", "Full motion", "Richer glass"],
  },
  {
    key: "work",
    name: "Work",
    icon: BriefcaseBusiness,
    description: "Quiet focus mode with longer sampling and restrained effects.",
    points: ["2s telemetry", "Reduced motion", "Low interruptions"],
  },
  {
    key: "gaming",
    name: "Gaming",
    icon: Gamepad2,
    description: "Lowest desktop overhead for games and full-screen workloads.",
    points: ["5s telemetry", "Minimal chrome", "Low background cost"],
  },
];

export function SettingsPage() {
  const config = useConfig();
  const update = useConfigStore((s) => s.update);
  const replace = useConfigStore((s) => s.replace);
  const reset = useConfigStore((s) => s.reset);
  const commitNow = useConfigStore((s) => s.commitNow);
  const toast = useUiStore((s) => s.toast);
  const { info, error: appInfoError } = useAppInfo();
  const [autostart, setAutostart] = useState(config.settings.startWithWindows);
  const [resetOpen, setResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [availableUpdate, setAvailableUpdate] =
    useState<Awaited<ReturnType<typeof check>>>(null);
  const [updateStatus, setUpdateStatus] = useState("Check for a newer Lucent release.");
  const [updateBusy, setUpdateBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    void commands
      .getAutostart()
      .then((value) => {
        setAutostart(value);
        update((draft) => { draft.settings.startWithWindows = value; });
      })
      .catch((error) => toast("Could not read startup setting", errorMessage(error), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleAutostart = async (value: boolean) => {
    setBusy(true);
    try {
      const actual = await commands.setAutostart(value);
      setAutostart(actual);
      update((draft) => { draft.settings.startWithWindows = actual; });
      toast(
        actual ? "Starts with Windows" : "Startup entry removed",
        actual ? "Lucent will start quietly. Startup is registered in HKCU\\…\\Run." : "Windows will no longer launch Lucent.",
        "success",
      );
    } catch (error) {
      toast("Could not update startup", errorMessage(error), "error");
      setAutostart(!value);
    } finally {
      setBusy(false);
    }
  };

  const setProfile = async (mode: PerformanceMode) => {
    try {
      const next = await commands.setPerformanceMode(mode);
      replace(next);
      toast(`${profiles.find((p) => p.key === mode)?.name} profile active`, "Sampling and motion settings were applied to all windows.", "success");
    } catch (error) {
      toast("Could not change profile", errorMessage(error), "error");
    }
  };

  const doReset = async () => {
    setBusy(true);
    try {
      await reset();
      setResetOpen(false);
      toast(
        "Lucent reset",
        isTauri()
          ? "Configuration restored to defaults. Widget windows were rebuilt."
          : "Configuration restored to defaults in this preview.",
        "success",
      );
    } catch (error) {
      toast("Reset failed", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const quit = async () => {
    try {
      await commitNow();
      await commands.quit();
    } catch (error) {
      toast("Could not save before quitting", errorMessage(error), "error");
    }
  };

  const checkForUpdates = async () => {
    if (!isTauri()) {
      setUpdateStatus("Update checks are available in the installed desktop app.");
      return;
    }
    setUpdateBusy(true);
    setAvailableUpdate(null);
    setUpdateStatus("Checking for updates…");
    try {
      const next = await check();
      setAvailableUpdate(next);
      setUpdateStatus(next ? `Version ${next.version} is available.` : "Lucent is up to date.");
    } catch (error) {
      const message = errorMessage(error);
      setUpdateStatus(`Update check failed: ${message}`);
      toast("Could not check for updates", message, "error");
    } finally {
      setUpdateBusy(false);
    }
  };

  const installUpdate = async () => {
    if (!availableUpdate) return;
    setUpdateBusy(true);
    setUpdateStatus(`Downloading version ${availableUpdate.version}…`);
    try {
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === "Finished") {
          setUpdateStatus("Update downloaded. Restarting Lucent…");
        }
      });
      await relaunch();
    } catch (error) {
      const message = errorMessage(error);
      setUpdateStatus(`Update installation failed: ${message}`);
      toast("Could not install update", message, "error");
      setUpdateBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        eyebrow="Application"
        title="System integration"
        description="Everything is local. Lucent registers one startup entry, one tray icon and one background runtime — never one process per widget."
      />

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 space-y-4 xl:col-span-8">
          <Panel className="p-5">
            <SectionHeader eyebrow="Startup" title="Launch and lifecycle" />
            <div className="mt-3">
              <SettingRow
                icon={<Power size={14} />}
                title="Start with Windows"
                description="Writes a single HKCU Run entry pointing to this executable."
                control={
                  <Toggle
                    checked={autostart}
                    disabled={busy}
                    onChange={(v) => void toggleAutostart(v)}
                    label="Start with Windows"
                  />
                }
              />
              <SettingRow
                icon={<AlarmClock size={14} />}
                title="Start minimized"
                description="Launch into the tray without opening the control center."
                control={
                  <Toggle
                    checked={config.settings.startMinimized}
                    onChange={(v) => update((draft) => { draft.settings.startMinimized = v; })}
                    label="Start minimized"
                  />
                }
              />
              <SettingRow
                icon={<Shield size={14} />}
                title="Run in background"
                description="Closing the control center hides it instead of stopping widgets."
                control={
                  <Toggle
                    checked={config.settings.runInBackground}
                    onChange={(v) => update((draft) => { draft.settings.runInBackground = v; })}
                    label="Run in background"
                  />
                }
              />
              <SettingRow
                icon={<Monitor size={14} />}
                title="Show tray icon"
                description="Open Lucent, toggle widgets or quit from the notification area."
                control={
                  <Toggle
                    checked={config.settings.showTrayIcon}
                    onChange={(v) => update((draft) => { draft.settings.showTrayIcon = v; })}
                    label="Tray icon"
                  />
                }
              />
              <SettingRow
                icon={<CircleHelp size={14} />}
                title="Confirm before quitting"
                description="Ask before ending the background runtime from the tray."
                control={
                  <Toggle
                    checked={config.settings.confirmQuit}
                    onChange={(v) => update((draft) => { draft.settings.confirmQuit = v; })}
                    label="Confirm quit"
                  />
                }
              />
            </div>
          </Panel>

          <Panel className="p-5">
            <SectionHeader
              eyebrow="Performance"
              title="Runtime profile"
              description="Profiles tune sampling cadence and animation cost, not just visuals."
            />
            <div className="mt-4 grid gap-2.5 md:grid-cols-3">
              {profiles.map((profile) => {
                const active = config.settings.performanceMode === profile.key;
                return (
                  <button
                    key={profile.key}
                    onClick={() => void setProfile(profile.key)}
                    className={cn(
                      "rounded-xl border p-4 text-left transition-all",
                      active
                        ? "border-accent/40 bg-accent/[0.05] ring-1 ring-accent/15"
                        : "border-[var(--line)] hover:border-white/20 hover:bg-white/[0.025]",
                    )}
                  >
                    <div className={cn("flex h-8 w-8 items-center justify-center rounded-lg border", active ? "border-accent/25 bg-accent/10 text-accent" : "border-[var(--line)] text-[var(--text-secondary)]")}>
                      <profile.icon size={14} />
                    </div>
                    <p className="mt-3 flex items-center gap-1.5 text-[12px] font-medium">
                      {profile.name}
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                    </p>
                    <p className="mt-1 text-[10px] leading-relaxed text-muted">{profile.description}</p>
                    <ul className="mt-2.5 space-y-1">
                      {profile.points.map((point) => (
                        <li key={point} className="flex items-center gap-1.5 text-[9px] text-faint">
                          <span className="h-[3px] w-[3px] rounded-full bg-accent/60" /> {point}
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
            <div className="mt-4">
              <SettingRow
                icon={<BatteryCharging size={14} />}
                title="Battery-friendly mode"
                description="Stretches the shared sampling interval and pauses cosmetic motion while on battery."
                control={
                  <Toggle
                    checked={config.settings.batteryFriendly}
                    onChange={(v) => update((draft) => { draft.settings.batteryFriendly = v; })}
                    label="Battery friendly"
                  />
                }
              />
              <SettingRow
                icon={<Sparkles size={14} />}
                title="Interface motion"
                description="Controls Lucent's dock, loading and window animations."
                control={
                  <Toggle
                    checked={config.settings.animations}
                    onChange={(v) => update((draft) => { draft.settings.animations = v; })}
                    label="Animations"
                  />
                }
              />
              <SettingRow
                icon={<Monitor size={14} />}
                title="macOS-style desktop dock"
                description="Show an animated Lucent dock above the Windows taskbar. Pin apps in the Launcher widget."
                control={
                  <Toggle
                    checked={config.settings.dockEnabled}
                    onChange={(v) => update((draft) => { draft.settings.dockEnabled = v; })}
                    label="Desktop dock"
                  />
                }
              />
            </div>
          </Panel>

          <Panel className="p-5">
            <SectionHeader eyebrow="Data" title="Local configuration" />
            <div className="mt-3">
              {appInfoError && (
                <div role="status" className="mb-2 flex items-start gap-2 text-[10px] text-[#ffb4b4]">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                    Could not load application details: {appInfoError}
                  </p>
                  <CopyErrorButton
                    text={`Could not load application details: ${appInfoError}`}
                  />
                </div>
              )}
              <SettingRow
                icon={<FolderOpen size={14} />}
                title="Configuration file"
                description={info?.configPath ?? "Resolving application data directory…"}
                control={<span className="chip">JSON</span>}
              />
              <SettingRow
                icon={<FolderOpen size={14} />}
                title="Diagnostic log"
                description={info?.logPath ?? "log file path"}
                control={<span className="chip">append-only</span>}
              />
              <SettingRow
                icon={<RefreshCw size={14} />}
                title="Reset everything"
                description="Restores default theme, widget geometry and settings. Layout profiles are removed."
                control={
                  <Button variant="danger" size="sm" onClick={() => setResetOpen(true)} disabled={busy}>
                    Reset
                  </Button>
                }
              />
            </div>
          </Panel>
        </div>

        <div className="col-span-12 space-y-4 xl:col-span-4">
          <Panel className="p-5">
            <SectionHeader
              eyebrow="Updates"
              title="Software updates"
              description="Check for a signed Lucent release and install it when you’re ready."
            />
            <p role="status" className="mt-3 text-[10px] leading-relaxed text-muted">
              {updateStatus}
            </p>
            {availableUpdate?.body && (
              <p className="mt-2 whitespace-pre-wrap text-[10px] leading-relaxed text-faint">
                {availableUpdate.body}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => void checkForUpdates()}
                disabled={updateBusy || !isTauri()}
              >
                <RefreshCw size={12} className={updateBusy ? "animate-spin" : undefined} />
                Check for updates
              </Button>
              {availableUpdate && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void installUpdate()}
                  disabled={updateBusy}
                >
                  <RefreshCw size={12} />
                  Install and restart
                </Button>
              )}
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/20 bg-accent/[0.06] text-accent">
                <Info size={14} />
              </span>
              <div>
                <p className="text-[11.5px] font-medium">Lucent</p>
                <p className="text-[9.5px] text-faint">v{info?.version ?? "0.1.0"} · Tauri 2 · Rust</p>
              </div>
            </div>
            <div className="mt-4 space-y-2 text-[10.5px]">
              <Row label="Runtime" value="WebView2 · native" />
              <Row label="Backend" value="Rust · single process" />
              <Row label="Storage" value="Local JSON" />
              <Row label="Telemetry" value="No cloud" />
              <Row label="Build" value={info?.build ?? "release"} />
            </div>
            <Button variant="ghost" size="sm" className="mt-4 w-full justify-start text-[#ffb4b4]/80 hover:text-[#ffb4b4]" onClick={() => void quit()}>
              <LogOut size={12} /> Quit Lucent
            </Button>
          </Panel>

          <Panel className="p-5">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              <Cpu size={11} /> Engineering notes
            </p>
            <div className="mt-3 space-y-3 text-[10px] leading-relaxed text-muted">
              <p>
                <span className="font-medium text-[var(--text-primary)]">Desktop layering.</span>{" "}
                Widgets use an ownerless, no-activate tool window re-sent to the bottom of the z-order on
                foreground changes. Live wallpapers attach behind desktop icons and are monitored for
                Explorer restarts so Lucent can reattach the wallpaper surface.
              </p>
              <p>
                <span className="font-medium text-[var(--text-primary)]">Hardware sensors.</span> CPU
                temperature depends on ACPI thermal zones and is often absent on desktops. GPU load uses
                PDH engine counters. Unsupported readings are shown as “not exposed”, never fabricated.
              </p>
              <p>
                <span className="font-medium text-[var(--text-primary)]">Taskbar.</span> Lucent does not
                replace Explorer or the taskbar in this release. Widgets coexist with the shell.
              </p>
            </div>
          </Panel>
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset Lucent?"
        description="This removes saved layouts, custom themes, pinned apps and widget geometry, then rebuilds widget windows with defaults."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={() => void doReset()} disabled={busy}>
              Reset everything
            </Button>
          </>
        }
      >
        <div className="rounded-xl border border-[#ff8a8a]/20 bg-[#ff8a8a]/[0.04] p-3.5 text-[11px] leading-relaxed text-[#ffb4b4]/80">
          Windows startup registration is also removed. This action cannot be undone.
        </div>
      </Modal>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-[var(--line)] pb-1.5 last:border-0 last:pb-0">
      <span className="text-faint">{label}</span>
      <span className="truncate pl-3 text-right text-[var(--text-secondary)]">{value}</span>
    </div>
  );
}

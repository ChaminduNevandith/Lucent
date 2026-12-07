/**
 * Built-in Windows customization page.
 *
 * These are first-party, reversible per-user controls for the taskbar, Start
 * menu and visual effects. They are separate from Marketplace plugins: plugin
 * packages cannot drive this page or call arbitrary Tauri commands, and may
 * only apply their own allowlisted HKCU `effects` through the Rust host.
 *
 * The taskbar/Start controls are read from and written to the real Windows
 * settings, so the UI reflects the current system state. A few changes need an
 * Explorer restart, which is offered as an explicit confirmation.
 */
import { useEffect, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  Eye,
  LayoutGrid,
  ListChecks,
  MessageSquare,
  Moon,
  PanelTop,
  RotateCcw,
  Search,
  Sparkles,
  SquareStack,
} from "lucide-react";
import type { TaskbarAlignment, TaskbarSearchMode, WindowsCustomization } from "../types";
import { useUiStore } from "../stores/ui";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import { Button } from "../components/ui/Button";
import { Panel, SectionHeader } from "../components/ui/Panel";
import { Select, SettingRow } from "../components/ui/Field";
import { Toggle } from "../components/ui/Toggle";
import { Modal } from "../components/ui/Modal";
import { cn } from "../lib/utils";

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-lg border border-[var(--line)] bg-black/10 p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-[6px] px-3 text-[11px] transition-colors",
            value === option.value
              ? "bg-white/[0.09] text-[var(--text-primary)]"
              : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]",
          )}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function WindowsPage() {
  const toast = useUiStore((s) => s.toast);
  const [settings, setSettings] = useState<WindowsCustomization | null>(null);
  const [initial, setInitial] = useState<WindowsCustomization | null>(null);
  const [restartOpen, setRestartOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    void commands
      .getWindowsCustomization()
      .then((value) => {
        if (cancelled) return;
        setSettings(value);
        setInitial(value);
      })
      .catch((error) =>
        toast("Could not read Windows settings", errorMessage(error), "error"),
      );
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const apply = async (next: WindowsCustomization) => {
    const previous = settings;
    setSettings(next);
    try {
      const result = await commands.applyWindowsCustomization(next);
      setSettings(result.settings);
      if (result.errors.length > 0) {
        toast(
          "Some changes were blocked by Windows",
          result.errors.join(" "),
          "default",
        );
      }
    } catch (error) {
      setSettings(previous);
      toast("Could not apply Windows setting", errorMessage(error), "error");
    }
  };

  const update = (patch: Partial<WindowsCustomization>) => {
    if (!settings) return;
    void apply({ ...settings, ...patch });
  };

  const restartExplorer = async () => {
    setBusy(true);
    try {
      await commands.restartExplorer();
      setRestartOpen(false);
      toast(
        "Explorer restarting",
        "The taskbar is coming back. Lucent will reattach your desktop surfaces automatically.",
        "success",
      );
    } catch (error) {
      toast("Could not restart Explorer", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!isTauri()) {
    return (
      <div className="space-y-5">
        <SectionHeader
          eyebrow="Windows shell"
          title="Windows customization"
          description="Taskbar, effects and Start tweaks are available in the Lucent desktop app."
        />
        <Panel className="p-6 text-[12.5px] text-muted">
          Open Lucent as a desktop app to customize Windows.
        </Panel>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="space-y-5">
        <SectionHeader
          eyebrow="Windows shell"
          title="Windows customization"
          description="Reading your current Windows settings…"
        />
        <Panel className="p-6 text-[12.5px] text-muted">Loading Windows settings…</Panel>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Windows shell"
        title="Make Windows yours"
        description="These are reversible per-user tweaks. Lucent reads the real system state, so the controls always match Windows."
        action={
          <Button variant="outline" size="sm" onClick={() => setRestartOpen(true)}>
            <RotateCcw size={12} /> Restart Explorer
          </Button>
        }
      />

      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-5 xl:col-span-7">
          <Panel className="p-5">
            <div className="mb-1 flex items-center gap-2">
              <PanelTop size={14} className="text-accent" />
              <h3 className="font-display text-[15px] font-medium">Taskbar</h3>
            </div>
            <p className="mb-2 text-[11.5px] text-muted">
              Layout and buttons for the real Windows 11 taskbar.
            </p>
            <SettingRow
              title="Alignment"
              description="Center keeps the Windows 11 default; left is the classic layout."
              control={
                <Segmented<TaskbarAlignment>
                  label="Taskbar alignment"
                  value={settings.taskbarAlignment}
                  onChange={(value) => update({ taskbarAlignment: value })}
                  options={[
                    { value: "left", label: "Left", icon: <AlignLeft size={11} /> },
                    { value: "center", label: "Center", icon: <AlignCenter size={11} /> },
                  ]}
                />
              }
            />
            <SettingRow
              title="Auto-hide"
              description="Hide the taskbar until you move the pointer to the screen edge."
              control={
                <Toggle
                  label="Auto-hide taskbar"
                  checked={settings.taskbarAutoHide}
                  onChange={(value) => update({ taskbarAutoHide: value })}
                />
              }
            />
            <SettingRow
              title="Search"
              description="Choose how much of the search box appears on the taskbar."
              control={
                <Select
                  aria-label="Taskbar search style"
                  className="w-[132px]"
                  value={settings.taskbarSearch}
                  onChange={(event) =>
                    update({ taskbarSearch: event.target.value as TaskbarSearchMode })
                  }
                >
                  <option value="hidden">Hidden</option>
                  <option value="icon">Icon only</option>
                  <option value="box">Search box</option>
                </Select>
              }
            />
            <SettingRow
              title="Widgets button"
              description="Show the weather and news widgets button."
              control={
                <Toggle
                  label="Widgets button"
                  checked={settings.taskbarWidgets}
                  onChange={(value) => update({ taskbarWidgets: value })}
                />
              }
            />
            <SettingRow
              title="Chat button"
              description="Show the Microsoft Teams chat button."
              control={
                <Toggle
                  label="Chat button"
                  checked={settings.taskbarChat}
                  onChange={(value) => update({ taskbarChat: value })}
                />
              }
            />
            <SettingRow
              title="Task view"
              description="Show the task view button next to search."
              control={
                <Toggle
                  label="Task view button"
                  checked={settings.taskbarTaskView}
                  onChange={(value) => update({ taskbarTaskView: value })}
                />
              }
            />
          </Panel>

          <Panel className="p-5">
            <div className="mb-1 flex items-center gap-2">
              <LayoutGrid size={14} className="text-accent" />
              <h3 className="font-display text-[15px] font-medium">Start menu</h3>
            </div>
            <p className="mb-2 text-[11.5px] text-muted">
              Trim the suggestions Windows adds to Start.
            </p>
            <SettingRow
              title="Recommendations"
              description="Show recommended files and apps in the Start menu."
              control={
                <Toggle
                  label="Start recommendations"
                  checked={settings.startRecommendations}
                  onChange={(value) => update({ startRecommendations: value })}
                />
              }
            />
            <SettingRow
              title="Recently added apps"
              description="Show apps that were installed recently."
              control={
                <Toggle
                  label="Recently added apps"
                  checked={settings.startRecentApps}
                  onChange={(value) => update({ startRecentApps: value })}
                />
              }
            />
          </Panel>
        </div>

        <div className="col-span-12 space-y-5 xl:col-span-5">
          <Panel className="p-5">
            <div className="mb-1 flex items-center gap-2">
              <Sparkles size={14} className="text-accent" />
              <h3 className="font-display text-[15px] font-medium">System effects</h3>
            </div>
            <p className="mb-2 text-[11.5px] text-muted">
              The same switches as Windows Settings, without the digging.
            </p>
            <SettingRow
              icon={<Eye size={14} />}
              title="Transparency"
              description="Acrylic and translucent surfaces across Windows."
              control={
                <Toggle
                  label="Transparency effects"
                  checked={settings.transparency}
                  onChange={(value) => update({ transparency: value })}
                />
              }
            />
            <SettingRow
              icon={<Sparkles size={14} />}
              title="Animations"
              description="Window, taskbar and menu motion. Turn off for maximum speed."
              control={
                <Toggle
                  label="Windows animations"
                  checked={settings.animations}
                  onChange={(value) => update({ animations: value })}
                />
              }
            />
            <SettingRow
              icon={<Moon size={14} />}
              title="Dark mode"
              description="Applies to Windows apps and the system shell together."
              control={
                <Toggle
                  label="Dark mode"
                  checked={settings.darkMode}
                  onChange={(value) => update({ darkMode: value })}
                />
              }
            />
          </Panel>

          <Panel className="p-5">
            <div className="mb-1 flex items-center gap-2">
              <ListChecks size={14} className="text-accent" />
              <h3 className="font-display text-[15px] font-medium">Live preview</h3>
            </div>
            <div className="mt-3 space-y-2">
              <PreviewRow icon={<Search size={12} />} label="Search" value={settings.taskbarSearch} />
              <PreviewRow
                icon={<MessageSquare size={12} />}
                label="Chat"
                value={settings.taskbarChat ? "shown" : "hidden"}
              />
              <PreviewRow
                icon={<SquareStack size={12} />}
                label="Task view"
                value={settings.taskbarTaskView ? "shown" : "hidden"}
              />
              <PreviewRow
                icon={<LayoutGrid size={12} />}
                label="Widgets"
                value={settings.taskbarWidgets ? "shown" : "hidden"}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={!initial}
                onClick={() => initial && void apply(initial)}
              >
                <RotateCcw size={12} /> Revert this session
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setRestartOpen(true)}>
                Apply with Explorer restart
              </Button>
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-faint">
              Most changes apply immediately. Auto-hide and a few taskbar buttons need an
              Explorer restart, which also rebuilds Lucent's desktop windows.
            </p>
          </Panel>
        </div>
      </div>

      <Modal
        open={restartOpen}
        onClose={() => setRestartOpen(false)}
        title="Restart Windows Explorer?"
        description="The taskbar and desktop will disappear for a moment. Lucent reattaches widgets and the live wallpaper automatically when the shell returns."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setRestartOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void restartExplorer()}>
              <RotateCcw size={12} /> Restart Explorer
            </Button>
          </>
        }
      >
        <p className="text-[12px] leading-relaxed text-muted">
          Open apps stay running. Only the shell (taskbar, desktop icons and Start) is restarted.
        </p>
      </Modal>
    </div>
  );
}

function PreviewRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-white/[0.025] px-3 py-2">
      <span className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
        <span className="text-[var(--text-tertiary)]">{icon}</span>
        {label}
      </span>
      <span className="text-[11px] capitalize text-[var(--text-tertiary)]">{value}</span>
    </div>
  );
}

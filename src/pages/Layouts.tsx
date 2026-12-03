import { useState } from "react";
import {
  Check,
  Clock,
  LayoutTemplate,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { useConfig, useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { useMonitors } from "../hooks/useSystem";
import { commands, errorMessage } from "../lib/tauri";
import { Button, IconButton } from "../components/ui/Button";
import { Panel, SectionHeader, EmptyState } from "../components/ui/Panel";
import { Modal } from "../components/ui/Modal";
import { Field, TextInput } from "../components/ui/Field";
import { DesktopPreview } from "../components/dashboard/DesktopPreview";
import { cn } from "../lib/utils";

export function LayoutsPage() {
  const config = useConfig();
  const replace = useConfigStore((s) => s.replace);
  const openDrawer = useUiStore((s) => s.openWidgetDrawer);
  const toast = useUiStore((s) => s.toast);
  const monitors = useMonitors();
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const next = await commands.saveLayout(name.trim());
      replace(next);
      setSaveOpen(false);
      setName("");
      toast("Layout saved", "Widget positions, sizes and monitors are captured.", "success");
    } catch (error) {
      toast("Could not save layout", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const load = async (id: string, label: string) => {
    setBusy(true);
    try {
      const next = await commands.loadLayout(id);
      replace(next);
      toast(`${label} loaded`, "Desktop windows were restored to the saved arrangement.", "success");
    } catch (error) {
      toast("Could not load layout", errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string, label: string) => {
    if (!window.confirm(`Delete the “${label}” layout?`)) return;
    try {
      const next = await commands.deleteLayout(id);
      replace(next);
      toast(`${label} deleted`, "Your active desktop arrangement was kept.");
    } catch (error) {
      toast("Could not delete layout", errorMessage(error), "error");
    }
  };

  const rename = async (id: string, currentName: string) => {
    const nextName = window.prompt("Rename layout", currentName)?.trim();
    if (!nextName || nextName === currentName) return;
    try {
      const next = await commands.renameLayout(id, nextName);
      replace(next);
      toast("Layout renamed", `Saved layout is now named “${nextName}”.`, "success");
    } catch (error) {
      toast("Could not rename layout", errorMessage(error), "error");
    }
  };

  const updateGeometry = async (id: string, label: string) => {
    try {
      const next = await commands.updateLayout(id, config.widgets);
      replace(next);
      toast(`${label} updated`, "Widget positions and sizes were copied into this layout.", "success");
    } catch (error) {
      toast("Could not update layout", errorMessage(error), "error");
    }
  };

  const reset = async () => {
    if (!window.confirm("Reset the current desktop arrangement to default widget positions?")) return;
    try {
      const next = await commands.resetLayout();
      replace(next);
      toast("Arrangement reset", "Widgets returned to their default monitor-relative positions.", "success");
    } catch (error) {
      toast("Could not reset layout", errorMessage(error), "error");
    }
  };

  const active = config.layouts.find((l) => l.id === config.activeLayout);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <SectionHeader
          eyebrow="Workspaces"
          title="Arrange once, return always"
          description="Layouts capture widget geometry per display. Loading a layout moves real windows — it does not simulate a preview."
        />
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="md" onClick={() => void reset()}>
            <RefreshCw size={13} /> Reset positions
          </Button>
          <Button variant="primary" size="md" onClick={() => setSaveOpen(true)}>
            <Save size={14} /> Save current layout
          </Button>
        </div>
      </div>

      <Panel className="p-5">
        <SectionHeader
          eyebrow="Displays"
          title="Monitor map"
          description="Widget coordinates are stored relative to the monitor origin and re-scaled for its DPI."
        />
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {monitors.map((monitor) => (
            <div
              key={monitor.index}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3.5",
                monitor.isPrimary ? "border-accent/20 bg-accent/[0.03]" : "border-[var(--line)] bg-white/[0.015]",
              )}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line)] bg-white/[0.03]">
                <Monitor size={16} className={monitor.isPrimary ? "text-accent/80" : "text-[var(--text-secondary)]"} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[11.5px] font-medium">{monitor.name || `Display ${monitor.index + 1}`}</p>
                  {monitor.isPrimary && (
                    <span className="rounded-full border border-accent/20 px-1.5 py-0.5 text-[8px] uppercase tracking-wide text-accent/80">primary</span>
                  )}
                </div>
                <p className="mt-0.5 text-[9.5px] tabular text-faint">
                  {monitor.width} × {monitor.height} · {Math.round(monitor.scaleFactor * 100)}% · origin {monitor.x},{monitor.y}
                </p>
              </div>
            </div>
          ))}
          {monitors.length === 0 && (
            <p className="text-[11px] text-faint">Display information will appear once the native backend responds.</p>
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-12 gap-4">
        <Panel className="col-span-12 p-5 lg:col-span-5">
          <SectionHeader eyebrow="Current" title="Working composition" />
          <div className="mt-4">
            <DesktopPreview widgets={config.widgets} monitors={monitors} onSelect={openDrawer} />
          </div>
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-[var(--line)] px-3 py-2 text-[10.5px]">
              <span className="text-muted">Active profile</span>
              <span className="font-medium">{active?.name ?? "Unsaved"}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[var(--line)] px-3 py-2 text-[10.5px]">
              <span className="text-muted">Visible surfaces</span>
              <span className="tabular font-medium">{config.widgets.filter((w) => w.enabled).length}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[var(--line)] px-3 py-2 text-[10.5px]">
              <span className="text-muted">Saved layouts</span>
              <span className="tabular font-medium">{config.layouts.length}</span>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 p-5 lg:col-span-7">
          <SectionHeader
            eyebrow="Profiles"
            title="Saved layouts"
            action={
              <Button variant="ghost" size="sm" onClick={() => setSaveOpen(true)}>
                <Plus size={12} /> New
              </Button>
            }
          />
          {config.layouts.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<LayoutTemplate size={17} />}
                title="No layouts yet"
                description="Compose a desktop you like, then save it as a profile. Lucent restores exact window bounds after restart."
                action={<Button variant="secondary" size="sm" onClick={() => setSaveOpen(true)}><Save size={12} /> Save your first layout</Button>}
              />
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {config.layouts.map((layout) => (
                <div
                  key={layout.id}
                  className={cn(
                    "group flex items-center gap-4 rounded-xl border p-3 transition-colors",
                    config.activeLayout === layout.id
                      ? "border-accent/25 bg-accent/[0.035]"
                      : "border-[var(--line)] bg-white/[0.012] hover:bg-white/[0.03]",
                  )}
                >
                  <div className="hidden w-24 shrink-0 sm:block">
                    <DesktopPreview widgets={layout.widgets} monitors={monitors} showLabels={false} className="rounded-lg" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[12px] font-medium">{layout.name}</p>
                      {config.activeLayout === layout.id && (
                        <span className="flex items-center gap-0.5 rounded-full border border-accent/20 px-1.5 py-0.5 text-[8px] uppercase tracking-wide text-accent/80">
                          <Check size={8} /> active
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 flex items-center gap-2 text-[9.5px] text-faint">
                      <span>{layout.widgets.filter((w) => w.enabled).length} surfaces</span>
                      <span>·</span>
                      <span className="flex items-center gap-1"><Clock size={9} /> {formatDate(layout.createdAt)}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant={config.activeLayout === layout.id ? "outline" : "secondary"}
                      size="sm"
                      disabled={busy}
                      onClick={() => void load(layout.id, layout.name)}
                    >
                      Load
                    </Button>
                    <IconButton
                      onClick={() => void updateGeometry(layout.id, layout.name)}
                      aria-label={`Update ${layout.name} geometry`}
                      className="h-7 w-7"
                      title="Update from current widget geometry"
                    >
                      <Save size={12} />
                    </IconButton>
                    <IconButton
                      onClick={() => void rename(layout.id, layout.name)}
                      aria-label={`Rename ${layout.name}`}
                      className="h-7 w-7"
                    >
                      <Check size={12} />
                    </IconButton>
                    <IconButton onClick={() => void remove(layout.id, layout.name)} aria-label={`Delete ${layout.name}`} className="h-7 w-7 hover:text-[#ffb4b4]">
                      <Trash2 size={12} />
                    </IconButton>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 text-[9.5px] leading-relaxed text-faint">
            Loading a layout applies each widget's monitor, position, size and enabled state. If a
            monitor was disconnected, its widgets remain saved but are skipped until it returns.
          </p>
        </Panel>
      </div>

      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save current layout"
        description="Captures all widget bounds and visibility, including disabled surfaces."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setSaveOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={() => void save()} disabled={!name.trim() || busy}>
              <Save size={12} /> Save layout
            </Button>
          </>
        }
      >
        <Field label="Layout name">
          <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Focus · dual monitor" maxLength={40} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} />
        </Field>
        <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--line)] p-3 text-[10.5px] text-muted">
          <span>{config.widgets.filter((w) => w.enabled).length} visible surfaces</span>
          <span>{monitors.length || 1} displays</span>
        </div>
      </Modal>
    </div>
  );
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

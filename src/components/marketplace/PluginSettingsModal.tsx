import { useEffect, useMemo, useState } from "react";
import {
  Clock3,
  RotateCcw,
  Settings2,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import type { InstalledPluginView, PluginConfigField } from "../../types";
import { Button } from "../ui/Button";
import { Field, Select, TextInput } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { Toggle } from "../ui/Toggle";
import { formatDateTime } from "../../lib/pluginUi";
import { cn } from "../../lib/utils";

interface PluginSettingsModalProps {
  open: boolean;
  onClose: () => void;
  installed: InstalledPluginView;
  previewMode: boolean;
  busyKey: string | null;
  onSave: (id: string, settings: Record<string, unknown>) => void;
  onRollback: (id: string, snapshotId: string) => void;
}

export function PluginSettingsModal({
  open,
  onClose,
  installed,
  previewMode,
  busyKey,
  onSave,
  onRollback,
}: PluginSettingsModalProps) {
  const config = installed.manifest.config ?? [];
  const original = useMemo(
    () =>
      Object.fromEntries(
        config.map((field) => [
          field.key,
          installed.settings[field.key] ?? field.default,
        ]),
      ) as Record<string, unknown>,
    [config, installed.settings],
  );
  const [draft, setDraft] = useState<Record<string, unknown>>(original);

  useEffect(() => {
    if (!open) return;
    setDraft(original);
  }, [open, installed.manifest.id, installed.updatedAt, original]);

  useEffect(() => {
    if (open) return;
    setDraft(original);
  }, [open, original]);

  const changed = config.some(
    (field) => JSON.stringify(draft[field.key]) !== JSON.stringify(original[field.key]),
  );
  const busy = busyKey !== null;
  const isNative = installed.manifest.type === "native";

  const setValue = (key: string, value: unknown) =>
    setDraft((previous) => ({ ...previous, [key]: value }));

  const snapshots = [...installed.snapshots].sort((a, b) => {
    const left = new Date(a.createdAt).getTime();
    const right = new Date(b.createdAt).getTime();
    return right - left;
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`${installed.manifest.name} settings`}
      description="Configuration is stored locally and validated against the manifest schema before it is saved."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[9.5px] text-faint">
            {previewMode
              ? "Preview only — settings are not saved."
              : "Saving writes a configuration snapshot you can restore."}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onSave(installed.manifest.id, draft)}
              disabled={previewMode || busy || !changed}
            >
              <Settings2 size={13} /> Save changes
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex items-start gap-2 rounded-[12px] border border-[var(--line)] bg-white/[0.02] px-3 py-2.5">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" />
          <p className="text-[10.5px] leading-relaxed text-muted">
            The manifest controls these fields. Values outside the declared type, range or option
            set are rejected by the Rust host, so a bad view cannot smuggle arbitrary settings.
          </p>
        </div>

        {isNative && (
          <div className="flex items-start gap-2 rounded-[12px] border border-[#ffcf8a]/25 bg-[#ffcf8a]/[0.045] px-3 py-2.5 text-[10.5px] leading-relaxed text-[#ffcf8a]">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            <span>
              Native plugin settings are stored for a future runtime. This build cannot load a
              native module, so changes never cause code to run.
            </span>
          </div>
        )}

        <section>
          <h4 className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
            <Settings2 size={12} /> Configuration
          </h4>
          {config.length === 0 ? (
            <p className="rounded-[10px] border border-dashed border-[var(--line)] px-3 py-5 text-center text-[11px] text-muted">
              This plugin does not declare configurable fields.
            </p>
          ) : (
            <div className="space-y-3.5">
              {config.map((field) => (
                <ConfigControl
                  key={field.key}
                  field={field}
                  value={draft[field.key]}
                  onChange={(value) => setValue(field.key, value)}
                />
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h4 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
              <Clock3 size={12} /> Configuration snapshots
            </h4>
            <span className="text-[9.5px] text-faint">{snapshots.length} stored</span>
          </div>
          {snapshots.length === 0 ? (
            <p className="rounded-[10px] border border-dashed border-[var(--line)] px-3 py-4 text-center text-[10.5px] text-muted">
              No snapshots yet. Saving settings or updating the plugin creates one automatically.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)] rounded-[10px] border border-[var(--line)]">
              {snapshots.map((snapshot) => (
                <li key={snapshot.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-[var(--line)] bg-white/[0.035] px-1.5 py-0.5 text-[8.5px] uppercase tracking-[0.1em] text-faint">
                        {snapshot.kind === "settings" ? "settings" : "package"}
                      </span>
                      <span className="text-[10.5px] text-[var(--text-secondary)]">
                        {snapshot.reason}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[9px] text-faint">
                      v{snapshot.version} · {formatDateTime(snapshot.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRollback(installed.manifest.id, snapshot.id)}
                    disabled={previewMode || busy}
                  >
                    <RotateCcw size={12} /> Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
            Restoring a package snapshot reinstalls the earlier payload and disables the plugin if it
            no longer passes validation. Restoring a settings snapshot only rewinds configuration.
          </p>
        </section>
      </div>
    </Modal>
  );
}

function ConfigControl({
  field,
  value,
  onChange,
}: {
  field: PluginConfigField;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (field.type === "boolean") {
    return (
      <div className="flex items-center justify-between gap-4 rounded-[10px] border border-[var(--line)] bg-white/[0.015] px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium">{field.label}</p>
          {field.description && (
            <p className="mt-0.5 text-[10px] leading-relaxed text-faint">{field.description}</p>
          )}
        </div>
        <Toggle
          checked={Boolean(value ?? field.default)}
          onChange={onChange}
          label={field.label}
        />
      </div>
    );
  }

  if (field.type === "select") {
    return (
      <Field label={field.label} hint={field.description ?? undefined}>
        <Select
          aria-label={field.label}
          value={typeof value === "string" ? value : String(field.default ?? "")}
          onChange={(event) => onChange(event.target.value)}
        >
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </Field>
    );
  }

  if (field.type === "number") {
    const numberValue =
      typeof value === "number"
        ? value
        : typeof value === "string" && value !== ""
          ? Number(value)
          : Number(field.default ?? 0);
    return (
      <Field
        label={field.label}
        hint={
          field.min != null && field.max != null ? `${field.min}–${field.max}` : field.description ?? undefined
        }
      >
        <TextInput
          type="number"
          aria-label={field.label}
          min={field.min ?? undefined}
          max={field.max ?? undefined}
          step={field.step ?? undefined}
          value={Number.isFinite(numberValue) ? numberValue : 0}
          onChange={(event) =>
            onChange(event.target.value === "" ? 0 : Number(event.target.value))
          }
        />
      </Field>
    );
  }

  if (field.type === "color") {
    const color = typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)
      ? value
      : typeof field.default === "string"
        ? field.default
        : "#B6F09C";
    return (
      <Field label={field.label} hint={field.description ?? undefined}>
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${field.label} colour`}
            value={color}
            onChange={(event) => onChange(event.target.value)}
            className="focus-ring h-9 w-11 shrink-0 cursor-pointer rounded-[9px] border border-[var(--line)] bg-white/[0.04] p-1"
          />
          <TextInput
            value={color}
            aria-label={`${field.label} hex value`}
            placeholder="#B6F09C"
            onChange={(event) => {
              const next = event.target.value;
              onChange(next);
            }}
          />
        </div>
      </Field>
    );
  }

  if (field.type === "textarea") {
    return (
      <Field label={field.label} hint={field.description ?? undefined}>
        <textarea
          value={typeof value === "string" ? value : ""}
          aria-label={field.label}
          placeholder={field.placeholder ?? undefined}
          onChange={(event) => onChange(event.target.value)}
          className="focus-ring min-h-[84px] w-full resize-y rounded-[9px] border border-[var(--line)] bg-white/[0.04] px-3 py-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors hover:bg-white/[0.06]"
        />
      </Field>
    );
  }

  const textValue = typeof value === "string" ? value : value == null ? "" : String(value);
  return (
    <Field
      label={field.label}
      hint={field.type === "path" ? "Local path" : field.description ?? undefined}
    >
      <TextInput
        value={textValue}
        aria-label={field.label}
        placeholder={field.placeholder ?? (field.type === "path" ? "C:\\path\\to\\folder" : undefined)}
        onChange={(event) => onChange(event.target.value)}
        className={cn(field.type === "path" && "font-mono text-[11px]")}
      />
    </Field>
  );
}

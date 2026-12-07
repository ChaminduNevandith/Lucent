import { useCallback, useEffect, useMemo, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowUp,
  File as FileIcon,
  Folder,
  FolderOpen,
  Home,
  ImagePlus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { FileBrowserDirectory, FileBrowserEntry } from "../types";
import { useConfig, useConfigStore } from "../stores/config";
import { useUiStore } from "../stores/ui";
import { commands, errorMessage, isTauri } from "../lib/tauri";
import { Button } from "../components/ui/Button";
import { EmptyState, Panel, SectionHeader } from "../components/ui/Panel";
import { TextInput } from "../components/ui/Field";
import { cn } from "../lib/utils";

export function FileBrowserPage() {
  const config = useConfig();
  const replace = useConfigStore((state) => state.replace);
  const toast = useUiStore((state) => state.toast);
  const [directory, setDirectory] = useState<FileBrowserDirectory | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openingPath, setOpeningPath] = useState<string | null>(null);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);

  const loadDirectory = useCallback(async (path?: string) => {
    setLoading(true);
    setError(null);
    try {
      const next = await commands.browseDirectory(path);
      setDirectory(next);
      setPathInput(next.path);
      setBackgroundError(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isTauri()) void loadDirectory();
  }, [loadDirectory]);

  const entries = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return directory?.entries ?? [];
    return (directory?.entries ?? []).filter((entry) =>
      entry.name.toLowerCase().includes(search),
    );
  }, [directory, query]);

  const backgroundPath = directory
    ? config.folderBackgrounds[directory.path] ?? null
    : null;
  const backgroundUrl =
    backgroundPath && isTauri() ? convertFileSrc(backgroundPath) : null;

  const chooseBackground = async () => {
    if (!directory) return;
    try {
      const selected = await open({
        title: `Choose a background for ${directory.path}`,
        multiple: false,
        directory: false,
        filters: [
          { name: "Image files", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] },
        ],
      });
      if (typeof selected !== "string") return;
      replace(await commands.setFolderBackground(directory.path, selected));
      setBackgroundError(null);
      toast("Folder background saved", "This background is used for this folder in Lucent.", "success");
    } catch (reason) {
      toast("Could not set folder background", errorMessage(reason), "error");
    }
  };

  const clearBackground = () => {
    if (!directory) return;
    void commands
      .setFolderBackground(directory.path, null)
      .then(replace)
      .then(() => {
        setBackgroundError(null);
        toast("Folder background removed", "The default Lucent background is restored.", "success");
      })
      .catch((reason) => toast("Could not remove folder background", errorMessage(reason), "error"));
  };

  const openEntry = async (entry: FileBrowserEntry) => {
    if (entry.isDirectory) {
      setQuery("");
      await loadDirectory(entry.path);
      return;
    }
    setOpeningPath(entry.path);
    try {
      await commands.openBrowserFile(entry.path);
    } catch (reason) {
      toast("Could not open file", errorMessage(reason), "error");
    } finally {
      setOpeningPath(null);
    }
  };

  if (!isTauri()) {
    return (
      <div className="space-y-5">
        <SectionHeader
          eyebrow="Lucent surfaces"
          title="File Browser"
          description="Browse folders and give them individual backgrounds inside Lucent."
        />
        <Panel className="p-6 text-[12.5px] text-muted">
          Open Lucent as a desktop app to browse local files.
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      <SectionHeader
        eyebrow="Lucent surfaces"
        title="File Browser"
        description="A read-only Lucent view of your files. Folder backgrounds change only here—not in Windows File Explorer."
      />

      <Panel className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadDirectory()}
            disabled={loading}
          >
            <Home size={12} /> Home
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => directory?.parentPath && void loadDirectory(directory.parentPath)}
            disabled={loading || !directory?.parentPath}
          >
            <ArrowUp size={12} /> Up
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => directory && void loadDirectory(directory.path)}
            disabled={loading || !directory}
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : undefined} /> Refresh
          </Button>
          <span className="ml-auto text-[10px] text-faint">
            {directory?.entries.length ?? 0} items
          </span>
        </div>

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void loadDirectory(pathInput);
          }}
        >
          <TextInput
            aria-label="Folder path"
            value={pathInput}
            onChange={(event) => setPathInput(event.target.value)}
            placeholder="Enter a folder path"
            className="min-w-0 flex-1 font-mono text-[11px]"
          />
          <Button variant="primary" size="sm" type="submit" disabled={loading || !pathInput.trim()}>
            Go
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search
              size={12}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <TextInput
              aria-label="Filter files"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter this folder"
              className="pl-8"
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void chooseBackground()}
            disabled={!directory}
          >
            <ImagePlus size={12} /> Choose folder background
          </Button>
          {backgroundPath && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearBackground}
              aria-label="Remove this folder background"
            >
              <X size={12} /> Reset
            </Button>
          )}
        </div>
      </Panel>

      {error && (
        <Panel className="flex items-center justify-between gap-4 border-[#ff8a8a]/20 p-4 text-[11px] text-[#ffb4b4]">
          <span>{error}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadDirectory(pathInput || undefined)}
          >
            Retry
          </Button>
        </Panel>
      )}

      <div className="relative min-h-[420px] overflow-hidden rounded-[16px] border border-[var(--line)] bg-[#0c1012]">
        {backgroundUrl && !backgroundError && (
          <img
            src={backgroundUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => setBackgroundError("The saved background image could not be loaded.")}
          />
        )}
        <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px]" />
        <div className="relative min-h-[420px] p-4">
          {backgroundError && (
            <p className="mb-3 rounded-lg border border-[#ffb36b]/20 bg-black/60 px-3 py-2 text-[10px] text-[#ffd1a3]">
              {backgroundError}
            </p>
          )}
          {loading && !directory ? (
            <div className="flex min-h-[380px] items-center justify-center text-[11px] text-white/50">
              Loading folder…
            </div>
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<FolderOpen size={18} />}
              title={query ? "No matching files" : "This folder is empty"}
              description={
                query
                  ? "Try a different name or clear the search."
                  : "Choose another folder from the path field above."
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => void openEntry(entry)}
                  disabled={openingPath === entry.path}
                  className={cn(
                    "flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-3 py-3 text-left backdrop-blur-md transition-colors hover:border-accent/30 hover:bg-black/55 disabled:opacity-50",
                  )}
                  title={entry.path}
                >
                  {entry.isDirectory ? (
                    <Folder size={17} className="shrink-0 text-accent/80" />
                  ) : (
                    <FileIcon size={16} className="shrink-0 text-white/50" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[11px] text-white/85">
                    {entry.name}
                  </span>
                  <span className="shrink-0 text-[9px] text-white/40">
                    {entry.isDirectory ? "Folder" : formatSize(entry.size)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-[10px] leading-relaxed text-faint">
        Folders open inside Lucent. Files open with their Windows default app. Lucent does not
        create, edit, or delete files. Folder backgrounds accept PNG, JPEG, WebP or BMP images up
        to 20 MB and are stored in Lucent’s app cache.
      </p>
    </div>
  );
}

function formatSize(size: number | null): string {
  if (size === null) return "File";
  if (size < 1024) return `${size} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

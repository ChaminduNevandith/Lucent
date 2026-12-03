import { create } from "zustand";
import type { AppConfig } from "../types";
import { commands, errorMessage, isTauri, on } from "../lib/tauri";
import { fallbackConfig } from "../lib/widgets";

interface ConfigState {
  config: AppConfig;
  loaded: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  update: (mutator: (draft: AppConfig) => void) => void;
  commitNow: () => Promise<void>;
  replace: (config: AppConfig) => void;
  reset: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave = false;
let savePromise: Promise<boolean> | null = null;
let eventsBound = false;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const mergeBounds = (local: AppConfig, remote: AppConfig): AppConfig => {
  const next = clone(local);
  remote.widgets.forEach((rw) => {
    const lw = next.widgets.find((w) => w.id === rw.id);
    if (!lw) return;
    lw.x = rw.x;
    lw.y = rw.y;
    lw.width = rw.width;
    lw.height = rw.height;
    lw.monitor = rw.monitor;
  });
  return next;
};

export const useConfigStore = create<ConfigState>((set, get) => {
  const runSave = async (): Promise<boolean> => {
    if (!isTauri()) return true;
    const config = get().config;
    pendingSave = true;
    set({ saving: true });
    try {
      const saved = await commands.saveConfig(config);
      pendingSave = false;
      set((state) => ({
        config: JSON.stringify(state.config) === JSON.stringify(saved) ? state.config : saved,
        saving: false,
        error: null,
      }));
      return true;
    } catch (error) {
      pendingSave = false;
      set({ saving: false, error: errorMessage(error) });
      return false;
    }
  };

  const scheduleSave = () => {
    pendingSave = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      savePromise = runSave();
    }, 220);
  };

  const bindEvents = () => {
    if (eventsBound) return;
    eventsBound = true;
    void on<AppConfig>("config-changed", (remote) => {
      if (!remote) return;
      const local = get().config;
      if (JSON.stringify(local) === JSON.stringify(remote)) return;
      if (pendingSave) {
        set({ config: mergeBounds(local, remote) });
      } else {
        set({ config: remote });
      }
    });
  };

  return {
    config: fallbackConfig,
    loaded: false,
    saving: false,
    error: null,
    load: async () => {
      if (!isTauri()) {
        set({ loaded: true });
        return;
      }
      try {
        bindEvents();
        const config = await commands.getConfig();
        set({ config, loaded: true, error: null });
      } catch (error) {
        set({ config: clone(fallbackConfig), loaded: true, error: errorMessage(error) });
      }
    },
    update: (mutator) => {
      const current = get().config;
      const next = clone(current);
      mutator(next);
      set({ config: next });
      scheduleSave();
    },
    commitNow: async () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (savePromise) await savePromise;
      savePromise = null;
      if (!(await runSave())) {
        throw new Error(get().error ?? "Could not save configuration.");
      }
    },
    replace: (config) => {
      set({ config: clone(config), error: null });
    },
    reset: async () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
        pendingSave = false;
      }
      if (savePromise) {
        await savePromise;
        savePromise = null;
      }
      try {
        const config = isTauri() ? await commands.resetConfig() : clone(fallbackConfig);
        set({ config, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    },
  };
});

export const useConfig = () => useConfigStore((s) => s.config);

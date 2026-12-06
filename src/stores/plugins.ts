import { create } from "zustand";
import type { PluginSnapshotState } from "../types";
import { commands, errorMessage, isTauri } from "../lib/tauri";

interface PluginStore {
  state: PluginSnapshotState | null;
  loading: boolean;
  busy: string | null;
  error: string | null;
  loaded: boolean;
  load: (silent?: boolean) => Promise<void>;
  refresh: () => Promise<boolean>;
  setState: (state: PluginSnapshotState) => void;
  setBusy: (busy: string | null) => void;
  setError: (error: string | null) => void;
}

export const usePluginStore = create<PluginStore>((set, get) => ({
  state: null,
  loading: false,
  busy: null,
  error: null,
  loaded: false,
  load: async (silent = false) => {
    if (!isTauri()) {
      set({ loaded: true });
      return;
    }
    if (!silent) set({ loading: true });
    try {
      const state = await commands.pluginState();
      set({ state, error: null, loaded: true });
    } catch (error) {
      set({ error: errorMessage(error), loaded: true });
    } finally {
      if (!silent) set({ loading: false });
    }
  },
  refresh: async () => {
    if (!isTauri()) return false;
    if (get().busy) return false;
    set({ busy: "catalogue" });
    try {
      const state = await commands.refreshPluginCatalogue();
      set({ state, error: null });
      return true;
    } catch (error) {
      set({ error: errorMessage(error) });
      return false;
    } finally {
      set({ busy: null });
    }
  },
  setState: (state) => set({ state, error: null }),
  setBusy: (busy) => set({ busy }),
  setError: (error) => set({ error }),
}));

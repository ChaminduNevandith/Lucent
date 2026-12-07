import { create } from "zustand";
import type { PageId } from "../types";

export interface Toast {
  id: number;
  title: string;
  description?: string;
  tone: "default" | "success" | "error";
}

interface UiState {
  page: PageId;
  widgetDrawer: string | null;
  addWidgetOpen: boolean;
  toasts: Toast[];
  setPage: (page: PageId) => void;
  openWidgetDrawer: (id: string | null) => void;
  setAddWidgetOpen: (open: boolean) => void;
  toast: (title: string, description?: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useUiStore = create<UiState>((set) => ({
  page: "dashboard",
  widgetDrawer: null,
  addWidgetOpen: false,
  toasts: [],
  setPage: (page) => set({ page }),
  openWidgetDrawer: (id) => set({ widgetDrawer: id }),
  setAddWidgetOpen: (open) => set({ addWidgetOpen: open }),
  toast: (title, description, tone = "default") => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, title, description, tone }] }));
    // Errors stay longer so the copy action has time to be used.
    const lifetime = tone === "error" ? 9000 : 4200;
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, lifetime);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

import type { PageId } from "../types";

export interface NavItem {
  id: PageId;
  label: string;
  description: string;
  badge?: string;
}

export const navItems: NavItem[] = [
  {
    id: "dashboard",
    label: "Overview",
    description: "Your desktop at a glance",
  },
  {
    id: "widgets",
    label: "Widget library",
    description: "Compose the surfaces you use",
  },
  {
    id: "marketplace",
    label: "Marketplace",
    description: "Install independent customization modules",
  },
  {
    id: "appearance",
    label: "Appearance",
    description: "Material, color and type",
  },
  {
    id: "windows",
    label: "Windows",
    description: "Taskbar, effects and shell",
  },
  {
    id: "wallpaper",
    label: "Live wallpaper",
    description: "Video backgrounds across your displays",
  },
  {
    id: "layouts",
    label: "Layouts",
    description: "Saved arrangements and monitors",
  },
  {
    id: "settings",
    label: "System",
    description: "Startup, performance and tray",
  },
];

export const pageMeta: Record<PageId, { title: string; eyebrow: string }> = {
  dashboard: { title: "Control center", eyebrow: "Overview" },
  widgets: { title: "Widget library", eyebrow: "Compose" },
  marketplace: { title: "Marketplace", eyebrow: "Modules" },
  appearance: { title: "Appearance", eyebrow: "Design system" },
  windows: { title: "Windows shell", eyebrow: "System" },
  wallpaper: { title: "Live Wallpaper Engine", eyebrow: "Desktop" },
  layouts: { title: "Layouts", eyebrow: "Workspaces" },
  settings: { title: "System", eyebrow: "Application" },
};

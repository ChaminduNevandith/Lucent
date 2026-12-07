/**
 * Clipboard helper for user-facing error reporting.
 *
 * In the desktop app this uses Tauri's clipboard plugin, which writes to the
 * system clipboard even when the webview is not focused. The browser preview
 * falls back to the async Clipboard API and then a hidden textarea plus
 * `execCommand("copy")`. Returns whether the text was copied.
 */
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { isTauri } from "./tauri";

export async function copyText(text: string): Promise<boolean> {
  if (!text.trim()) return false;

  if (isTauri()) {
    try {
      await writeText(text);
      return true;
    } catch {
      // Fall through to the webview clipboard paths.
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or insecure context; try the legacy path.
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

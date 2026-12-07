import { useEffect } from "react";
import type { CustomFont } from "../types";
import { commands, isTauri, on } from "./tauri";

const loaded = new Map<string, FontFace>();

export function customFontFamily(id: string) {
  return `LucentCustom_${id}`;
}

export async function refreshCustomFonts(): Promise<CustomFont[]> {
  if (!isTauri()) return [];
  const fonts = await commands.listFonts();
  const ids = new Set(fonts.map((font) => font.id));
  for (const [id, face] of loaded) {
    if (!ids.has(id)) {
      document.fonts.delete(face);
      loaded.delete(id);
    }
  }
  await Promise.all(fonts.map(async (font) => {
    if (loaded.has(font.id)) return;
    const face = new FontFace(customFontFamily(font.id), `url("${font.dataUrl}")`);
    try {
      await face.load();
      document.fonts.add(face);
      loaded.set(font.id, face);
    } catch (error) {
      console.error(`Could not load custom font ${font.name}`, error);
    }
  }));
  return fonts;
}

export function useCustomFonts() {
  useEffect(() => {
    if (!isTauri()) return;
    void refreshCustomFonts();
    let unlisten: (() => void) | undefined;
    void on("fonts-changed", () => { void refreshCustomFonts(); }).then((stop) => { unlisten = stop; });
    return () => { unlisten?.(); };
  }, []);
}

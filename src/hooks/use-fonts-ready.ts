"use client";

import { useEffect, useState } from "react";
import { ensureFontsLoaded, type FontUse } from "@/lib/fonts/registry";
import type { Page } from "@/lib/document/schema";

export function fontUsesOf(page: Page): FontUse[] {
  const uses = new Map<string, FontUse>();
  for (const el of page.elements) {
    if (el.type !== "text") continue;
    uses.set(`${el.fontFamily}|${el.fontWeight}|${el.italic}`, { family: el.fontFamily, weight: el.fontWeight, italic: el.italic });
  }
  return [...uses.values()];
}

/**
 * Returns a counter that increments whenever the page's fonts finish loading, so Konva text
 * can re-measure and redraw with the real glyph metrics.
 */
export function useFontsVersion(page: Page): number {
  const [version, setVersion] = useState(0);
  const key = JSON.stringify(fontUsesOf(page));

  useEffect(() => {
    let cancelled = false;
    void ensureFontsLoaded(JSON.parse(key) as FontUse[]).then(() => !cancelled && setVersion((v) => v + 1));
    return () => {
      cancelled = true;
    };
  }, [key]);

  return version;
}

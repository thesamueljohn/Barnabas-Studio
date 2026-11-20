"use client";

import { useEffect, useState } from "react";
import { loadAssetImage, type LoadedImage } from "@/lib/assets/imageCache";
import type { Page } from "@/lib/document/schema";

export type ImageLookup = ReadonlyMap<string, LoadedImage | null>;

export function assetIdsOf(page: Page): string[] {
  const ids = new Set<string>();
  if (page.background.kind === "image") ids.add(page.background.assetId);
  for (const el of page.elements) if (el.type === "image") ids.add(el.assetId);
  return [...ids];
}

/**
 * Decoded images for a page. An id that is absent from the map is still loading;
 * `null` means the asset is missing/corrupted (the canvas draws a placeholder).
 */
export function useAssetImages(page: Page): ImageLookup {
  const [images, setImages] = useState<ImageLookup>(new Map());
  const key = assetIdsOf(page).sort().join("|");

  useEffect(() => {
    let cancelled = false;
    for (const id of key ? key.split("|") : []) {
      void loadAssetImage(id).then((res) => {
        if (cancelled) return;
        setImages((prev) => (prev.has(id) ? prev : new Map(prev).set(id, res)));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [key]);

  return images;
}

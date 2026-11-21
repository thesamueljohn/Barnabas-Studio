"use client";

import { toast } from "sonner";
import { useAssets } from "@/lib/assets/store";
import { placeImage } from "./images";
import type { EditorStore } from "./store";

/**
 * Import image files (dropped or pasted) into the upload library, then place each. Unsupported files are
 * reported by the asset store; the rest still go through. With several files, later ones cascade.
 */
export async function importImageFiles(store: EditorStore, files: File[], at?: { x: number; y: number }): Promise<number> {
  const added = await useAssets.getState().addImages(files);
  added.forEach((a, i) => placeImage(store, a, i === 0 ? at : undefined));
  if (added.length) toast.success(added.length === 1 ? `Added “${added[0]!.name}”.` : `Added ${added.length} images.`);
  return added.length;
}

/** Image files on a clipboard or drag payload (screenshots and copied images arrive as files). */
export const imageFilesOf = (data: DataTransfer | null): File[] => Array.from(data?.files ?? []).filter((f) => f.type.startsWith("image/"));

"use client";

import { useAssets } from "@/lib/assets/store";
import { loadAssetImage } from "@/lib/assets/imageCache";
import { BackgroundRemovalError, removeBackground, type RemovalStage } from "@/lib/bgremoval/runtime";
import { swapImageAsset } from "./commands/elements";
import { getActivePage } from "./selectors";
import type { EditorStore } from "./store";

export interface RemovalOutcome {
  originalAssetId: string;
  resultAssetId: string;
  /** Fraction of the picture that was kept; near 0 or 1 means the result is probably not useful. */
  kept: number;
}

function imageElement(store: EditorStore, id: string) {
  const s = store.getState();
  const el = getActivePage(s.project, s.activePageId).elements.find((e) => e.id === id);
  return el?.type === "image" ? el : undefined;
}

/**
 * Remove the background of one picture on the page and swap the result in (one undo step). The processed
 * copy is a new asset; the upload stays untouched. Running it again always starts from the original.
 */
export async function removeImageBackground(
  store: EditorStore,
  elementId: string,
  options: { signal?: AbortSignal; onStage?: (s: RemovalStage) => void } = {},
): Promise<RemovalOutcome> {
  const el = imageElement(store, elementId);
  if (!el) throw new BackgroundRemovalError("output", "That picture is no longer on the page.");
  if (el.locked) throw new BackgroundRemovalError("output", "Unlock the picture first.");

  const originalAssetId = el.bgRemoved?.originalAssetId ?? el.assetId;
  const loaded = await loadAssetImage(originalAssetId);
  if (!loaded) throw new BackgroundRemovalError("output", "The original image file is missing, so its background can't be removed.");

  const { blob, kept } = await removeBackground({ image: loaded.image, width: loaded.width, height: loaded.height }, options);

  const originalName = useAssets.getState().images.find((a) => a.id === originalAssetId)?.name ?? el.name;
  const asset = await useAssets.getState().addGenerated({ name: `${originalName} (no background)`, width: loaded.width, height: loaded.height }, blob);

  // The picture may have been deleted, locked or moved to another page while the model was running.
  const still = imageElement(store, elementId);
  if (!still || still.locked) throw new BackgroundRemovalError("output", "The picture changed while it was being processed, so the result wasn't applied. It was saved in your uploads.");
  const s = store.getState();
  s.dispatch(swapImageAsset(s.activePageId, elementId, asset.id, { originalAssetId }));
  return { originalAssetId, resultAssetId: asset.id, kept };
}

/** Put the original (opaque) picture back. The processed copy stays in the upload library. */
export function restoreOriginalImage(store: EditorStore, elementId: string): boolean {
  const el = imageElement(store, elementId);
  if (!el?.bgRemoved) return false;
  const s = store.getState();
  s.dispatch(swapImageAsset(s.activePageId, elementId, el.bgRemoved.originalAssetId, null));
  return true;
}

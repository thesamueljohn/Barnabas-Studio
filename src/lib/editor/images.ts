import { fillShapeWithImage } from "./commands/elements";
import { insertDescriptor } from "./insert";
import { hitStack } from "@/lib/canvas/hit";
import { getActivePage } from "./selectors";
import type { EditorStore } from "./store";

export interface PlaceableAsset {
  id: string;
  name: string;
  width?: number;
  height?: number;
}

/**
 * Put an uploaded image on the page. If a shape (e.g. a photo frame) is under `at`, or is the single
 * selected element when no point is given, the image fills it instead of being added as a new layer.
 * Returns "filled" or "added".
 */
export function placeImage(store: EditorStore, asset: PlaceableAsset, at?: { x: number; y: number }): "filled" | "added" {
  const s = store.getState();
  const page = getActivePage(s.project, s.activePageId);
  let target = at ? hitStack(page.elements, at).find((e) => e.type === "shape") : undefined;
  if (!target && !at && s.selectedIds.length === 1) {
    const sel = page.elements.find((e) => e.id === s.selectedIds[0]);
    if (sel?.type === "shape" && !sel.locked) target = sel;
  }
  if (target) {
    s.dispatch(fillShapeWithImage(s.activePageId, target.id, { assetId: asset.id, name: asset.name }));
    s.select([target.id]);
    return "filled";
  }
  insertDescriptor(store, { type: "asset", assetId: asset.id, name: asset.name, width: asset.width ?? 512, height: asset.height ?? 512 }, at);
  return "added";
}

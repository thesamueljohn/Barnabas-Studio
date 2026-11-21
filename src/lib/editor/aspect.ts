import type { DesignElement } from "@/lib/document/schema";

/** Images keep their ratio unless unlocked; everything else is free unless locked. */
export const isAspectLocked = (el: Pick<DesignElement, "type" | "lockAspect">): boolean => el.lockAspect ?? el.type === "image";

/** Text and lines size themselves vertically, so there's no ratio to keep. */
export const hasFreeHeight = (el: Pick<DesignElement, "type">): boolean => el.type !== "text" && el.type !== "line";

/**
 * Patch for changing one dimension. With the ratio locked, the other dimension follows
 * (rounded to 2 decimals so repeated edits don't drift).
 */
export function resizePatch(el: DesignElement, change: { width?: number; height?: number }): Partial<DesignElement> {
  if (!isAspectLocked(el) || !hasFreeHeight(el) || el.width <= 0 || el.height <= 0) return change;
  const ratio = el.width / el.height;
  if (change.width !== undefined) return { width: change.width, height: Math.max(1, Math.round((change.width / ratio) * 100) / 100) };
  if (change.height !== undefined) return { height: change.height, width: Math.max(1, Math.round(change.height * ratio * 100) / 100) };
  return change;
}

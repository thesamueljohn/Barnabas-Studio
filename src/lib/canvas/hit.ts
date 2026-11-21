import type { DesignElement } from "@/lib/document/schema";

/** True if the document-space point lies inside the element's (possibly rotated) box. Konva rotates about (x, y). */
export function pointInElement(el: Pick<DesignElement, "x" | "y" | "width" | "height" | "rotation">, p: { x: number; y: number }): boolean {
  const a = (-el.rotation * Math.PI) / 180;
  const dx = p.x - el.x;
  const dy = p.y - el.y;
  const x = dx * Math.cos(a) - dy * Math.sin(a);
  const y = dx * Math.sin(a) + dy * Math.cos(a);
  return x >= 0 && y >= 0 && x <= el.width && y <= el.height;
}

/** Everything under the point that can be picked (visible, unlocked), top-most first. */
export function hitStack(elements: readonly DesignElement[], p: { x: number; y: number }): DesignElement[] {
  return elements.filter((e) => !e.hidden && !e.locked && pointInElement(e, p)).reverse();
}

/**
 * Ctrl+click picking: with nothing from the stack selected, pick the top-most; otherwise move one step
 * down (wrapping to the top). Deterministic, so repeated clicks walk through every overlapping object.
 */
export function nextInStack(stack: readonly DesignElement[], selectedIds: readonly string[]): DesignElement | undefined {
  if (stack.length === 0) return undefined;
  const current = selectedIds.length === 1 ? stack.findIndex((e) => e.id === selectedIds[0]) : -1;
  return stack[(current + 1) % stack.length];
}

/** Lock the drag to one axis once the pointer has moved past `threshold` (document units). */
export function constrainAxis(
  dx: number,
  dy: number,
  locked: "x" | "y" | null,
  threshold = 4,
): { dx: number; dy: number; axis: "x" | "y" | null } {
  const axis = locked ?? (Math.max(Math.abs(dx), Math.abs(dy)) < threshold ? null : Math.abs(dx) >= Math.abs(dy) ? "x" : "y");
  if (axis === "x") return { dx, dy: 0, axis };
  if (axis === "y") return { dx: 0, dy, axis };
  return { dx, dy, axis };
}

/** When movement is locked to one axis, drop the snap correction (and guides) for the other axis. */
export function restrictSnap<T extends { dx: number; dy: number; guides: { orientation: "v" | "h" }[] }>(snap: T, axis: "x" | "y" | null): T {
  if (!axis) return snap;
  return axis === "x"
    ? { ...snap, dy: 0, guides: snap.guides.filter((g) => g.orientation === "v") }
    : { ...snap, dx: 0, guides: snap.guides.filter((g) => g.orientation === "h") };
}

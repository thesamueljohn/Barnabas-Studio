import type { DesignElement } from "@/lib/document/schema";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const right = (b: Box) => b.x + b.width;
export const bottom = (b: Box) => b.y + b.height;
export const centerX = (b: Box) => b.x + b.width / 2;
export const centerY = (b: Box) => b.y + b.height / 2;

/**
 * Axis-aligned bounding box of an element after rotation.
 * Konva rotates a node (clockwise, degrees) around its (x, y) origin, which for our
 * elements is the top-left corner, so we rotate the four corners about that point.
 */
export function rotatedBounds(el: Pick<DesignElement, "x" | "y" | "width" | "height" | "rotation">): Box {
  const rad = (el.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners: [number, number][] = [
    [0, 0],
    [el.width, 0],
    [el.width, el.height],
    [0, el.height],
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [cx, cy] of corners) {
    const px = el.x + cx * cos - cy * sin;
    const py = el.y + cx * sin + cy * cos;
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function unionBox(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, right(b));
    maxY = Math.max(maxY, bottom(b));
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
}

export function normalizeBox(x1: number, y1: number, x2: number, y2: number): Box {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

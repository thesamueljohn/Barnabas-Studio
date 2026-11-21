import type { ImageDraw } from "./imageFit";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_CROP_SIZE = 8;

/**
 * Where the whole (uncropped) image sits in the element's local space, given how the visible part is
 * currently drawn. `draw.sx/sy` are source pixels, so the image's left edge is dx − sx·scale.
 */
export function fullImageRect(draw: ImageDraw, natural: { width: number; height: number }): Rect {
  const sx = draw.dw / draw.sw;
  const sy = draw.dh / draw.sh;
  return { x: draw.dx - draw.sx * sx, y: draw.dy - draw.sy * sy, width: natural.width * sx, height: natural.height * sy };
}

/** The part of `window` that lies over `image`, or null if they don't overlap enough to crop. */
export function clampWindowToImage(window: Rect, image: Rect): Rect | null {
  const x1 = Math.max(window.x, image.x);
  const y1 = Math.max(window.y, image.y);
  const x2 = Math.min(window.x + window.width, image.x + image.width);
  const y2 = Math.min(window.y + window.height, image.y + image.height);
  if (x2 - x1 < MIN_CROP_SIZE || y2 - y1 < MIN_CROP_SIZE) return null;
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface AppliedCrop {
  crop: Crop;
  /** New element geometry in document space (rotation is unchanged). */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Turn "image at `image`, visible window at `window`" (both in the element's local space) into the stored
 * crop and the element's new frame. The window becomes the new frame, so the picture keeps its on-canvas
 * scale and the visible pixels don't move. Konva rotates about the element's top-left, so the window's
 * local offset is rotated into document space.
 */
export function applyCrop(el: { x: number; y: number; rotation: number }, image: Rect, window: Rect): AppliedCrop | null {
  const w = clampWindowToImage(window, image);
  if (!w) return null;
  const a = (el.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    crop: {
      x: Math.min(1, Math.max(0, (w.x - image.x) / image.width)),
      y: Math.min(1, Math.max(0, (w.y - image.y) / image.height)),
      width: Math.min(1, w.width / image.width),
      height: Math.min(1, w.height / image.height),
    },
    x: round2(el.x + w.x * cos - w.y * sin),
    y: round2(el.y + w.x * sin + w.y * cos),
    width: round2(w.width),
    height: round2(w.height),
  };
}

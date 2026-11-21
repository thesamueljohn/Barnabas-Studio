import { rotatedBounds } from "@/lib/canvas/geometry";
import type { TextElement } from "@/lib/document/schema";

export interface TextOverflow {
  /** Pixels of the text box beyond each page edge (0 = inside). */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * How far a text layer extends past the page. Text boxes grow with their content, so a long paragraph can
 * quietly run off the bottom and be cut off in exports; this makes that visible. Uses rotated bounds.
 * Returns null when it fits.
 */
export function textOverflow(el: Pick<TextElement, "x" | "y" | "width" | "height" | "rotation">, page: { width: number; height: number }): TextOverflow | null {
  const b = rotatedBounds(el as never);
  const o = {
    left: Math.max(0, Math.round(-b.x)),
    top: Math.max(0, Math.round(-b.y)),
    right: Math.max(0, Math.round(b.x + b.width - page.width)),
    bottom: Math.max(0, Math.round(b.y + b.height - page.height)),
  };
  return o.left || o.right || o.top || o.bottom ? o : null;
}

export function describeOverflow(o: TextOverflow): string {
  const parts = [
    o.bottom && `${o.bottom}px past the bottom`,
    o.right && `${o.right}px past the right edge`,
    o.top && `${o.top}px above the top`,
    o.left && `${o.left}px past the left edge`,
  ].filter(Boolean);
  return `This text runs ${parts.join(" and ")} of the page, so part of it will be cut off in exports.`;
}

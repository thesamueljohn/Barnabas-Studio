import type Konva from "konva";
import type { ShapeElement, TextElement } from "@/lib/document/schema";
import { resolveFontFamily } from "@/lib/fonts/registry";

/**
 * Pure element → Konva config mapping. The live canvas, thumbnails and the export renderer all
 * go through these, so what you see is what you export.
 */
export function textConfig(el: TextElement): Konva.TextConfig {
  return {
    text: el.text,
    width: el.width,
    fontFamily: resolveFontFamily(el.fontFamily),
    fontSize: el.fontSize,
    // CSS font shorthand fragment: "italic 600"
    fontStyle: `${el.italic ? "italic " : ""}${el.fontWeight}`,
    textDecoration: el.underline ? "underline" : "",
    align: el.align,
    lineHeight: el.lineHeight,
    letterSpacing: el.letterSpacing,
    fill: el.color,
    wrap: "word",
    ...(el.shadow
      ? {
          shadowColor: el.shadow.color,
          shadowBlur: el.shadow.blur,
          shadowOffsetX: el.shadow.offsetX,
          shadowOffsetY: el.shadow.offsetY,
          shadowOpacity: el.shadow.opacity,
          shadowEnabled: true,
        }
      : { shadowEnabled: false }),
  };
}

export function shapeStroke(el: ShapeElement): { stroke?: string; strokeWidth: number } {
  return el.strokeWidth > 0 ? { stroke: el.stroke, strokeWidth: el.strokeWidth } : { strokeWidth: 0 };
}

/** Arrow-head size scales with line weight. */
export const arrowHead = (strokeWidth: number) => Math.max(14, strokeWidth * 3.5);

export const ROTATION_SNAPS = [0, 45, 90, 135, 180, 225, 270, 315];

"use client";

import { useLayoutEffect, useMemo } from "react";
import type Konva from "konva";
import { Shape } from "react-konva";
import type { TextElement } from "@/lib/document/schema";
import { fontString, layoutElement } from "@/lib/text/canvasLayout";
import type { TextRun } from "@/lib/text/runs";
import type { ElementHandlers } from "./element-node";

type Ctx2D = CanvasRenderingContext2D;

/** "#rrggbb" + opacity → rgba(); other colour forms are returned unchanged. */
function withAlpha(hex: string, opacity: number): string {
  const m = /^#([0-9a-f]{6})/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`;
}

/**
 * Text with per-run styling, drawn by one Konva shape. Layout happens in `layoutElement` (also used by the
 * editor and by bulk fit checks), so what is measured is what is drawn. Only used when an element has
 * usable runs; plain text keeps Konva's own Text node.
 */
export function RichTextContent({ el, runs, handlers, fontsVersion }: { el: TextElement; runs: readonly TextRun[]; handlers?: ElementHandlers; fontsVersion: number }) {
  const layout = useMemo(() => layoutElement(el, runs, el.width, fontsVersion), [el, runs, fontsVersion]);

  // Text height is derived from layout, like plain text: report it so the element's box follows.
  useLayoutEffect(() => {
    if (handlers && Math.abs(layout.height - el.height) > 0.5) handlers.onMeasure(el.id, layout.height);
  }, [handlers, el.id, el.height, layout.height]);

  const draw = (konvaCtx: unknown, shape: Konva.Shape) => {
    const c = (konvaCtx as { _context: Ctx2D })._context;
    // Width can change imperatively while a side handle is dragged, so re-layout from the live node width.
    const lay = layoutElement(el, runs, shape.width(), fontsVersion);
    const lh = lay.lineHeight;
    c.save();
    c.textBaseline = "middle"; // same as Konva's Text, so plain and rich text sit on the same line positions
    c.letterSpacing = `${el.letterSpacing}px`;

    // Highlights first, without a shadow of their own.
    for (const line of lay.lines) {
      for (const f of line.fragments) {
        if (!f.style.highlight) continue;
        c.fillStyle = f.style.highlight;
        c.fillRect(f.x, line.y, f.width, lh);
      }
    }

    const shadow = el.shadow;
    const abs = shape.getAbsoluteScale();
    const pr = shape.getLayer()?.getCanvas().getPixelRatio() ?? 1;
    const applyShadow = () => {
      if (!shadow) return;
      // Native shadows aren't scaled by the canvas transform, so apply zoom and export scale ourselves.
      c.shadowColor = withAlpha(shadow.color, shadow.opacity);
      c.shadowBlur = shadow.blur * pr * abs.x;
      c.shadowOffsetX = shadow.offsetX * pr * abs.x;
      c.shadowOffsetY = shadow.offsetY * pr * abs.y;
    };
    for (const line of lay.lines) {
      for (const f of line.fragments) {
        const y = line.y + lh / 2;
        c.font = fontString(f.style, el.fontSize, el.fontFamily);
        c.fillStyle = f.style.color;
        applyShadow();
        c.fillText(f.text, f.x, y);
        if (f.style.underline) {
          c.shadowColor = "transparent";
          c.fillRect(f.x, y + el.fontSize * 0.42, f.width, Math.max(1, el.fontSize / 18));
        }
      }
    }
    c.restore();
  };

  return (
    <Shape
      name="rich-text"
      width={el.width}
      height={layout.height}
      sceneFunc={draw}
      hitFunc={(konvaCtx, shape) => {
        konvaCtx.beginPath();
        konvaCtx.rect(0, 0, shape.width(), shape.height());
        konvaCtx.closePath();
        konvaCtx.fillShape(shape);
      }}
    />
  );
}

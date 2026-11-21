import type { TextElement } from "@/lib/document/schema";
import { resolveFontFamily } from "@/lib/fonts/registry";
import { layoutRuns, type Layout, type Measure } from "./layout";
import { runsOf, type BaseStyle, type TextRun } from "./runs";

/** Browser-only text measuring and layout for rich text, shared by the canvas, export, the editor and bulk. */

let ctx: CanvasRenderingContext2D | null = null;
const measureCtx = () => (ctx ??= document.createElement("canvas").getContext("2d")!);

export const fontString = (style: { fontWeight: number; italic: boolean }, fontSize: number, family: string) =>
  `${style.italic ? "italic " : ""}${style.fontWeight} ${fontSize}px ${resolveFontFamily(family)}`;

export const baseStyleOf = (el: Pick<TextElement, "fontWeight" | "italic" | "underline" | "color">): BaseStyle => ({
  fontWeight: el.fontWeight,
  italic: el.italic,
  underline: el.underline,
  color: el.color,
});

type LayoutKey = Pick<TextElement, "fontFamily" | "fontSize" | "lineHeight" | "letterSpacing" | "align" | "fontWeight" | "italic" | "underline" | "color">;

function measurer(el: Pick<TextElement, "fontFamily" | "fontSize" | "letterSpacing">): Measure {
  const c = measureCtx();
  return (text, style) => {
    c.font = fontString(style, el.fontSize, el.fontFamily);
    // Letter spacing is part of the width, exactly as it is when drawn.
    c.letterSpacing = `${el.letterSpacing}px`;
    return c.measureText(text).width;
  };
}

const cache = new Map<string, Layout>();

/** Layout of `runs` for this element's typography at `width`. Memoised on everything that affects the result. */
export function layoutElement(el: LayoutKey, runs: readonly TextRun[], width: number, fontsVersion = 0): Layout {
  const key = JSON.stringify([el.fontFamily, el.fontSize, el.lineHeight, el.letterSpacing, el.align, el.fontWeight, el.italic, el.underline, el.color, width, fontsVersion, runs]);
  const hit = cache.get(key);
  if (hit) return hit;
  const layout = layoutRuns(runs, { width, fontSize: el.fontSize, lineHeight: el.lineHeight, align: el.align, base: baseStyleOf(el) }, measurer(el));
  if (cache.size > 300) cache.clear();
  cache.set(key, layout);
  return layout;
}

/** Height of a text element as it will be drawn: rich layout when it has usable runs, otherwise null (use Konva's). */
export function richHeight(el: TextElement, fontsVersion = 0): number | null {
  const runs = runsOf(el);
  return runs ? layoutElement(el, runs, el.width, fontsVersion).height : null;
}

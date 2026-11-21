import {
  createFrameElement,
  createImageElement,
  createLineElement,
  createShapeElement,
  createTextElement,
  type FramePreset,
  type ShapePreset,
  type TextPreset,
} from "@/lib/document/elements";
import type { DesignElement } from "@/lib/document/schema";
import { addElements } from "./actions";
import type { EditorStore } from "./store";

/** Describes something the user can add to the canvas. Also used as the drag-and-drop payload. */
export type InsertDescriptor =
  | { type: "text"; preset: TextPreset }
  | { type: "shape"; preset: ShapePreset }
  | { type: "frame"; preset: FramePreset }
  | { type: "line"; arrow: boolean }
  | { type: "textStyle"; style: TextStyleSpec }
  | { type: "asset"; assetId: string; name: string; width: number; height: number; fullBleed?: boolean };

export const DND_MIME = "application/x-barnabas-insert";

/** A saved text style (e.g. from the Brand Kit). `fontSize` is for a 1080 px design. */
export interface TextStyleSpec {
  name: string;
  fontFamily: string;
  fontWeight: number;
  fontSize: number;
  italic: boolean;
  color: string;
  lineHeight: number;
  letterSpacing: number;
}

/** The text properties a style controls, scaled to the canvas the way built-in presets are. */
export function textStylePatch(style: TextStyleSpec, canvas: { width: number; height: number }) {
  const scale = Math.min(canvas.width, canvas.height) / 1080;
  return {
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    fontSize: Math.max(4, Math.round(style.fontSize * scale)),
    italic: style.italic,
    color: style.color,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
  };
}

export function createFromDescriptor(d: InsertDescriptor, canvas: { width: number; height: number }): DesignElement {
  switch (d.type) {
    case "text":
      return createTextElement(d.preset, canvas);
    case "shape":
      return createShapeElement(d.preset, canvas);
    case "frame":
      return createFrameElement(d.preset, canvas);
    case "line":
      return createLineElement(d.arrow, canvas);
    case "textStyle": {
      const base = createTextElement("body", canvas);
      const patch = textStylePatch(d.style, canvas);
      return { ...base, ...patch, name: d.style.name, text: d.style.name, height: Math.round(patch.fontSize * patch.lineHeight) };
    }
    case "asset":
      return createImageElement(d.assetId, { width: d.width, height: d.height }, canvas, d.name, { fullBleed: d.fullBleed });
  }
}

/** Add to the active page. With `at`, the element is centred on that document-space point. */
export function insertDescriptor(store: EditorStore, d: InsertDescriptor, at?: { x: number; y: number }): void {
  const { project } = store.getState();
  const el = createFromDescriptor(d, { width: project.width, height: project.height });
  if (at) {
    el.x = Math.round(at.x - el.width / 2);
    el.y = Math.round(at.y - el.height / 2);
  } else {
    // Cascade so repeated adds don't hide each other at the exact centre.
    const { activePageId, project: p } = store.getState();
    const page = p.pages.find((pg) => pg.id === activePageId);
    const taken = (x: number, y: number) => page?.elements.some((e) => Math.abs(e.x - x) < 1 && Math.abs(e.y - y) < 1);
    for (let i = 0; i < 12 && taken(el.x, el.y); i++) {
      el.x += 36;
      el.y += 36;
    }
  }
  addElements(store, [el]);
}

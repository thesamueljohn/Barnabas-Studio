import { newId } from "./factories";
import type { DesignElement, ImageElement, LineElement, ShapeElement, TextElement } from "./schema";

interface Canvas {
  width: number;
  height: number;
}

const common = {
  rotation: 0,
  opacity: 1,
  locked: false,
  hidden: false,
} as const;

export type TextPreset = "heading" | "subheading" | "body" | "quote";

const TEXT_PRESETS: Record<
  TextPreset,
  { name: string; text: string; fontSize: number; fontWeight: number; fontFamily: string; italic: boolean; widthRatio: number; lineHeight: number }
> = {
  heading: { name: "Heading", text: "Add a heading", fontSize: 96, fontWeight: 700, fontFamily: "Inter", italic: false, widthRatio: 0.8, lineHeight: 1.1 },
  subheading: { name: "Subheading", text: "Add a subheading", fontSize: 56, fontWeight: 600, fontFamily: "Inter", italic: false, widthRatio: 0.7, lineHeight: 1.2 },
  body: { name: "Body text", text: "Add a little bit of body text", fontSize: 36, fontWeight: 400, fontFamily: "Inter", italic: false, widthRatio: 0.7, lineHeight: 1.4 },
  quote: { name: "Quote", text: "“Add a memorable quote here.”", fontSize: 64, fontWeight: 500, fontFamily: "Playfair Display", italic: true, widthRatio: 0.8, lineHeight: 1.25 },
};

export function createTextElement(preset: TextPreset, canvas: Canvas): TextElement {
  const p = TEXT_PRESETS[preset];
  // Scale type to the canvas so presets look right on both 1080 and 1920 wide designs.
  const scale = Math.min(canvas.width, canvas.height) / 1080;
  const fontSize = Math.round(p.fontSize * scale);
  const width = Math.round(canvas.width * p.widthRatio);
  const height = Math.round(fontSize * p.lineHeight);
  return {
    ...common,
    id: newId(),
    type: "text",
    name: p.name,
    x: Math.round((canvas.width - width) / 2),
    y: Math.round(canvas.height / 2 - height / 2),
    width,
    height,
    text: p.text,
    fontFamily: p.fontFamily,
    fontSize,
    fontWeight: p.fontWeight,
    italic: p.italic,
    underline: false,
    align: "center",
    lineHeight: p.lineHeight,
    letterSpacing: 0,
    color: "#171717",
  };
}

export type FramePreset = "rect" | "rounded" | "circle" | "ellipse";

/** An empty photo frame: a labelled grey placeholder that an image can be dropped onto. */
export function createFrameElement(preset: FramePreset, canvas: Canvas): ShapeElement {
  const base = Math.round(Math.min(canvas.width, canvas.height) * 0.4);
  const width = preset === "ellipse" ? Math.round(base * 1.3) : base;
  const names: Record<FramePreset, string> = { rect: "Photo frame", rounded: "Rounded photo frame", circle: "Circle photo frame", ellipse: "Ellipse photo frame" };
  return {
    ...common,
    id: newId(),
    type: "shape",
    name: names[preset],
    shape: preset === "circle" || preset === "ellipse" ? "ellipse" : "rect",
    frame: true,
    x: Math.round((canvas.width - width) / 2),
    y: Math.round((canvas.height - base) / 2),
    width,
    height: base,
    fill: "#e5e7eb",
    stroke: "#9ca3af",
    strokeWidth: 2,
    cornerRadius: preset === "rounded" ? Math.round(base * 0.12) : 0,
    ...(preset === "circle" ? { lockAspect: true } : {}),
  };
}

export type ShapePreset = "rect" | "rounded" | "ellipse" | "circle";

export function createShapeElement(preset: ShapePreset, canvas: Canvas): ShapeElement {
  const base = Math.round(Math.min(canvas.width, canvas.height) * 0.3);
  const width = preset === "ellipse" ? Math.round(base * 1.4) : base;
  const names: Record<ShapePreset, string> = { rect: "Rectangle", rounded: "Rounded rectangle", ellipse: "Ellipse", circle: "Circle" };
  return {
    ...common,
    id: newId(),
    type: "shape",
    name: names[preset],
    shape: preset === "ellipse" || preset === "circle" ? "ellipse" : "rect",
    x: Math.round((canvas.width - width) / 2),
    y: Math.round((canvas.height - base) / 2),
    width,
    height: base,
    fill: "#2f6f5e",
    stroke: "#000000",
    strokeWidth: 0,
    cornerRadius: preset === "rounded" ? Math.round(base * 0.12) : 0,
  };
}

export function createLineElement(arrow: boolean, canvas: Canvas): LineElement {
  const width = Math.round(canvas.width * 0.4);
  const strokeWidth = Math.max(4, Math.round(canvas.width / 180));
  return {
    ...common,
    id: newId(),
    type: "line",
    name: arrow ? "Arrow" : "Line",
    x: Math.round((canvas.width - width) / 2),
    y: Math.round(canvas.height / 2),
    width,
    height: strokeWidth,
    stroke: "#171717",
    strokeWidth,
    arrowHead: arrow,
  };
}

export function createImageElement(
  assetId: string,
  natural: { width: number; height: number },
  canvas: Canvas,
  name = "Image",
  options: { fullBleed?: boolean } = {},
): ImageElement {
  let width: number;
  let height: number;
  if (options.fullBleed) {
    width = canvas.width;
    height = canvas.height;
  } else {
    const maxW = canvas.width * 0.6;
    const maxH = canvas.height * 0.6;
    const scale = Math.min(maxW / natural.width, maxH / natural.height, 1.5);
    width = Math.max(8, Math.round(natural.width * scale));
    height = Math.max(8, Math.round(natural.height * scale));
  }
  return {
    ...common,
    id: newId(),
    type: "image",
    name,
    assetId,
    x: Math.round((canvas.width - width) / 2),
    y: Math.round((canvas.height - height) / 2),
    width,
    height,
    fit: "cover",
  };
}

/** Copy elements with fresh ids, shifted by (dx, dy). */
export function cloneElements(elements: readonly DesignElement[], dx = 0, dy = 0): DesignElement[] {
  // Copies of a group form a new group, never join the original.
  const groups = new Map<string, string>();
  const groupOf = (g: string) => groups.get(g) ?? (groups.set(g, newId()), groups.get(g)!);
  return elements.map((el) => {
    const copy = { ...structuredClone(el), id: newId(), x: el.x + dx, y: el.y + dy };
    if (el.groupId) copy.groupId = groupOf(el.groupId);
    return copy;
  });
}

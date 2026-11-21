import { newId } from "@/lib/document/factories";
import {
  CURRENT_SCHEMA_VERSION,
  type LineElement,
  type Page,
  type Project,
  type ProjectKind,
  type ShapeElement,
  type TextElement,
} from "@/lib/document/schema";

/** Small helpers for authoring starter templates as plain, fully editable layers. */

const base = { rotation: 0, opacity: 1, locked: false, hidden: false } as const;

export interface TextSpec {
  name: string;
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
  color: string;
  font?: string;
  weight?: number;
  italic?: boolean;
  align?: TextElement["align"];
  lineHeight?: number;
  letterSpacing?: number;
  opacity?: number;
  rotation?: number;
}

/** Rough wrapped height so templates look right before the editor measures real text. */
export function estimateTextHeight(text: string, size: number, width: number, lineHeight: number): number {
  const charsPerLine = Math.max(1, Math.floor(width / (size * 0.52)));
  const lines = text.split("\n").reduce((sum, para) => sum + Math.max(1, Math.ceil(para.length / charsPerLine)), 0);
  return Math.round(lines * size * lineHeight);
}

export function text(s: TextSpec): TextElement {
  const lineHeight = s.lineHeight ?? 1.25;
  return {
    ...base,
    opacity: s.opacity ?? 1,
    rotation: s.rotation ?? 0,
    id: newId(),
    type: "text",
    name: s.name,
    x: s.x,
    y: s.y,
    width: s.w,
    height: estimateTextHeight(s.text, s.size, s.w, lineHeight),
    text: s.text,
    fontFamily: s.font ?? "Inter",
    fontSize: s.size,
    fontWeight: s.weight ?? 400,
    italic: s.italic ?? false,
    underline: false,
    align: s.align ?? "left",
    lineHeight,
    letterSpacing: s.letterSpacing ?? 0,
    color: s.color,
  };
}

export interface ShapeSpec {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  shape?: ShapeElement["shape"];
  radius?: number;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  rotation?: number;
}

export function shape(s: ShapeSpec): ShapeElement {
  return {
    ...base,
    opacity: s.opacity ?? 1,
    rotation: s.rotation ?? 0,
    id: newId(),
    type: "shape",
    name: s.name,
    shape: s.shape ?? "rect",
    x: s.x,
    y: s.y,
    width: s.w,
    height: s.h,
    fill: s.fill,
    stroke: s.stroke ?? "#000000",
    strokeWidth: s.strokeWidth ?? 0,
    cornerRadius: s.radius ?? 0,
  };
}

export function rule(s: { name: string; x: number; y: number; w: number; color: string; thickness?: number; opacity?: number }): LineElement {
  const thickness = s.thickness ?? 2;
  return {
    ...base,
    opacity: s.opacity ?? 1,
    id: newId(),
    type: "line",
    name: s.name,
    x: s.x,
    y: s.y,
    width: s.w,
    height: thickness,
    stroke: s.color,
    strokeWidth: thickness,
    arrowHead: false,
  };
}

export function page(background: string, elements: Page["elements"]): Page {
  return { id: newId(), background: { kind: "color", color: background }, elements };
}

export function projectOf(input: {
  name: string;
  width: number;
  height: number;
  pages: Page[];
  kind?: ProjectKind;
}): Project {
  const now = Date.now();
  return {
    id: newId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name: input.name,
    kind: input.kind ?? (input.pages.length > 1 ? "carousel" : "design"),
    width: input.width,
    height: input.height,
    pages: input.pages,
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
}

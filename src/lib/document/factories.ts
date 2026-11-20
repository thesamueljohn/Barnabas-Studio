import { nanoid } from "nanoid";
import {
  CURRENT_SCHEMA_VERSION,
  type Page,
  type Project,
  type ProjectKind,
} from "./schema";
import { clampCanvasSize } from "./presets";

export const newId = (): string => nanoid(12);

export function createPage(color = "#ffffff"): Page {
  return { id: newId(), background: { kind: "color", color }, elements: [] };
}

export interface CreateProjectInput {
  name?: string;
  kind?: ProjectKind;
  width: number;
  height: number;
  /** Carousels start with this many pages (defaults to 1). */
  pageCount?: number;
  now?: number;
}

export function createProject(input: CreateProjectInput): Project {
  const now = input.now ?? Date.now();
  const kind = input.kind ?? "design";
  const pageCount = Math.max(1, input.pageCount ?? (kind === "carousel" ? 5 : 1));
  return {
    id: newId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name: input.name?.trim() || "Untitled design",
    kind,
    width: clampCanvasSize(input.width),
    height: clampCanvasSize(input.height),
    pages: Array.from({ length: pageCount }, () => createPage()),
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Deep copy with fresh ids for the project, pages and elements. */
export function cloneProject(source: Project, name: string, now = Date.now()): Project {
  return {
    ...structuredClone(source),
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    pages: source.pages.map((page) => ({
      ...structuredClone(page),
      id: newId(),
      elements: page.elements.map((el) => ({ ...structuredClone(el), id: newId() })),
    })),
  };
}

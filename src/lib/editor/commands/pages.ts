import { cloneElements } from "@/lib/document/elements";
import { newId } from "@/lib/document/factories";
import type { Page, Project } from "@/lib/document/schema";
import type { Command } from "./project";

/** Deep copy of a page with fresh ids for the page and every element. */
export function clonePage(page: Page): Page {
  return {
    ...structuredClone(page),
    id: newId(),
    elements: cloneElements(page.elements),
  };
}

const clampIndex = (index: number, length: number) => Math.min(length, Math.max(0, index));

/** Insert an already-built page at `index` (end if omitted). */
export const insertPage =
  (page: Page, index?: number): Command =>
  (project) => {
    const at = clampIndex(index ?? project.pages.length, project.pages.length);
    const pages = [...project.pages];
    pages.splice(at, 0, page);
    return { ...project, pages };
  };

/** Insert several pages (e.g. from a template) at `index`, keeping their order. */
export const insertPages =
  (newPages: readonly Page[], index?: number): Command =>
  (project) => {
    if (newPages.length === 0) return project;
    const at = clampIndex(index ?? project.pages.length, project.pages.length);
    const pages = [...project.pages];
    pages.splice(at, 0, ...newPages);
    return { ...project, pages };
  };

/** Copy `pageId` and place the copy directly after it. `copy` carries the new ids. */
export const duplicatePage =
  (pageId: string, copy: Page): Command =>
  (project) => {
    const i = project.pages.findIndex((p) => p.id === pageId);
    if (i < 0) return project;
    const pages = [...project.pages];
    pages.splice(i + 1, 0, copy);
    return { ...project, pages };
  };

/** A design always keeps at least one page. */
export const deletePage =
  (pageId: string): Command =>
  (project) => {
    if (project.pages.length <= 1) return project;
    const pages = project.pages.filter((p) => p.id !== pageId);
    return pages.length === project.pages.length ? project : { ...project, pages };
  };

export const movePage =
  (pageId: string, toIndex: number): Command =>
  (project) => {
    const from = project.pages.findIndex((p) => p.id === pageId);
    if (from < 0) return project;
    const to = clampIndex(toIndex, project.pages.length - 1);
    if (to === from) return project;
    const pages = [...project.pages];
    const [moved] = pages.splice(from, 1);
    pages.splice(to, 0, moved!);
    return { ...project, pages };
  };

/**
 * After a document change (delete, undo, redo) the active page may no longer exist.
 * Keep it when it does; otherwise land on the page now at the old position (clamped).
 */
export function reconcileActivePage(activeId: string, before: Project, after: Project): string {
  if (after.pages.some((p) => p.id === activeId)) return activeId;
  const oldIndex = Math.max(0, before.pages.findIndex((p) => p.id === activeId));
  return after.pages[Math.min(oldIndex, after.pages.length - 1)]!.id;
}

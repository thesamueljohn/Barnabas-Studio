import type { DesignElement, Page, Project } from "@/lib/document/schema";
import type { EditorState } from "./store";

export const selectActivePage = (s: EditorState): Page =>
  s.project.pages.find((p) => p.id === s.activePageId) ?? s.project.pages[0]!;

export const getActivePage = (project: Project, activePageId: string): Page =>
  project.pages.find((p) => p.id === activePageId) ?? project.pages[0]!;

export function getSelectedElements(state: Pick<EditorState, "project" | "activePageId" | "selectedIds">): DesignElement[] {
  const page = getActivePage(state.project, state.activePageId);
  const set = new Set(state.selectedIds);
  return page.elements.filter((e) => set.has(e.id));
}

export const zoomOf = (s: Pick<EditorState, "zoomMode" | "zoom" | "fitZoom">) => (s.zoomMode === "fit" ? s.fitZoom : s.zoom);

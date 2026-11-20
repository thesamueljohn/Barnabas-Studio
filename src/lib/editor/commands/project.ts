import type { PageBackground, Project } from "@/lib/document/schema";

/** A command is a pure function: it never mutates its input. */
export type Command = (project: Project) => Project;

export const renameProject =
  (name: string): Command =>
  (project) => {
    const trimmed = name.trim();
    return trimmed && trimmed !== project.name ? { ...project, name: trimmed } : project;
  };

export const setPageBackground =
  (pageId: string, background: PageBackground): Command =>
  (project) => ({
    ...project,
    pages: project.pages.map((p) => (p.id === pageId ? { ...p, background } : p)),
  });

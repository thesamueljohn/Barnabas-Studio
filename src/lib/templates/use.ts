import { cloneProject } from "@/lib/document/factories";
import type { Page, Project } from "@/lib/document/schema";
import { clonePage } from "@/lib/editor/commands/pages";
import type { StarterTemplate } from "./starters";

/** A new, independent design from a template document (fresh ids; the template is untouched). */
export function designFromTemplate(template: Project, name?: string): Project {
  const copy = cloneProject(template, name?.trim() || template.name.replace(/ template$/i, "") || "Untitled design");
  copy.kind = copy.pages.length > 1 ? "carousel" : "design";
  copy.tags = [];
  return copy;
}

export const designFromStarter = (starter: StarterTemplate): Project => designFromTemplate(starter.build());

/** The template's pages as fresh copies, ready to insert into another design of the same size. */
export const pagesFromTemplate = (template: Project): Page[] => template.pages.map(clonePage);

/** A reusable template document made from an existing design (new ids; the design is untouched). */
export function templateFromDesign(design: Project, name: string): Project {
  const copy = cloneProject(design, name.trim() || `${design.name} template`);
  copy.kind = "template";
  return copy;
}

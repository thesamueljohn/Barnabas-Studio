import type { DesignElement, Project, TextElement } from "@/lib/document/schema";
import { fitIssues, type FitIssue } from "./fit";
import { fillText, hasVariables } from "./variables";

export interface Variation {
  project: Project;
  issues: FitIssue[];
}

/** Measures the rendered height of a text layer. Injected so this stays testable without a canvas. */
export type MeasureText = (el: TextElement) => number;

/** Layer name used in messages: the text itself, shortened, since template layer names are generic. */
const labelOf = (el: DesignElement) => (el.type === "text" ? el.text.replace(/\s+/g, " ").trim().slice(0, 28) || el.name : el.name);

/**
 * Fill the template's `{{variables}}` with `values`. Pure: the source is untouched. Text layers that
 * contained a variable get the measured new height, and are checked for fit against the template layout.
 */
export function generateVariation(source: Project, values: Readonly<Record<string, string>>, measure: MeasureText): Variation {
  const issues: FitIssue[] = [];
  const pages = source.pages.map((page, pageIndex) => ({
    ...page,
    elements: page.elements.map((el) => {
      if (el.type !== "text" || !hasVariables(el.text)) return el;
      const filled: TextElement = { ...el, text: fillText(el.text, values) };
      const beforeHeight = measure(el);
      const afterHeight = filled.text.trim() ? measure(filled) : 0;
      issues.push(
        ...fitIssues({
          layer: labelOf(el),
          page: pageIndex + 1,
          before: { x: el.x, y: el.y, width: el.width, height: beforeHeight },
          afterHeight,
          pageHeight: source.height,
          others: page.elements
            .filter((o) => o.id !== el.id && !o.hidden)
            .map((o) => ({ name: labelOf(o), box: { x: o.x, y: o.y, width: o.width, height: o.height } })),
        }),
      );
      return { ...filled, height: Math.max(1, Math.round(afterHeight || el.fontSize * el.lineHeight)) };
    }),
  }));
  return { project: { ...source, pages }, issues };
}

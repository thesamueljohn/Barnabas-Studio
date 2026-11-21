import type { DesignElement } from "@/lib/document/schema";
import { setPageBackground } from "./commands/project";
import { updateElements } from "./commands/elements";
import { textStylePatch, type TextStyleSpec } from "./insert";
import type { EditorStore } from "./store";

/** The colour property each element type exposes; images have none. */
function colorPatch(el: DesignElement, hex: string): Partial<DesignElement> {
  switch (el.type) {
    case "text":
      return { color: hex };
    case "shape":
      return { fill: hex };
    case "line":
      return { stroke: hex };
    default:
      return {};
  }
}

/**
 * Apply a brand colour: to the colour of each selected element (text colour, shape fill, line stroke),
 * or to the page background when nothing is selected. Returns what it changed, for feedback.
 */
export function applyBrandColor(store: EditorStore, hex: string): "elements" | "background" | "none" {
  const s = store.getState();
  const ids = s.selectedIds;
  if (ids.length === 0) {
    s.dispatch(setPageBackground(s.activePageId, { kind: "color", color: hex }));
    return "background";
  }
  const before = s.project;
  s.dispatch(updateElements(s.activePageId, ids, (el) => colorPatch(el, hex)));
  return store.getState().project === before ? "none" : "elements";
}

/** Apply a text style to the selected text elements, ignoring anything else in the selection. Returns the count changed. */
export function applyBrandTextStyle(store: EditorStore, style: TextStyleSpec): number {
  const s = store.getState();
  const textIds = s.project.pages
    .find((p) => p.id === s.activePageId)
    ?.elements.filter((e) => e.type === "text" && s.selectedIds.includes(e.id) && !e.locked)
    .map((e) => e.id);
  if (!textIds?.length) return 0;
  const patch = textStylePatch(style, s.project);
  s.dispatch(updateElements(s.activePageId, textIds, patch));
  return textIds.length;
}

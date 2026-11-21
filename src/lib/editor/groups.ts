import { newId } from "@/lib/document/factories";
import type { DesignElement, Page } from "@/lib/document/schema";
import { mapPageElements } from "./commands/elements";
import type { Command } from "./commands/project";

/** Add every member of any group touched by `ids`. Order of `ids` is kept; extra members follow. */
export function expandToGroups(page: Page, ids: readonly string[]): string[] {
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const groups = new Set<string>();
  for (const id of ids) {
    const g = byId.get(id)?.groupId;
    if (g) groups.add(g);
  }
  if (groups.size === 0) return [...ids];
  const out = new Set(ids);
  for (const e of page.elements) if (e.groupId && groups.has(e.groupId) && !e.hidden) out.add(e.id);
  return [...out];
}

/** Members of the group `id` belongs to (just `id` when ungrouped). */
export const groupMembers = (page: Page, id: string): string[] => expandToGroups(page, [id]);

/** Grouping needs at least two unlocked elements. Locked ones are left out, never grouped. */
export function groupableIds(elements: readonly DesignElement[]): string[] {
  return elements.filter((e) => !e.locked).map((e) => e.id);
}

/** Put `ids` in one new group (replacing any group they were in). `groupId` is supplied so callers/tests control it. */
export const groupElements =
  (pageId: string, ids: readonly string[], groupId: string = newId()): Command =>
  (project) => {
    if (ids.length < 2) return project;
    const set = new Set(ids);
    return mapPageElements(project, pageId, (els) => {
      // If part of an older group is selected, the rest of that group joins too, so no orphan "group of one" is left behind.
      const old = new Set(els.filter((e) => set.has(e.id) && e.groupId).map((e) => e.groupId!));
      return els.map((e) => (set.has(e.id) || (e.groupId && old.has(e.groupId)) ? { ...e, groupId } : e));
    });
  };

/** Dissolve every group any of `ids` belongs to. */
export const ungroupElements =
  (pageId: string, ids: readonly string[]): Command =>
  (project) =>
    mapPageElements(project, pageId, (els) => {
      const set = new Set(ids);
      const groups = new Set(els.filter((e) => set.has(e.id) && e.groupId).map((e) => e.groupId!));
      if (groups.size === 0) return els;
      return els.map((e) => {
        if (!e.groupId || !groups.has(e.groupId)) return e;
        const copy = { ...e };
        delete copy.groupId;
        return copy as DesignElement;
      });
    });

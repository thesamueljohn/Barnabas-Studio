import { cloneElements } from "@/lib/document/elements";
import type { DesignElement } from "@/lib/document/schema";
import {
  insertElements,
  moveLayers,
  removeElements,
  updateElements,
  type AlignMode,
  alignElements,
  type LayerMove,
} from "./commands/elements";
import { groupableIds, groupElements, ungroupElements } from "./groups";
import { getActivePage, getSelectedElements } from "./selectors";
import type { EditorStore } from "./store";

/** Add elements to the active page and select them. */
export function addElements(store: EditorStore, elements: DesignElement[]): void {
  const s = store.getState();
  if (elements.length === 0) return;
  s.dispatch(insertElements(s.activePageId, elements));
  s.select(elements.map((e) => e.id));
}

export function deleteSelection(store: EditorStore): void {
  const s = store.getState();
  const targets = getSelectedElements(s).filter((e) => !e.locked);
  if (targets.length === 0) return;
  s.dispatch(removeElements(s.activePageId, targets.map((e) => e.id)));
}

export function duplicateSelection(store: EditorStore): void {
  const s = store.getState();
  const targets = getSelectedElements(s);
  if (targets.length === 0) return;
  addElements(store, cloneElements(targets, 24, 24));
}

/** Copy then delete in one undo step. Locked elements are neither copied nor removed. */
export function cutSelection(store: EditorStore): void {
  const s = store.getState();
  const targets = getSelectedElements(s).filter((e) => !e.locked);
  if (targets.length === 0) return;
  s.setClipboard(structuredClone(targets));
  s.dispatch(removeElements(s.activePageId, targets.map((e) => e.id)));
}

export function groupSelection(store: EditorStore): boolean {
  const s = store.getState();
  const ids = groupableIds(getSelectedElements(s));
  if (ids.length < 2) return false;
  s.dispatch(groupElements(s.activePageId, ids));
  return true;
}

export function ungroupSelection(store: EditorStore): boolean {
  const s = store.getState();
  const before = s.project;
  s.dispatch(ungroupElements(s.activePageId, s.selectedIds));
  s.setEnteredGroup(null);
  return store.getState().project !== before;
}

/** Escape: step out of group editing first, otherwise clear the selection. */
export function escapeSelection(store: EditorStore): void {
  const s = store.getState();
  if (s.enteredGroupId) {
    const page = getActivePage(s.project, s.activePageId);
    const members = page.elements.filter((e) => e.groupId === s.enteredGroupId).map((e) => e.id);
    s.setEnteredGroup(null);
    s.select(members);
    // select() above ran with the group already cleared, so the selection simply becomes the whole group.
    return;
  }
  s.select([]);
}

export function copySelection(store: EditorStore): void {
  const s = store.getState();
  const targets = getSelectedElements(s);
  if (targets.length) s.setClipboard(structuredClone(targets));
}

/** Paste into the active page (works across pages). Repeated pastes cascade. */
export function pasteClipboard(store: EditorStore): void {
  const s = store.getState();
  if (s.clipboard.length === 0) return;
  const clones = cloneElements(s.clipboard, 24, 24);
  addElements(store, clones);
  s.setClipboard(clones.map((c) => structuredClone(c)));
}

export function nudgeSelection(store: EditorStore, dx: number, dy: number): void {
  const s = store.getState();
  const targets = getSelectedElements(s).filter((e) => !e.locked);
  if (targets.length === 0) return;
  s.dispatch(
    updateElements(s.activePageId, targets.map((e) => e.id), (el) => ({ x: el.x + dx, y: el.y + dy })),
    { coalesceKey: `nudge:${s.selectedIds.join(",")}` },
  );
}

export function selectAll(store: EditorStore): void {
  const s = store.getState();
  const page = getActivePage(s.project, s.activePageId);
  s.select(page.elements.filter((e) => !e.hidden && !e.locked).map((e) => e.id));
}

export function reorderSelection(store: EditorStore, move: LayerMove): void {
  const s = store.getState();
  if (s.selectedIds.length) s.dispatch(moveLayers(s.activePageId, s.selectedIds, move));
}

export function alignSelection(store: EditorStore, mode: AlignMode): void {
  const s = store.getState();
  if (!s.selectedIds.length) return;
  s.dispatch(
    alignElements(
      s.activePageId,
      s.selectedIds,
      mode,
      { width: s.project.width, height: s.project.height },
      s.selectedIds.length > 1 ? "selection" : "page",
    ),
  );
}

export function patchSelection(
  store: EditorStore,
  patch: Parameters<typeof updateElements>[2],
  coalesceKey?: string,
): void {
  const s = store.getState();
  if (!s.selectedIds.length) return;
  s.dispatch(updateElements(s.activePageId, s.selectedIds, patch), coalesceKey ? { coalesceKey } : undefined);
}

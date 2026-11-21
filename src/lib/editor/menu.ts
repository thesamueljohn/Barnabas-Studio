import { groupableIds } from "./groups";
import { getSelectedElements } from "./selectors";
import { COMMANDS, displayCombos } from "./shortcuts";
import type { EditorState, EditorStore } from "./store";

export type MenuEntry =
  | { type: "item"; id: string; label: string; combo?: string; run: (store: EditorStore) => void }
  | { type: "separator" };

const find = (id: string) => COMMANDS.find((c) => c.id === id)!;

/** An entry that runs the registered command `id`. */
function item(id: string, label?: string): MenuEntry {
  const c = find(id);
  return { type: "item", id, label: label ?? c.label, combo: c.chords.length ? displayCombos(c)[0] : undefined, run: c.run };
}

/**
 * Right-click menu for the current state. Only actions that apply are included, so there are no dead items:
 * nothing selected offers Paste and Select all; a selection offers editing, arranging, aligning and style.
 */
export function buildContextMenu(state: Pick<EditorState, "project" | "activePageId" | "selectedIds" | "clipboard" | "styleClipboard">): MenuEntry[] {
  const sel = getSelectedElements(state);
  const unlocked = sel.filter((e) => !e.locked);
  const groups: MenuEntry[][] = [];

  if (sel.length === 0) {
    const g: MenuEntry[] = [];
    if (state.clipboard.length > 0) g.push(item("paste"));
    g.push(item("selectAll"));
    return g;
  }

  const edit: MenuEntry[] = [item("copy")];
  if (unlocked.length > 0) edit.push(item("cut"));
  if (state.clipboard.length > 0) edit.push(item("paste"));
  edit.push(item("duplicate"));
  if (sel.length === 1 && sel[0]!.type === "image" && !sel[0]!.locked) edit.push(item("crop"));
  if (unlocked.length > 0) edit.push(item("delete"));
  groups.push(edit);

  const arrange: MenuEntry[] = [];
  if (groupableIds(sel).length >= 2) arrange.push(item("group"));
  if (sel.some((e) => e.groupId)) arrange.push(item("ungroup"));
  arrange.push(item("lock", sel.every((e) => e.locked) ? "Unlock" : "Lock"));
  groups.push(arrange);

  groups.push([item("forward"), item("backward"), item("front"), item("back")]);

  if (unlocked.length > 0) {
    const align: MenuEntry[] = (["left", "center", "right", "top", "middle", "bottom"] as const).map((m) => item(`align-${m}`));
    if (unlocked.filter((e) => !e.hidden).length >= 3) align.push(item("distributeH"), item("distributeV"));
    groups.push(align);
  }

  const style: MenuEntry[] = [];
  if (sel.length === 1) style.push(item("copyStyle"));
  const clip = state.styleClipboard;
  if (clip && unlocked.some((e) => e.type === clip.type)) style.push(item("pasteStyle"));
  if (style.length) groups.push(style);

  return groups.flatMap((g, i) => (i === 0 ? g : [{ type: "separator" } as MenuEntry, ...g]));
}

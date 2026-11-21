import { describe, expect, it } from "vitest";
import { constrainAxis, hitStack, nextInStack, pointInElement, restrictSnap } from "@/lib/canvas/hit";
import { cloneElements, createShapeElement, createTextElement } from "@/lib/document/elements";
import { createProject } from "@/lib/document/factories";
import { insertCopiesBelow, insertElements } from "@/lib/editor/commands/elements";
import { clonePage } from "@/lib/editor/commands/pages";
import { expandToGroups, groupElements, groupableIds, ungroupElements } from "@/lib/editor/groups";
import { COMMANDS, displayCombos, formatKeys, matchCommand, type KeyLike } from "@/lib/editor/shortcuts";
import { cutSelection, escapeSelection, groupSelection, pasteClipboard, ungroupSelection } from "@/lib/editor/actions";
import { createEditorStore } from "@/lib/editor/store";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";
import { projectSchema } from "@/lib/document/schema";

const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
const id = (k: string, mods?: Partial<KeyLike>) => matchCommand(key(k, mods))?.id;

describe("shortcut matching", () => {
  it("maps the Canva-style defaults on Windows (Ctrl) and Mac (Cmd)", () => {
    for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
      expect(id("c", mod)).toBe("copy");
      expect(id("v", mod)).toBe("paste");
      expect(id("x", mod)).toBe("cut");
      expect(id("d", mod)).toBe("duplicate");
      expect(id("a", mod)).toBe("selectAll");
      expect(id("g", mod)).toBe("group");
      expect(id("G", { ...mod, shiftKey: true })).toBe("ungroup");
      expect(id("z", mod)).toBe("undo");
      expect(id("Z", { ...mod, shiftKey: true })).toBe("redo");
      expect(id("y", mod)).toBe("redo");
    }
  });
  it("maps plain keys", () => {
    expect(id("Delete")).toBe("delete");
    expect(id("Backspace")).toBe("delete");
    expect(id("Escape")).toBe("deselect");
    expect(id("?", { shiftKey: true })).toBe("help");
    expect(id("ArrowLeft")).toBe("nudgeLeft");
    expect(id("ArrowLeft", { shiftKey: true })).toBe("nudgeLeftBig");
    expect(id("ArrowDown", { shiftKey: true })).toBe("nudgeDownBig");
  });
  it("does not claim unrelated, Alt, or wrongly-modified keys", () => {
    expect(id("c")).toBeUndefined();
    expect(id("a")).toBeUndefined();
    expect(id("c", { ctrlKey: true, altKey: true })).toBeUndefined();
    expect(id("c", { ctrlKey: true, shiftKey: true })).toBeUndefined();
    expect(id("g")).toBeUndefined();
  });
  it("only repeats commands that make sense to repeat", () => {
    expect(matchCommand(key("d", { ctrlKey: true, repeat: true }))).toBeUndefined();
    expect(matchCommand(key("ArrowRight", { repeat: true }))?.id).toBe("nudgeRight");
  });
  it("has unique ids and no two commands share a chord", () => {
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
    const seen = new Map<string, string>();
    for (const c of COMMANDS)
      for (const ch of c.chords)
        for (const k of ch.keys) {
          const sig = `${k}|${ch.mod ? 1 : 0}|${ch.shift ?? "*"}`;
          expect(seen.get(sig), `${c.id} clashes with ${seen.get(sig)}`).toBeUndefined();
          seen.set(sig, c.id);
        }
  });
  it("formats keys per platform", () => {
    expect(formatKeys("Mod+Shift+Z", false)).toBe("Ctrl+Shift+Z");
    expect(formatKeys("Mod+Shift+Z", true)).toBe("⌘⇧Z");
    expect(displayCombos(COMMANDS.find((c) => c.id === "copy")!)).toEqual(["Mod+C"]);
    expect(displayCombos(COMMANDS.find((c) => c.id === "redo")!)).toEqual(["Mod+Shift+Z", "Mod+Y"]);
  });
});

describe("hit testing and axis lock", () => {
  const box = (x: number, y: number, w: number, h: number, rotation = 0, extra = {}) => ({ ...createShapeElement("rect", { width: 1000, height: 1000 }), x, y, width: w, height: h, rotation, ...extra });
  it("tests points inside rotated boxes about the top-left origin", () => {
    const r = box(100, 100, 100, 50, 90); // rotated 90° clockwise about (100,100): covers x 50..100, y 100..200
    expect(pointInElement(r, { x: 75, y: 150 })).toBe(true);
    expect(pointInElement(r, { x: 150, y: 125 })).toBe(false);
  });
  it("lists the picking stack top-most first, skipping hidden and locked", () => {
    const a = box(0, 0, 100, 100, 0, { id: "a" });
    const b = box(0, 0, 100, 100, 0, { id: "b" });
    const c = box(0, 0, 100, 100, 0, { id: "c", hidden: true });
    const d = box(0, 0, 100, 100, 0, { id: "d", locked: true });
    expect(hitStack([a, b, c, d], { x: 10, y: 10 }).map((e) => e.id)).toEqual(["b", "a"]);
    expect(hitStack([a, b], { x: 500, y: 500 })).toEqual([]);
  });
  it("cycles deterministically downward and wraps", () => {
    const [a, b, c] = ["a", "b", "c"].map((i) => box(0, 0, 10, 10, 0, { id: i }));
    const stack = [c!, b!, a!]; // top-most first
    expect(nextInStack(stack, [])?.id).toBe("c");
    expect(nextInStack(stack, ["c"])?.id).toBe("b");
    expect(nextInStack(stack, ["b"])?.id).toBe("a");
    expect(nextInStack(stack, ["a"])?.id).toBe("c");
    expect(nextInStack(stack, ["a", "b"])?.id).toBe("c"); // multi-selection restarts at the top
    expect(nextInStack([], ["a"])).toBeUndefined();
  });
  it("locks to the dominant axis after a small dead zone and keeps it", () => {
    expect(constrainAxis(2, 1, null)).toEqual({ dx: 2, dy: 1, axis: null });
    expect(constrainAxis(10, 3, null)).toEqual({ dx: 10, dy: 0, axis: "x" });
    expect(constrainAxis(3, -10, null)).toEqual({ dx: 0, dy: -10, axis: "y" });
    expect(constrainAxis(5, 50, "x")).toEqual({ dx: 5, dy: 0, axis: "x" }); // stays locked
  });
  it("drops the snap correction and guides for the locked-out axis", () => {
    const snap = { dx: 3, dy: 4, guides: [{ orientation: "v" as const }, { orientation: "h" as const }] };
    expect(restrictSnap(snap, "x")).toEqual({ dx: 3, dy: 0, guides: [{ orientation: "v" }] });
    expect(restrictSnap(snap, "y")).toEqual({ dx: 0, dy: 4, guides: [{ orientation: "h" }] });
    expect(restrictSnap(snap, null)).toBe(snap);
  });
});

describe("groups", () => {
  const setup = () => {
    let p = createProject({ width: 1000, height: 1000 });
    const els = [0, 1, 2, 3].map((i) => ({ ...createShapeElement("rect", p), x: i * 100, y: 0, id: `e${i}` }));
    p = insertElements(p.pages[0]!.id, els)(p);
    return { p, pid: p.pages[0]!.id };
  };
  it("groups and ungroups, leaving others alone", () => {
    const { p, pid } = setup();
    const g = groupElements(pid, ["e0", "e1"], "G")(p);
    expect(g.pages[0]!.elements.map((e) => e.groupId)).toEqual(["G", "G", undefined, undefined]);
    expect(projectSchema.safeParse(g).success).toBe(true);
    const u = ungroupElements(pid, ["e1"])(g);
    expect(u.pages[0]!.elements.every((e) => e.groupId === undefined)).toBe(true);
    expect("groupId" in u.pages[0]!.elements[0]!).toBe(false);
    expect(ungroupElements(pid, ["e3"])(g)).toBe(g);
  });
  it("needs two or more elements, and never mutates", () => {
    const { p, pid } = setup();
    const snap = structuredClone(p);
    expect(groupElements(pid, ["e0"], "G")(p)).toBe(p);
    groupElements(pid, ["e0", "e1"], "G")(p);
    expect(p).toEqual(snap);
  });
  it("merging into an existing group takes the whole old group along", () => {
    const { p, pid } = setup();
    let g = groupElements(pid, ["e0", "e1"], "G1")(p);
    g = groupElements(pid, ["e1", "e2"], "G2")(g);
    expect(g.pages[0]!.elements.map((e) => e.groupId)).toEqual(["G2", "G2", "G2", undefined]);
  });
  it("expands a selection to whole groups, skipping hidden members", () => {
    const { p, pid } = setup();
    let g = groupElements(pid, ["e0", "e1", "e2"], "G")(p);
    g = { ...g, pages: [{ ...g.pages[0]!, elements: g.pages[0]!.elements.map((e) => (e.id === "e2" ? { ...e, hidden: true } : e)) }] };
    expect(expandToGroups(g.pages[0]!, ["e1"]).sort()).toEqual(["e0", "e1"]);
    expect(expandToGroups(g.pages[0]!, ["e3"])).toEqual(["e3"]);
  });
  it("excludes locked elements from grouping", () => {
    const { p } = setup();
    const els = p.pages[0]!.elements.map((e, i) => ({ ...e, locked: i === 0 }));
    expect(groupableIds(els)).toEqual(["e1", "e2", "e3"]);
  });
  it("copies of a group form a new group, consistently, and never share the old id", () => {
    const { p, pid } = setup();
    const g = groupElements(pid, ["e0", "e1"], "G")(p);
    const copies = cloneElements(g.pages[0]!.elements.slice(0, 3));
    expect(copies[0]!.groupId).toBeDefined();
    expect(copies[0]!.groupId).toBe(copies[1]!.groupId);
    expect(copies[0]!.groupId).not.toBe("G");
    expect(copies[2]!.groupId).toBeUndefined();
    expect(cloneElements(g.pages[0]!.elements.slice(0, 2))[0]!.groupId).not.toBe(copies[0]!.groupId);
    const page = clonePage(g.pages[0]!);
    expect(page.elements[0]!.groupId).not.toBe("G");
  });
  it("old documents without groupId still validate", () => {
    const { p } = setup();
    expect(projectSchema.safeParse(p).success).toBe(true);
  });
});

describe("insertCopiesBelow", () => {
  it("puts each copy directly under its original", () => {
    let p = createProject({ width: 100, height: 100 });
    const els = ["a", "b", "c"].map((i) => ({ ...createShapeElement("rect", p), id: i }));
    p = insertElements(p.pages[0]!.id, els)(p);
    const copy = { ...els[1]!, id: "b2" };
    const next = insertCopiesBelow(p.pages[0]!.id, [["b", copy]])(p);
    expect(next.pages[0]!.elements.map((e) => e.id)).toEqual(["a", "b2", "b", "c"]);
    expect(insertCopiesBelow(p.pages[0]!.id, [])(p)).toBe(p);
  });
});

describe("editor actions", () => {
  const setup = async () => {
    const repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
    const project = await repo.create(createProject({ width: 1000, height: 1000 }));
    const store = createEditorStore(project, repo, 0);
    const pid = project.pages[0]!.id;
    const els = [0, 1, 2].map((i) => ({ ...createTextElement("body", project), id: `t${i}`, x: i * 100 }));
    store.getState().dispatch(insertElements(pid, els));
    return { store, pid };
  };
  const ids = (s: ReturnType<typeof createEditorStore>) => s.getState().project.pages[0]!.elements.map((e) => e.id);

  it("cut removes and copies in one undo step; paste restores copies", async () => {
    const { store } = await setup();
    store.getState().select(["t0", "t1"]);
    const undoDepth = store.getState().history.past.length;
    cutSelection(store);
    expect(ids(store)).toEqual(["t2"]);
    expect(store.getState().clipboard).toHaveLength(2);
    expect(store.getState().history.past.length).toBe(undoDepth + 1);
    pasteClipboard(store);
    expect(ids(store)).toHaveLength(3);
    store.getState().undo();
    store.getState().undo();
    expect(ids(store)).toEqual(["t0", "t1", "t2"]);
  });
  it("cut skips locked elements", async () => {
    const { store, pid } = await setup();
    store.getState().dispatch((p) => ({ ...p, pages: p.pages.map((pg) => ({ ...pg, elements: pg.elements.map((e) => (e.id === "t0" ? { ...e, locked: true } : e)) })) }));
    store.getState().select(["t0", "t1"]);
    cutSelection(store);
    expect(ids(store)).toEqual(["t0", "t2"]);
    expect(pid).toBeTruthy();
  });
  it("group/ungroup act on the selection and undo", async () => {
    const { store } = await setup();
    store.getState().select(["t0"]);
    expect(groupSelection(store)).toBe(false);
    store.getState().select(["t0", "t1"]);
    expect(groupSelection(store)).toBe(true);
    const g = store.getState().project.pages[0]!.elements[0]!.groupId;
    expect(g).toBeDefined();
    expect(store.getState().project.pages[0]!.elements[1]!.groupId).toBe(g);
    expect(ungroupSelection(store)).toBe(true);
    expect(store.getState().project.pages[0]!.elements.some((e) => e.groupId)).toBe(false);
    expect(ungroupSelection(store)).toBe(false);
    store.getState().undo();
    expect(store.getState().project.pages[0]!.elements[0]!.groupId).toBe(g);
  });
  it("group editing: entering is cleared when the selection leaves the group; Escape steps out before deselecting", async () => {
    const { store } = await setup();
    store.getState().select(["t0", "t1"]);
    groupSelection(store);
    const g = store.getState().project.pages[0]!.elements[0]!.groupId!;
    store.getState().setEnteredGroup(g);
    store.getState().select(["t0"]);
    expect(store.getState().enteredGroupId).toBe(g);
    store.getState().select(["t2"]);
    expect(store.getState().enteredGroupId).toBeNull();

    store.getState().setEnteredGroup(g);
    store.getState().select(["t1"]);
    escapeSelection(store);
    expect(store.getState().enteredGroupId).toBeNull();
    expect(store.getState().selectedIds.sort()).toEqual(["t0", "t1"]);
    escapeSelection(store);
    expect(store.getState().selectedIds).toEqual([]);
  });
});

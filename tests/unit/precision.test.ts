import { beforeEach, describe, expect, it } from "vitest";
import { createShapeElement, createTextElement } from "@/lib/document/elements";
import { createProject } from "@/lib/document/factories";
import { copyStyle, distributeSelection, patchSelection, pasteStyle, renameLayer, toggleLockSelection } from "@/lib/editor/actions";
import { alignElements, distributeElements, insertElements } from "@/lib/editor/commands/elements";
import { hasFreeHeight, isAspectLocked, resizePatch } from "@/lib/editor/aspect";
import { buildContextMenu } from "@/lib/editor/menu";
import { createEditorStore } from "@/lib/editor/store";
import { extractStyle, stylePatch } from "@/lib/editor/style";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";
import { projectSchema, type DesignElement } from "@/lib/document/schema";

const canvas = { width: 1000, height: 1000 };
const rect = (id: string, x: number, y: number, w: number, h: number, extra: Partial<DesignElement> = {}) =>
  ({ ...createShapeElement("rect", canvas), id, x, y, width: w, height: h, ...extra }) as DesignElement;

function setup(els: DesignElement[]) {
  let p = createProject({ width: 1000, height: 1000 });
  p = insertElements(p.pages[0]!.id, els)(p);
  return { p, pid: p.pages[0]!.id };
}
const xs = (p: { pages: { elements: DesignElement[] }[] }) => p.pages[0]!.elements.map((e) => e.x);

describe("distribute", () => {
  it("makes gaps equal between the outer elements, which stay put", () => {
    const { p, pid } = setup([rect("a", 0, 0, 100, 50), rect("b", 130, 0, 100, 50), rect("c", 800, 0, 100, 50)]);
    const out = distributeElements(pid, ["a", "b", "c"], "h")(p);
    // span 0..900, widths 300 → gaps (900-300)/2 = 300; b starts at 100+300 = 400
    expect(xs(out)).toEqual([0, 400, 800]);
  });
  it("works vertically, with unsorted input and different sizes", () => {
    const { p, pid } = setup([rect("c", 0, 600, 50, 100), rect("a", 0, 0, 50, 100), rect("b", 0, 150, 50, 200)]);
    const out = distributeElements(pid, ["a", "b", "c"], "v")(p);
    // span 0..700, sizes 400 → gap 150: b at 100+150 = 250
    expect(out.pages[0]!.elements.find((e) => e.id === "b")!.y).toBe(250);
    expect(out.pages[0]!.elements.find((e) => e.id === "a")!.y).toBe(0);
    expect(out.pages[0]!.elements.find((e) => e.id === "c")!.y).toBe(600);
  });
  it("needs three or more unlocked, visible elements and ignores the rest", () => {
    const { p, pid } = setup([rect("a", 0, 0, 10, 10), rect("b", 50, 0, 10, 10), rect("c", 500, 0, 10, 10, { locked: true })]);
    expect(distributeElements(pid, ["a", "b", "c"], "h")(p)).toBe(p);
    expect(distributeElements(pid, ["a", "b"], "h")(p)).toBe(p);
  });
  it("is a no-op when already even, never mutates, and rounds", () => {
    const { p, pid } = setup([rect("a", 0, 0, 100, 10), rect("b", 200, 0, 100, 10), rect("c", 400, 0, 100, 10)]);
    expect(distributeElements(pid, ["a", "b", "c"], "h")(p)).toBe(p);
    const odd = setup([rect("a", 0, 0, 100, 10), rect("b", 111, 0, 100, 10), rect("c", 333, 0, 100, 10)]);
    const snap = structuredClone(odd.p);
    const out = distributeElements(odd.pid, ["a", "b", "c"], "h")(odd.p);
    expect(odd.p).toEqual(snap);
    expect(out.pages[0]!.elements[1]!.x).toBe(Math.round(out.pages[0]!.elements[1]!.x * 100) / 100);
    expect(out.pages[0]!.elements[1]!.x).toBeCloseTo(166.5, 1);
  });
  it("uses rotated bounds", () => {
    const { p, pid } = setup([rect("a", 0, 0, 100, 10), rect("b", 150, 0, 100, 100, { rotation: 90 }), rect("c", 600, 0, 100, 10)]);
    const out = distributeElements(pid, ["a", "b", "c"], "h")(p);
    // b rotated 90° occupies x-100..x about its origin: width 100 → bounds start at x-100
    const b = out.pages[0]!.elements[1]!;
    const left = b.x - 100;
    expect(left - 100).toBeCloseTo(700 - 100 - (left + 100), 1); // gap before == gap after
  });
});

describe("align respects locks and rounds", () => {
  it("does not move locked elements", () => {
    const { p, pid } = setup([rect("a", 10, 10, 100, 100), rect("b", 300, 300, 100, 100, { locked: true })]);
    const out = alignElements(pid, ["a", "b"], "left", canvas, "selection")(p);
    expect(out.pages[0]!.elements.find((e) => e.id === "b")!.x).toBe(300);
    expect(alignElements(pid, ["b"], "left", canvas)(p)).toBe(p);
  });
  it("keeps two-decimal precision", () => {
    const { p, pid } = setup([rect("a", 0.333, 0, 100.1, 10)]);
    expect(alignElements(pid, ["a"], "center", canvas)(p).pages[0]!.elements[0]!.x).toBe(449.95);
  });
});

describe("aspect ratio", () => {
  const img = { type: "image" } as DesignElement;
  it("defaults to locked for images only, and honours an explicit value", () => {
    expect(isAspectLocked(img)).toBe(true);
    expect(isAspectLocked({ type: "shape" })).toBe(false);
    expect(isAspectLocked({ type: "shape", lockAspect: true })).toBe(true);
    expect(isAspectLocked({ type: "image", lockAspect: false })).toBe(false);
    expect(hasFreeHeight({ type: "text" })).toBe(false);
  });
  it("scales the other side when locked and leaves it alone when not", () => {
    const locked = rect("a", 0, 0, 200, 100, { lockAspect: true });
    expect(resizePatch(locked, { width: 300 })).toEqual({ width: 300, height: 150 });
    expect(resizePatch(locked, { height: 50 })).toEqual({ height: 50, width: 100 });
    expect(resizePatch(rect("b", 0, 0, 200, 100), { width: 300 })).toEqual({ width: 300 });
    expect(resizePatch(locked, { width: 333 }).height).toBe(166.5);
  });
});

describe("style copy", () => {
  it("extracts only visual properties", () => {
    const t = { ...createTextElement("quote", canvas), color: "#112233" } as DesignElement;
    const s = extractStyle(t);
    expect(s).toMatchObject({ type: "text", color: "#112233", fontFamily: "Playfair Display", italic: true });
    expect(s).not.toHaveProperty("text");
    expect(s).not.toHaveProperty("x");
    expect(s).not.toHaveProperty("id");
  });
  it("applies only to the same type, clearing properties the source lacks", () => {
    const a = rect("a", 0, 0, 10, 10, { fill: "#ff0000" } as Partial<DesignElement>);
    const b = rect("b", 5, 5, 99, 99);
    const patch = stylePatch(b, extractStyle(a))!;
    expect(patch).toMatchObject({ fill: "#ff0000" });
    expect(patch).not.toHaveProperty("width");
    expect(stylePatch(createTextElement("body", canvas), extractStyle(a))).toBeNull();
    const withShadow = { ...createTextElement("body", canvas), shadow: { color: "#000000", blur: 4, offsetX: 0, offsetY: 1, opacity: 0.5 } } as DesignElement;
    const plain = createTextElement("body", canvas) as DesignElement;
    expect(stylePatch(withShadow, extractStyle(plain))).toHaveProperty("shadow", undefined);
  });
});

describe("actions and the lock guard", () => {
  let repo: DexieProjectRepository;
  beforeEach(() => {
    repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
  });
  async function store(els: DesignElement[]) {
    const project = await repo.create(createProject({ width: 1000, height: 1000 }));
    const s = createEditorStore(project, repo, 0);
    s.getState().dispatch(insertElements(project.pages[0]!.id, els));
    return s;
  }
  const el = (s: ReturnType<typeof createEditorStore>, id: string) => s.getState().project.pages[0]!.elements.find((e) => e.id === id)!;

  it("inspector edits skip locked elements, but unlocking works", async () => {
    const s = await store([rect("a", 10, 10, 100, 100, { locked: true }), rect("b", 10, 10, 100, 100)]);
    s.getState().select(["a", "b"]);
    patchSelection(s, { x: 500 });
    expect(el(s, "a").x).toBe(10);
    expect(el(s, "b").x).toBe(500);
    s.getState().select(["a"]);
    toggleLockSelection(s);
    expect(el(s, "a").locked).toBe(false);
    patchSelection(s, { x: 700 });
    expect(el(s, "a").x).toBe(700);
  });
  it("lock toggles the whole selection and undoes in one step", async () => {
    const s = await store([rect("a", 0, 0, 10, 10), rect("b", 0, 0, 10, 10, { locked: true })]);
    s.getState().select(["a", "b"]);
    toggleLockSelection(s); // mixed → lock all
    expect([el(s, "a").locked, el(s, "b").locked]).toEqual([true, true]);
    toggleLockSelection(s);
    expect([el(s, "a").locked, el(s, "b").locked]).toEqual([false, false]);
    s.getState().undo();
    expect([el(s, "a").locked, el(s, "b").locked]).toEqual([true, true]);
  });
  it("copy/paste style: same type only, skips locked, one undo step", async () => {
    const s = await store([rect("a", 0, 0, 10, 10, { fill: "#ff0000", cornerRadius: 12 } as Partial<DesignElement>), rect("b", 0, 0, 10, 10), rect("c", 0, 0, 10, 10, { locked: true }), createTextElement("body", canvas) as DesignElement]);
    s.getState().select(["a"]);
    expect(copyStyle(s)).toBe(true);
    const text = s.getState().project.pages[0]!.elements[3]!;
    s.getState().select(["b", "c", text.id]);
    expect(pasteStyle(s)).toBe(1);
    expect(el(s, "b")).toMatchObject({ fill: "#ff0000", cornerRadius: 12, width: 10 });
    expect(el(s, "c")).not.toMatchObject({ fill: "#ff0000" });
    s.getState().undo();
    expect(el(s, "b")).not.toMatchObject({ fill: "#ff0000" });
    expect(projectSchema.safeParse(s.getState().project).success).toBe(true);
  });
  it("paste style does nothing without a copied style", async () => {
    const s = await store([rect("a", 0, 0, 10, 10)]);
    s.getState().select(["a"]);
    expect(pasteStyle(s)).toBe(0);
  });
  it("renames layers, trims, caps, and clears with an empty name", async () => {
    const s = await store([rect("a", 0, 0, 10, 10)]);
    renameLayer(s, "a", "  Hero box  ");
    expect(el(s, "a").layerName).toBe("Hero box");
    renameLayer(s, "a", "x".repeat(200));
    expect(el(s, "a").layerName).toHaveLength(80);
    renameLayer(s, "a", "   ");
    expect(el(s, "a").layerName).toBeUndefined();
    expect(projectSchema.safeParse(s.getState().project).success).toBe(true);
  });
  it("distributeSelection needs three selected", async () => {
    const s = await store([rect("a", 0, 0, 100, 10), rect("b", 130, 0, 100, 10), rect("c", 800, 0, 100, 10)]);
    s.getState().select(["a", "b"]);
    distributeSelection(s, "h");
    expect(el(s, "b").x).toBe(130);
    s.getState().select(["a", "b", "c"]);
    distributeSelection(s, "h");
    expect(el(s, "b").x).toBe(400);
  });
});

describe("context menu model", () => {
  const state = (over: Record<string, unknown> = {}, els: DesignElement[] = []) => {
    const { p } = setup(els);
    return { project: p, activePageId: p.pages[0]!.id, selectedIds: [] as string[], clipboard: [] as DesignElement[], styleClipboard: null, ...over } as Parameters<typeof buildContextMenu>[0];
  };
  const ids = (entries: ReturnType<typeof buildContextMenu>) => entries.flatMap((e) => (e.type === "item" ? [e.id] : []));

  it("offers only Select all when nothing is selected and nothing copied; Paste once there's a clipboard", () => {
    expect(ids(buildContextMenu(state()))).toEqual(["selectAll"]);
    expect(ids(buildContextMenu(state({ clipboard: [rect("x", 0, 0, 1, 1)] })))).toEqual(["paste", "selectAll"]);
  });
  it("single element: edit, lock, order, align, copy style; no group or distribute", () => {
    const a = rect("a", 0, 0, 10, 10);
    const list = ids(buildContextMenu(state({ selectedIds: ["a"] }, [a])));
    expect(list).toEqual(expect.arrayContaining(["copy", "cut", "duplicate", "delete", "lock", "forward", "front", "align-left", "copyStyle"]));
    expect(list).not.toContain("group");
    expect(list).not.toContain("ungroup");
    expect(list).not.toContain("distributeH");
    expect(list).not.toContain("paste");
    expect(list).not.toContain("pasteStyle");
  });
  it("multi-selection adds Group and (for three) Distribute; grouped ones add Ungroup; style paste only when types match", () => {
    const els = [rect("a", 0, 0, 10, 10, { groupId: "G" }), rect("b", 0, 0, 10, 10, { groupId: "G" }), rect("c", 0, 0, 10, 10)];
    const two = ids(buildContextMenu(state({ selectedIds: ["a", "b"] }, els)));
    expect(two).toContain("group");
    expect(two).toContain("ungroup");
    expect(two).not.toContain("distributeH");
    expect(two).not.toContain("copyStyle");
    const three = ids(buildContextMenu(state({ selectedIds: ["a", "b", "c"], styleClipboard: { type: "shape" } }, els)));
    expect(three).toEqual(expect.arrayContaining(["distributeH", "distributeV", "pasteStyle"]));
    expect(ids(buildContextMenu(state({ selectedIds: ["a"], styleClipboard: { type: "text" } }, els)))).not.toContain("pasteStyle");
  });
  it("locked selections can be copied/unlocked but not cut, deleted or aligned", () => {
    const list = ids(buildContextMenu(state({ selectedIds: ["a"] }, [rect("a", 0, 0, 10, 10, { locked: true })])));
    expect(list).toContain("copy");
    expect(list).toContain("lock");
    for (const gone of ["cut", "delete", "align-left", "distributeH"]) expect(list).not.toContain(gone);
    const entries = buildContextMenu(state({ selectedIds: ["a"] }, [rect("a", 0, 0, 10, 10, { locked: true })]));
    expect(entries.find((e) => e.type === "item" && e.id === "lock")).toMatchObject({ label: "Unlock" });
  });
  it("never starts, ends or doubles separators", () => {
    const entries = buildContextMenu(state({ selectedIds: ["a"] }, [rect("a", 0, 0, 10, 10, { locked: true })]));
    expect(entries[0]!.type).toBe("item");
    expect(entries.at(-1)!.type).toBe("item");
    entries.forEach((e, i) => e.type === "separator" && expect(entries[i + 1]!.type).toBe("item"));
  });
});

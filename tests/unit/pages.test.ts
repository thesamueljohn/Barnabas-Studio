import { beforeEach, describe, expect, it } from "vitest";
import { createPage, createProject } from "@/lib/document/factories";
import { createTextElement } from "@/lib/document/elements";
import { clonePage, deletePage, duplicatePage, insertPage, insertPages, movePage, reconcileActivePage } from "@/lib/editor/commands/pages";
import { insertElements } from "@/lib/editor/commands/elements";
import { createEditorStore } from "@/lib/editor/store";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";

const three = () => createProject({ width: 1080, height: 1080, kind: "carousel", pageCount: 3 });
const ids = (p: { pages: { id: string }[] }) => p.pages.map((x) => x.id);

describe("page commands", () => {
  it("inserts a page after a given index, and at the end by default", () => {
    const p = three();
    const page = createPage("#123456");
    expect(ids(insertPage(page, 1)(p))).toEqual([p.pages[0]!.id, page.id, p.pages[1]!.id, p.pages[2]!.id]);
    expect(insertPage(page)(p).pages.at(-1)).toBe(page);
    expect(insertPage(page, 99)(p).pages.at(-1)).toBe(page);
  });

  it("inserts several pages in order", () => {
    const p = three();
    const a = createPage();
    const b = createPage();
    expect(ids(insertPages([a, b], 1)(p))).toEqual([p.pages[0]!.id, a.id, b.id, p.pages[1]!.id, p.pages[2]!.id]);
    expect(insertPages([], 1)(p)).toBe(p);
  });

  it("duplicates with fresh ids and independent elements", () => {
    let p = three();
    const first = p.pages[0]!;
    p = insertElements(first.id, [createTextElement("body", p)])(p);
    const source = p.pages[0]!;
    const copy = clonePage(source);
    const next = duplicatePage(source.id, copy)(p);

    expect(next.pages).toHaveLength(4);
    expect(next.pages[1]).toBe(copy);
    expect(copy.id).not.toBe(source.id);
    expect(copy.elements[0]!.id).not.toBe(source.elements[0]!.id);
    expect(copy.elements[0]).toMatchObject({ type: "text", text: (source.elements[0] as { text: string }).text });
    expect(duplicatePage("missing", copy)(p)).toBe(p);
  });

  it("deletes a page but never the last one", () => {
    const p = three();
    const gone = p.pages[1]!.id;
    expect(ids(deletePage(gone)(p))).toEqual([p.pages[0]!.id, p.pages[2]!.id]);
    expect(deletePage("missing")(p)).toBe(p);
    const single = createProject({ width: 100, height: 100 });
    expect(deletePage(single.pages[0]!.id)(single)).toBe(single);
  });

  it("moves pages and clamps the target", () => {
    const p = three();
    const [a, b, c] = ids(p);
    expect(ids(movePage(a!, 2)(p))).toEqual([b, c, a]);
    expect(ids(movePage(c!, 0)(p))).toEqual([c, a, b]);
    expect(ids(movePage(a!, 99)(p))).toEqual([b, c, a]);
    expect(movePage(b!, 1)(p)).toBe(p);
    expect(movePage("missing", 0)(p)).toBe(p);
  });

  it("never mutates its input", () => {
    const p = three();
    const snapshot = structuredClone(p);
    movePage(p.pages[0]!.id, 2)(p);
    deletePage(p.pages[1]!.id)(p);
    insertPage(createPage(), 0)(p);
    expect(p).toEqual(snapshot);
  });

  it("keeps the active page, or lands on the page now at the old position", () => {
    const p = three();
    const [a, b, c] = ids(p);
    expect(reconcileActivePage(b!, p, deletePage(a!)(p))).toBe(b);
    expect(reconcileActivePage(b!, p, deletePage(b!)(p))).toBe(c);
    expect(reconcileActivePage(c!, p, deletePage(c!)(p))).toBe(b);
  });
});

describe("page commands through the store", () => {
  let repo: DexieProjectRepository;
  beforeEach(() => {
    repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
  });

  it("moves the active page off a deleted page, and undo restores it", async () => {
    const project = await repo.create(three());
    const store = createEditorStore(project, repo, 0);
    const [a, b, c] = ids(project);
    store.getState().setActivePage(b!);

    store.getState().dispatch(deletePage(b!));
    expect(store.getState().activePageId).toBe(c);

    store.getState().undo();
    expect(ids(store.getState().project)).toEqual([a, b, c]);
    expect(store.getState().activePageId).toBe(c); // still valid, so it stays
  });

  it("persists page changes", async () => {
    const project = await repo.create(three());
    const store = createEditorStore(project, repo, 0);
    store.getState().dispatch(movePage(project.pages[0]!.id, 2));
    await store.getState().flush();
    const saved = await repo.get(project.id);
    expect(saved!.pages.at(-1)!.id).toBe(project.pages[0]!.id);
  });
});

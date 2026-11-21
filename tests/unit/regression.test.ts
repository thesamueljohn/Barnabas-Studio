import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createShapeElement, createTextElement, createFrameElement } from "@/lib/document/elements";
import { createProject } from "@/lib/document/factories";
import { migrateAndValidate } from "@/lib/document/migrations";
import { projectSchema, type DesignElement, type Project } from "@/lib/document/schema";
import { addElements, alignSelection, deleteSelection, distributeSelection, duplicateSelection, groupSelection, nudgeSelection, pasteStyle, copyStyle, reorderSelection, selectAll, toggleLockSelection, ungroupSelection } from "@/lib/editor/actions";
import { clonePage, deletePage, duplicatePage, insertPage, movePage } from "@/lib/editor/commands/pages";
import { fillShapeWithImage, swapImageAsset } from "@/lib/editor/commands/elements";
import { setPageBackground, renameProject } from "@/lib/editor/commands/project";
import { watchHistory, watchSaving } from "@/lib/editor/feedback";
import { COMMANDS, matchCommand } from "@/lib/editor/shortcuts";
import { createEditorStore, nextZoom, ZOOM_STEPS } from "@/lib/editor/store";
import { createPage } from "@/lib/document/factories";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";
import type { ProjectRepository } from "@/lib/persistence/repository";

const fixture = () => JSON.parse(readFileSync(join(__dirname, "../fixtures/legacy-phase2-project.json"), "utf8")) as Project;
let repo: DexieProjectRepository;
beforeEach(() => {
  repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
});

describe("documents saved by earlier versions still open", () => {
  it("validates and migrates untouched, keeping every field", () => {
    const raw = fixture();
    const doc = migrateAndValidate(structuredClone(raw));
    expect(doc).toEqual(raw);
    expect(doc.pages).toHaveLength(2);
    expect(doc.pages[0]!.elements.map((e) => e.type)).toEqual(["shape", "text", "line", "image", "text"]);
  });
  it("round-trips through storage, then edits and saves cleanly", async () => {
    const created = await repo.create(migrateAndValidate(fixture()));
    const store = createEditorStore((await repo.get(created.id))!, repo, 0);
    store.getState().select(["e1"]);
    nudgeSelection(store, 10, 0);
    store.getState().dispatch(renameProject("Edited legacy"));
    await store.getState().flush();
    const saved = (await repo.get(created.id))!;
    expect(saved.name).toBe("Edited legacy");
    expect(saved.pages[0]!.elements[0]).toMatchObject({ id: "e1", x: 110, cornerRadius: 24 });
    expect(saved.pages[0]!.elements[3]).toMatchObject({ type: "image", assetId: "asset-that-was-deleted", zoom: 1.5, rotation: 10 }); // missing asset kept, not dropped
    expect(projectSchema.safeParse(saved).success).toBe(true);
  });
  it("new optional features can be added to a legacy document and removed again", () => {
    let p = migrateAndValidate(fixture());
    const pid = p.pages[0]!.id;
    p = swapImageAsset(pid, "e4", "cut", { originalAssetId: "asset-that-was-deleted" })(p);
    expect(projectSchema.safeParse(p).success).toBe(true);
    p = swapImageAsset(pid, "e4", "asset-that-was-deleted", null)(p);
    expect(p.pages[0]!.elements[3]).toEqual(fixture().pages[0]!.elements[3]);
  });
});

describe("undo and redo are exact", () => {
  it("a long mixed session can be undone to the start and redone to the end without drift", async () => {
    const project = await repo.create(migrateAndValidate(fixture()));
    const store = createEditorStore(project, repo, 0);
    const initial = structuredClone(store.getState().project);
    const pid = () => store.getState().activePageId;
    const steps: (() => void)[] = [
      () => addElements(store, [createShapeElement("rect", project), createShapeElement("ellipse", project), createShapeElement("circle", project)]),
      () => selectAll(store),
      () => alignSelection(store, "left"),
      () => distributeSelection(store, "h"),
      () => groupSelection(store),
      () => nudgeSelection(store, 7, -3),
      () => duplicateSelection(store),
      () => reorderSelection(store, "back"),
      () => ungroupSelection(store),
      () => toggleLockSelection(store),
      () => store.getState().dispatch(setPageBackground(pid(), { kind: "color", color: "#123456" })),
      () => store.getState().dispatch(renameProject("Renamed")),
      () => {
        const p = createPage("#abcdef");
        store.getState().dispatch(insertPage(p, 1));
      },
      () => store.getState().dispatch(duplicatePage(store.getState().project.pages[0]!.id, clonePage(store.getState().project.pages[0]!))),
      () => store.getState().dispatch(movePage(store.getState().project.pages[2]!.id, 0)),
      () => {
        store.getState().select(["e1"]);
        copyStyle(store);
        store.getState().select(["e1"]);
        pasteStyle(store);
      },
      () => store.getState().dispatch(fillShapeWithImage(pid(), createFrameElement("rect", project).id, { assetId: "x", name: "x" })), // no such shape: must be a no-op
      () => {
        store.getState().select(["e5"]);
        deleteSelection(store); // locked: skipped
        store.getState().select(["e6"]);
      },
      () => store.getState().dispatch(deletePage(store.getState().project.pages[1]!.id)),
    ];
    const snapshots: Project[] = [structuredClone(store.getState().project)];
    for (const step of steps) {
      step();
      snapshots.push(structuredClone(store.getState().project));
    }
    const final = structuredClone(store.getState().project);
    expect(final).not.toEqual(initial);

    // Undo everything: each step lands on exactly the state before it.
    const states: Project[] = [];
    while (store.getState().history.past.length > 0) {
      store.getState().undo();
      states.push(structuredClone(store.getState().project));
    }
    expect(store.getState().project).toEqual(initial);
    for (const st of states) expect(snapshots.some((snap) => JSON.stringify(snap) === JSON.stringify(st))).toBe(true); // every undone state was a real earlier state

    while (store.getState().history.future.length > 0) store.getState().redo();
    expect(store.getState().project).toEqual(final);
    expect(projectSchema.safeParse(store.getState().project).success).toBe(true);

    // Redo is dropped by a new edit, and the new edit is itself exactly undoable.
    store.getState().undo();
    store.getState().dispatch(renameProject("Different branch"));
    expect(store.getState().history.future).toHaveLength(0);
    store.getState().undo();
    expect(store.getState().project.name).not.toBe("Different branch");
  });

  it("the autosaved copy always matches the editor after undo/redo", async () => {
    const project = await repo.create(createProject({ width: 500, height: 500 }));
    const store = createEditorStore(project, repo, 0);
    addElements(store, [{ ...createTextElement("body", project), text: "one" } as DesignElement]);
    store.getState().dispatch(renameProject("Two"));
    await store.getState().flush();
    store.getState().undo();
    await store.getState().flush();
    expect((await repo.get(project.id))!.name).toBe(project.name);
    store.getState().redo();
    await store.getState().flush();
    expect((await repo.get(project.id))!.name).toBe("Two");
  });
});

describe("feedback watchers", () => {
  it("announce undo and redo but not ordinary edits, even when exactly one step was undone", async () => {
    const project = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(project, repo, 0);
    const events: string[] = [];
    watchHistory(store, { undone: () => events.push("undo"), redone: () => events.push("redo") });
    store.getState().dispatch(renameProject("A"));
    store.getState().dispatch(renameProject("B"));
    expect(events).toEqual([]);
    store.getState().undo();
    store.getState().redo();
    store.getState().undo();
    store.getState().dispatch(renameProject("C")); // a new edit with exactly one redo step pending: not "redo"
    expect(events).toEqual(["undo", "redo", "undo"]);
  });
  it("silent edits (measurements) and no-ops are not reported", async () => {
    const project = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(project, repo, 0);
    const events: string[] = [];
    watchHistory(store, { undone: () => events.push("undo"), redone: () => events.push("redo") });
    store.getState().dispatch(renameProject("A"), { history: false });
    store.getState().undo();
    expect(events).toEqual([]);
  });
  it("report a failed save once, a recovery once, and nothing in between", async () => {
    let fail = true;
    const flaky: ProjectRepository = {
      ...repo,
      create: repo.create.bind(repo),
      get: repo.get.bind(repo),
      list: repo.list.bind(repo),
      rename: repo.rename.bind(repo),
      duplicate: repo.duplicate.bind(repo),
      remove: repo.remove.bind(repo),
      save: async (p) => {
        if (fail) throw new Error("Browser storage is full.");
        return repo.save(p);
      },
    };
    const project = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(project, flaky, 0);
    const events: string[] = [];
    watchSaving(store, { failed: (m) => events.push(`failed:${m}`), recovered: () => events.push("recovered") });
    store.getState().dispatch(renameProject("A"));
    await store.getState().flush();
    store.getState().dispatch(renameProject("B")); // still failing: no second report
    await store.getState().flush();
    expect(store.getState().saveStatus).toBe("error");
    expect(events).toEqual(["failed:Browser storage is full."]);
    fail = false;
    await store.getState().retrySave();
    expect(store.getState().saveStatus).toBe("saved");
    expect(events).toEqual(["failed:Browser storage is full.", "recovered"]);
    expect((await repo.get(project.id))!.name).toBe("B");
  });
});

describe("zoom steps and shortcuts", () => {
  it("steps through presets in both directions and stops at the ends", () => {
    expect(nextZoom(1, 1)).toBe(1.25);
    expect(nextZoom(1, -1)).toBe(0.75);
    expect(nextZoom(0.4, 1)).toBe(0.5);
    expect(nextZoom(0.4, -1)).toBe(0.33);
    expect(nextZoom(4, 1)).toBeNull();
    expect(nextZoom(0.1, -1)).toBeNull();
    expect(ZOOM_STEPS[0]).toBeLessThan(ZOOM_STEPS[ZOOM_STEPS.length - 1]!);
  });
  it("Ctrl/Cmd + = + - 1 0 map to the zoom commands without clashing", () => {
    const k = (key: string, shiftKey = false) => matchCommand({ key, ctrlKey: true, metaKey: false, shiftKey, altKey: false })?.id;
    expect(k("=")).toBe("zoomIn");
    expect(k("+", true)).toBe("zoomIn");
    expect(k("-")).toBe("zoomOut");
    expect(k("1")).toBe("zoom100");
    expect(k("0")).toBe("fit");
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
  });
  it("zoom commands change the store's zoom", async () => {
    const project = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(project, repo, 0);
    COMMANDS.find((c) => c.id === "zoom100")!.run(store);
    expect(store.getState().zoom).toBe(1);
    COMMANDS.find((c) => c.id === "zoomIn")!.run(store);
    expect(store.getState().zoom).toBe(1.25);
    COMMANDS.find((c) => c.id === "zoomOut")!.run(store);
    COMMANDS.find((c) => c.id === "zoomOut")!.run(store);
    expect(store.getState().zoom).toBe(0.75);
  });
});

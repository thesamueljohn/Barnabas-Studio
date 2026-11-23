import { beforeEach, describe, expect, it } from "vitest";
import { createProject } from "@/lib/document/factories";
import { renameProject, setPageBackground } from "@/lib/editor/commands/project";
import { createEditorStore } from "@/lib/editor/store";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";
import { StudioDB } from "@/lib/persistence/dexie/db";

let repo: DexieProjectRepository;
beforeEach(() => {
  repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
});

describe("editor store", () => {
  it("dispatches commands, undoes and redoes", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(p, repo, 0);
    const pageId = p.pages[0]!.id;

    store.getState().dispatch(setPageBackground(pageId, { kind: "color", color: "#112233" }));
    expect(store.getState().project.pages[0]!.background).toEqual({ kind: "color", color: "#112233" });

    store.getState().undo();
    expect(store.getState().project.pages[0]!.background).toEqual({ kind: "color", color: "#ffffff" });

    store.getState().redo();
    expect(store.getState().project.pages[0]!.background).toEqual({ kind: "color", color: "#112233" });
  });

  it("ignores no-op commands and clears redo on new change", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100, name: "A" }));
    const store = createEditorStore(p, repo, 0);
    store.getState().dispatch(renameProject("A"));
    expect(store.getState().history.past).toHaveLength(0);

    store.getState().dispatch(renameProject("B"));
    store.getState().undo();
    store.getState().dispatch(renameProject("C"));
    expect(store.getState().history.future).toHaveLength(0);
  });

  it("autosaves to the repository and reports status", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(p, repo, 0);
    store.getState().dispatch(renameProject("Saved name"));
    expect(store.getState().saveStatus).toBe("unsaved"); // changed, autosave not started
    const flushing = store.getState().flush();
    expect(store.getState().saveStatus).toBe("saving"); // write in flight
    await flushing;
    await store.getState().flush();
    expect(store.getState().saveStatus).toBe("saved");
    expect((await repo.get(p.id))!.name).toBe("Saved name");
  });

  it("surfaces storage failures instead of swallowing them", async () => {
    const p = createProject({ width: 100, height: 100 });
    const failing = { ...repo, save: async () => { throw new Error("quota"); } } as unknown as DexieProjectRepository;
    const store = createEditorStore(p, failing, 0);
    store.getState().dispatch(renameProject("X"));
    await store.getState().flush();
    expect(store.getState().saveStatus).toBe("error");
    expect(store.getState().saveError).toBe("quota");
  });
});

describe("history coalescing", () => {
  it("merges rapid same-key dispatches into one undo step", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(p, repo, 0);
    const id = p.pages[0]!.id;
    for (const color of ["#111111", "#222222", "#333333"]) {
      store.getState().dispatch(setPageBackground(id, { kind: "color", color }), { coalesceKey: `bg:${id}` });
    }
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().project.pages[0]!.background).toEqual({ kind: "color", color: "#ffffff" });
  });

  it("does not merge different keys", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(p, repo, 0);
    const id = p.pages[0]!.id;
    store.getState().dispatch(setPageBackground(id, { kind: "color", color: "#111111" }), { coalesceKey: "a" });
    store.getState().dispatch(renameProject("Other"), { coalesceKey: "b" });
    expect(store.getState().history.past).toHaveLength(2);
  });
});

describe("zoom", () => {
  it("clamps and switches between fit and custom", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    const store = createEditorStore(p, repo, 0);
    expect(store.getState().zoomMode).toBe("fit");
    store.getState().setZoom(100);
    expect(store.getState().zoom).toBe(4);
    expect(store.getState().zoomMode).toBe("custom");
    store.getState().fitToScreen();
    expect(store.getState().zoomMode).toBe("fit");
  });
});

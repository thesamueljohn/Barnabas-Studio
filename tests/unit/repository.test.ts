import { beforeEach, describe, expect, it } from "vitest";
import { DocumentError } from "@/lib/document/migrations";
import { createProject } from "@/lib/document/factories";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";

let db: StudioDB;
let repo: DexieProjectRepository;
beforeEach(() => {
  db = new StudioDB(`test-${Math.random()}`);
  repo = new DexieProjectRepository(db);
});

describe("DexieProjectRepository", () => {
  it("create → get → list", async () => {
    const p = await repo.create(createProject({ name: "One", width: 1080, height: 1080 }));
    expect(await repo.get(p.id)).toEqual(p);
    const list = await repo.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: p.id, name: "One", pageCount: 1 });
  });

  it("returns null for unknown ids", async () => {
    expect(await repo.get("nope")).toBeNull();
  });

  it("renames, ignoring blank names", async () => {
    const p = await repo.create(createProject({ name: "Old", width: 100, height: 100 }));
    await repo.rename(p.id, "  New  ");
    expect((await repo.get(p.id))!.name).toBe("New");
    await repo.rename(p.id, "   ");
    expect((await repo.get(p.id))!.name).toBe("New");
  });

  it("duplicates into an independent project", async () => {
    const p = await repo.create(createProject({ name: "Orig", width: 100, height: 100 }));
    const copy = await repo.duplicate(p.id);
    expect(copy.id).not.toBe(p.id);
    expect(copy.name).toBe("Orig (copy)");
    expect(await repo.list()).toHaveLength(2);
  });

  it("deletes", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    await repo.remove(p.id);
    expect(await repo.list()).toHaveLength(0);
  });

  it("filters by search and kind", async () => {
    await repo.create(createProject({ name: "Sunday Quote", width: 100, height: 100 }));
    await repo.create(createProject({ name: "Weekly Carousel", kind: "carousel", width: 100, height: 100 }));
    expect(await repo.list({ search: "quote" })).toHaveLength(1);
    expect(await repo.list({ kind: "carousel" })).toHaveLength(1);
    expect(await repo.list({ kind: "all", search: "zzz" })).toHaveLength(0);
  });

  it("flags corrupted stored documents instead of crashing", async () => {
    const p = await repo.create(createProject({ width: 100, height: 100 }));
    await db.projects.update(p.id, { doc: { broken: true } });
    await expect(repo.get(p.id)).rejects.toBeInstanceOf(DocumentError);
  });
});

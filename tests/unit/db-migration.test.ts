import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { createProject } from "@/lib/document/factories";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieAssetRepository } from "@/lib/persistence/dexie/assetRepo";
import { DexieFileLinkRepository } from "@/lib/persistence/dexie/fileLinkRepo";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";
import { DexieAuthRepository, DexieSyncRepository } from "@/lib/persistence/dexie/syncRepo";

/** Schemas exactly as v4 of the app (before V3) declared them. */
function legacyV4(name: string) {
  const db = new Dexie(name);
  db.version(1).stores({ projects: "id, kind, updatedAt, name" });
  db.version(2).stores({ projects: "id, kind, updatedAt, name", assets: "id, kind, createdAt", thumbnails: "id" });
  db.version(3).stores({ projects: "id, kind, updatedAt, name", assets: "id, kind, createdAt", thumbnails: "id", brandKits: "id" });
  db.version(4).stores({ projects: "id, kind, updatedAt, name", assets: "id, kind, createdAt", thumbnails: "id", brandKits: "id", bulkJobs: "id, updatedAt" });
  return db;
}

describe("database upgrades", () => {
  it("opening a pre-V3 database keeps every project, asset, thumbnail, brand kit and bulk job, and adds the new tables empty", async () => {
    const name = `legacy-${Math.random()}`;
    const old = legacyV4(name);
    const p = createProject({ name: "Existing design", width: 1080, height: 1080 });
    await old.table("projects").add({ id: p.id, name: p.name, kind: p.kind, updatedAt: p.updatedAt, createdAt: p.createdAt, width: 1080, height: 1080, pageCount: 1, doc: p });
    await old.table("assets").add({ id: "a1", kind: "image", name: "pic", mime: "image/png", size: 3, createdAt: 1, width: 4, height: 4, blob: new Blob(["abc"]) });
    await old.table("assets").add({ id: "f1", kind: "font", name: "My Font", mime: "font/woff2", size: 3, createdAt: 2, blob: new Blob(["xyz"]) });
    await old.table("thumbnails").add({ id: p.id, dataUrl: "data:,x", updatedAt: 1 });
    await old.table("brandKits").add({ id: "kit", doc: { colors: [] } });
    await old.table("bulkJobs").add({ id: "job1", updatedAt: 1 });
    old.close();

    const db = new StudioDB(name);
    const projects = new DexieProjectRepository(db);
    expect(await projects.get(p.id)).toEqual(p);
    expect((await projects.list()).map((x) => x.name)).toEqual(["Existing design"]);
    const assets = new DexieAssetRepository(db);
    expect((await assets.list("image")).map((a) => a.id)).toEqual(["a1"]);
    const font = await assets.get("f1");
    expect(font?.name).toBe("My Font");
    expect(font?.fontSource).toBeUndefined(); // old uploaded fonts simply carry no V3 metadata
    expect(await (await assets.get("a1"))!.blob.text()).toBe("abc");
    expect(await db.thumbnails.count()).toBe(1);
    expect(await db.brandKits.count()).toBe(1);
    expect(await db.bulkJobs.count()).toBe(1);

    // New tables exist and are empty, and work.
    expect(await new DexieFileLinkRepository(db).list()).toEqual([]);
    const sync = new DexieSyncRepository(db);
    expect(await sync.listLinks()).toEqual([]);
    expect(await sync.listJobs()).toEqual([]);
    expect(await new DexieAuthRepository(db).get("google-drive")).toBeNull();
    db.close();
  });

  it("sync and auth repositories round-trip, dedupe jobs and clean up", async () => {
    const db = new StudioDB(`sync-${Math.random()}`);
    const sync = new DexieSyncRepository(db);
    await sync.putLink({ projectId: "p", providerId: "google-drive", remoteId: "r", remoteRevision: "3", lastSyncedHash: "h", lastSyncedAt: 5, state: "synced" });
    expect(await sync.getLink("p")).toMatchObject({ remoteId: "r", state: "synced" });
    const a = await sync.enqueue("p", "google-drive", 1);
    const b = await sync.enqueue("p", "google-drive", 2);
    expect(b.id).toBe(a.id);
    expect(await sync.listJobs()).toHaveLength(1);
    await sync.updateJob({ ...a, attempts: 2, nextAttemptAt: 99, lastError: "offline" });
    expect((await sync.listJobs())[0]).toMatchObject({ attempts: 2, nextAttemptAt: 99 });
    await sync.removeJob(a.id);
    await sync.removeLink("p");
    expect(await sync.listJobs()).toEqual([]);
    expect(await sync.getLink("p")).toBeNull();
    const auth = new DexieAuthRepository(db);
    await auth.put("google-drive", { accessToken: "x" });
    expect(await auth.get("google-drive")).toEqual({ accessToken: "x" });
    await auth.remove("google-drive");
    expect(await auth.get("google-drive")).toBeNull();
    db.close();
  });
});

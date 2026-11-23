import { describe, expect, it } from "vitest";
import { createProject } from "@/lib/document/factories";
import type { Project } from "@/lib/document/schema";
import type { SyncJob, SyncLink, SyncRepository } from "@/lib/persistence/repository";
import { ProviderError, type RemoteFile, type StorageProvider } from "@/lib/storage/provider";
import { backoffMs, decideSync } from "@/lib/sync/decide";
import { resolveConflict, runQueue, syncProject, type ResolveDeps } from "@/lib/sync/engine";
import { documentHash } from "@/lib/sync/hash";

function memSync() {
  const links = new Map<string, SyncLink>();
  const jobs = new Map<string, SyncJob>();
  let n = 0;
  const repo: SyncRepository = {
    async getLink(id) {
      return links.get(id) ?? null;
    },
    async putLink(l) {
      links.set(l.projectId, l);
    },
    async listLinks() {
      return [...links.values()];
    },
    async removeLink(id) {
      links.delete(id);
    },
    async enqueue(projectId, providerId, now) {
      const ex = [...jobs.values()].find((j) => j.projectId === projectId && j.providerId === providerId);
      if (ex) return ex;
      const j = { id: `j${++n}`, projectId, providerId, createdAt: now, attempts: 0, nextAttemptAt: now };
      jobs.set(j.id, j);
      return j;
    },
    async listJobs() {
      return [...jobs.values()];
    },
    async updateJob(j) {
      jobs.set(j.id, j);
    },
    async removeJob(id) {
      jobs.delete(id);
    },
  };
  return { repo, links, jobs };
}

/** An in-memory cloud with revisions, that can go offline or reject credentials. */
function fakeCloud() {
  const files = new Map<string, { name: string; text: string; rev: number }>();
  const state = { offline: false, auth: false, saves: 0 };
  let n = 0;
  const file = (id: string): RemoteFile | null => {
    const f = files.get(id);
    return f ? { remoteId: id, name: f.name, revision: String(f.rev), modifiedAt: 1, size: f.text.length } : null;
  };
  const guard = () => {
    if (state.offline) throw new ProviderError("offline", "You're offline.");
    if (state.auth) throw new ProviderError("auth", "Sign-in expired.");
  };
  const provider: StorageProvider = {
    id: "fake",
    label: "Fake",
    async connection() {
      return { status: "connected" };
    },
    async connect() {},
    async disconnect() {},
    async list() {
      guard();
      return [...files.keys()].map((id) => file(id)!);
    },
    async metadata(id) {
      guard();
      return file(id);
    },
    async open(id) {
      guard();
      return new Blob([files.get(id)!.text]);
    },
    async save({ name, blob, remoteId }) {
      guard();
      state.saves++;
      const text = await blob.text();
      const id = remoteId && files.has(remoteId) ? remoteId : `r${++n}`;
      files.set(id, { name, text, rev: (files.get(id)?.rev ?? 0) + 1 });
      return file(id)!;
    },
    async remove(id) {
      guard();
      files.delete(id);
    },
  };
  /** Another device changes the cloud copy. */
  const editRemotely = (id: string, text: string) => files.set(id, { ...files.get(id)!, text, rev: files.get(id)!.rev + 1 });
  return { provider, files, state, editRemotely };
}

function setup() {
  const project = createProject({ name: "Design", width: 100, height: 100 });
  const db = { project };
  const sync = memSync();
  const cloud = fakeCloud();
  const copies: { name: string; text: string }[] = [];
  const deps: ResolveDeps = {
    provider: cloud.provider,
    sync: sync.repo,
    getProject: async () => db.project,
    buildFile: async (p: Project) => new Blob([JSON.stringify({ name: p.name, pages: p.pages.length, tag: p.tags.join(",") })]),
    fileName: (p) => `${p.name}.tbcs`,
    now: () => 1000,
    replaceLocalWithRemote: async (_id, blob) => {
      const doc = JSON.parse(await blob.text()) as { name: string; tag: string };
      db.project = { ...db.project, name: doc.name, tags: doc.tag ? doc.tag.split(",") : [] };
    },
    importRemoteAsCopy: async (blob, name) => void copies.push({ name, text: await blob.text() }),
  };
  const edit = (patch: Partial<Project>) => (db.project = { ...db.project, ...patch, updatedAt: db.project.updatedAt + 1 });
  return { db, sync, cloud, deps, copies, edit };
}

describe("hash and decisions", () => {
  it("ignores updatedAt but notices real changes", async () => {
    const p = createProject({ width: 100, height: 100 });
    expect(await documentHash(p)).toBe(await documentHash({ ...p, updatedAt: p.updatedAt + 999 }));
    expect(await documentHash(p)).not.toBe(await documentHash({ ...p, name: "Other" }));
    expect(await documentHash(p)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("decides push / behind / conflict / up-to-date", () => {
    expect(decideSync({ localChanged: false, remoteChanged: false })).toBe("up-to-date");
    expect(decideSync({ localChanged: true, remoteChanged: false })).toBe("push");
    expect(decideSync({ localChanged: false, remoteChanged: true })).toBe("behind");
    expect(decideSync({ localChanged: true, remoteChanged: true })).toBe("conflict");
  });

  it("backs off between retries", () => {
    expect([1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([15_000, 60_000, 300_000, 900_000, 1_800_000, 1_800_000]);
  });
});

describe("syncProject", () => {
  it("uploads a new design, then reports up-to-date, then pushes local edits", async () => {
    const t = setup();
    const first = await syncProject(t.db.project.id, t.deps);
    expect(first.kind).toBe("uploaded");
    expect(t.cloud.files.size).toBe(1);
    expect(t.sync.links.get(t.db.project.id)).toMatchObject({ state: "synced", providerId: "fake", remoteRevision: "1" });

    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("up-to-date");
    expect(t.cloud.state.saves).toBe(1); // nothing re-uploaded

    t.edit({ name: "Renamed" });
    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("updated");
    expect(t.cloud.state.saves).toBe(2);
    expect(t.sync.links.get(t.db.project.id)?.remoteRevision).toBe("2");
  });

  it("never overwrites a newer cloud copy when only the cloud changed", async () => {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    const remoteId = t.sync.links.get(t.db.project.id)!.remoteId;
    t.cloud.editRemotely(remoteId, "from another device");
    const out = await syncProject(t.db.project.id, t.deps);
    expect(out.kind).toBe("behind");
    expect(t.cloud.files.get(remoteId)!.text).toBe("from another device");
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("behind");
  });

  it("detects a conflict when both sides changed, and overwrites neither", async () => {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    const remoteId = t.sync.links.get(t.db.project.id)!.remoteId;
    t.cloud.editRemotely(remoteId, "cloud edit");
    t.edit({ name: "Local edit" });
    const out = await syncProject(t.db.project.id, t.deps);
    expect(out.kind).toBe("conflict");
    expect(t.cloud.files.get(remoteId)!.text).toBe("cloud edit");
    expect(t.db.project.name).toBe("Local edit");
    expect(t.sync.links.get(t.db.project.id)).toMatchObject({ state: "conflict", conflictAt: 1000 });
    // Syncing again still refuses to choose.
    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("conflict");
    expect(t.cloud.state.saves).toBe(1);
  });

  it("re-uploads when the cloud copy was deleted", async () => {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    t.cloud.files.clear();
    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("reuploaded");
    expect(t.cloud.files.size).toBe(1);
  });

  it("offline: reports a retryable failure, keeps the link pending and the local design untouched", async () => {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    t.edit({ name: "Offline edit" });
    t.cloud.state.offline = true;
    const out = await syncProject(t.db.project.id, t.deps);
    expect(out).toMatchObject({ kind: "failed", retry: true });
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("pending");
    expect(t.db.project.name).toBe("Offline edit");
    t.cloud.state.offline = false;
    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("updated");
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("synced");
  });

  it("auth failure is not retried automatically and says so", async () => {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    t.edit({ name: "x" });
    t.cloud.state.auth = true;
    const out = await syncProject(t.db.project.id, t.deps);
    expect(out).toMatchObject({ kind: "failed", retry: false });
    expect(t.sync.links.get(t.db.project.id)).toMatchObject({ state: "failed", error: "Sign-in expired." });
  });
});

describe("resolveConflict", () => {
  async function conflicted() {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    const remoteId = t.sync.links.get(t.db.project.id)!.remoteId;
    t.cloud.editRemotely(remoteId, JSON.stringify({ name: "Cloud name", pages: 1, tag: "" }));
    t.edit({ name: "Local name" });
    await syncProject(t.db.project.id, t.deps);
    return { t, remoteId };
  }

  it("keep local: pushes the device copy and marks it synced", async () => {
    const { t, remoteId } = await conflicted();
    const out = await resolveConflict(t.db.project.id, "local", t.deps);
    expect(out.kind).toBe("updated");
    expect(JSON.parse(t.cloud.files.get(remoteId)!.text).name).toBe("Local name");
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("synced");
    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("up-to-date");
  });

  it("use cloud: replaces the device copy with the cloud one", async () => {
    const { t } = await conflicted();
    await resolveConflict(t.db.project.id, "cloud", t.deps);
    expect(t.db.project.name).toBe("Cloud name");
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("synced");
    expect((await syncProject(t.db.project.id, t.deps)).kind).toBe("up-to-date");
  });

  it("save both: the cloud version becomes its own design and the local one gets its own cloud file", async () => {
    const { t, remoteId } = await conflicted();
    const out = await resolveConflict(t.db.project.id, "both", t.deps);
    expect(out.kind).toBe("uploaded");
    expect(t.copies).toHaveLength(1);
    expect(t.copies[0]!.name).toBe("Local name (cloud copy)");
    expect(JSON.parse(t.copies[0]!.text).name).toBe("Cloud name");
    expect(t.db.project.name).toBe("Local name");
    expect(t.cloud.files.size).toBe(2); // the original cloud file is untouched
    expect(JSON.parse(t.cloud.files.get(remoteId)!.text).name).toBe("Cloud name");
    expect(t.sync.links.get(t.db.project.id)?.remoteId).not.toBe(remoteId);
  });

  it("a failure while resolving leaves the conflict in place", async () => {
    const { t } = await conflicted();
    t.cloud.state.offline = true;
    const out = await resolveConflict(t.db.project.id, "cloud", t.deps);
    expect(out.kind).toBe("failed");
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("conflict");
    expect(t.db.project.name).toBe("Local name");
  });
});

describe("runQueue", () => {
  it("syncs due jobs, retries offline ones with backoff, and drops finished ones", async () => {
    const t = setup();
    await t.sync.repo.enqueue(t.db.project.id, "fake", 1000);
    t.cloud.state.offline = true;
    const r1 = await runQueue(t.deps, { now: 1000 });
    expect(r1).toEqual({ done: 0, waiting: 1 });
    const job = (await t.sync.repo.listJobs())[0]!;
    expect(job).toMatchObject({ attempts: 1, nextAttemptAt: 1000 + 15_000 });
    expect(job.lastError).toMatch(/offline/i);

    // Not due yet: nothing is attempted.
    t.cloud.state.offline = false;
    expect(await runQueue(t.deps, { now: 5000 })).toEqual({ done: 0, waiting: 1 });
    expect(t.cloud.state.saves).toBe(0);

    // Due again, and back online.
    expect(await runQueue(t.deps, { now: 20_000 })).toEqual({ done: 1, waiting: 0 });
    expect(t.cloud.state.saves).toBe(1);
    expect(await t.sync.repo.listJobs()).toEqual([]);
  });

  it("queues at most one job per design", async () => {
    const t = setup();
    await t.sync.repo.enqueue("a", "fake", 1);
    await t.sync.repo.enqueue("a", "fake", 2);
    expect(await t.sync.repo.listJobs()).toHaveLength(1);
  });

  it("a conflict leaves the queue (it needs a person, not a retry)", async () => {
    const t = setup();
    await syncProject(t.db.project.id, t.deps);
    t.cloud.editRemotely(t.sync.links.get(t.db.project.id)!.remoteId, "x");
    t.edit({ name: "y" });
    await t.sync.repo.enqueue(t.db.project.id, "fake", 1);
    expect(await runQueue(t.deps, { now: 1000 })).toEqual({ done: 1, waiting: 0 });
    expect(t.sync.links.get(t.db.project.id)?.state).toBe("conflict");
  });
});

import { newId } from "@/lib/document/factories";
import { StorageError, type AuthRepository, type SyncJob, type SyncLink, type SyncRepository, type SyncState } from "../repository";
import type { StudioDB, SyncLinkRow } from "./db";

async function guard<T>(action: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new StorageError(`Could not ${action}. Browser storage may be full or blocked.`, { cause: error });
  }
}

const toLink = (r: SyncLinkRow): SyncLink => ({ ...r, state: r.state as SyncState });

export class DexieSyncRepository implements SyncRepository {
  constructor(private readonly db: StudioDB) {}

  getLink(projectId: string) {
    return guard("read sync status", async () => {
      const r = await this.db.syncLinks.get(projectId);
      return r ? toLink(r) : null;
    });
  }

  putLink(link: SyncLink) {
    return guard("record sync status", async () => {
      await this.db.syncLinks.put(link);
    });
  }

  listLinks() {
    return guard("load sync status", async () => (await this.db.syncLinks.toArray()).map(toLink));
  }

  removeLink(projectId: string) {
    return guard("clear sync status", () => this.db.syncLinks.delete(projectId));
  }

  enqueue(projectId: string, providerId: string, now: number) {
    return guard("queue a sync", () =>
      this.db.transaction("rw", this.db.syncJobs, async () => {
        const existing = (await this.db.syncJobs.where("projectId").equals(projectId).toArray()).find((j) => j.providerId === providerId);
        if (existing) return existing as SyncJob;
        const job: SyncJob = { id: newId(), projectId, providerId, createdAt: now, attempts: 0, nextAttemptAt: now };
        await this.db.syncJobs.add(job);
        return job;
      }),
    );
  }

  listJobs() {
    return guard("load pending syncs", async () => (await this.db.syncJobs.orderBy("nextAttemptAt").toArray()) as SyncJob[]);
  }

  updateJob(job: SyncJob) {
    return guard("update a sync", async () => {
      await this.db.syncJobs.put(job);
    });
  }

  removeJob(id: string) {
    return guard("finish a sync", () => this.db.syncJobs.delete(id));
  }
}

export class DexieAuthRepository implements AuthRepository {
  constructor(private readonly db: StudioDB) {}

  get(providerId: string) {
    return guard("read credentials", async () => (await this.db.providerAuth.get(providerId))?.data ?? null);
  }

  put(providerId: string, data: unknown) {
    return guard("save credentials", async () => {
      await this.db.providerAuth.put({ providerId, data });
    });
  }

  remove(providerId: string) {
    return guard("remove credentials", () => this.db.providerAuth.delete(providerId));
  }
}

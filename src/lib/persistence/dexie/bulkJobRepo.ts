import { parseBulkJob, type BulkJob } from "@/lib/bulk/job";
import { StorageError, type BulkJobListItem, type BulkJobRepository } from "../repository";
import type { BulkJobRow, StudioDB } from "./db";

const toRow = (job: BulkJob): BulkJobRow => ({
  id: job.id,
  name: job.name,
  updatedAt: job.updatedAt,
  createdAt: job.createdAt,
  sourceProjectId: job.sourceProjectId,
  rowCount: job.rows.length,
  doc: job,
});

async function guard<T>(action: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof Error && error.name === "BulkJobError") throw error;
    throw new StorageError(`Could not ${action}. Browser storage may be full or blocked.`, { cause: error });
  }
}

export class DexieBulkJobRepository implements BulkJobRepository {
  constructor(private readonly db: StudioDB) {}

  create(job: BulkJob) {
    return guard("create the bulk job", async () => {
      await this.db.bulkJobs.add(toRow(job));
      return job;
    });
  }

  get(id: string) {
    return guard("open the bulk job", async () => {
      const row = await this.db.bulkJobs.get(id);
      return row ? parseBulkJob(row.doc) : null;
    });
  }

  list() {
    return guard("load bulk jobs", async () => {
      const rows = await this.db.bulkJobs.orderBy("updatedAt").reverse().toArray();
      return rows.map<BulkJobListItem>(({ id, name, sourceProjectId, rowCount, updatedAt, createdAt }) => ({ id, name, sourceProjectId, rowCount, updatedAt, createdAt }));
    });
  }

  save(job: BulkJob) {
    return guard("save the bulk job", async () => {
      await this.db.bulkJobs.put(toRow({ ...job, updatedAt: Date.now() }));
    });
  }

  remove(id: string) {
    return guard("delete the bulk job", () => this.db.bulkJobs.delete(id));
  }
}

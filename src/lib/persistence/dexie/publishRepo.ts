import { StorageError, type PublishRecord, type PublishRepository } from "../repository";
import type { StudioDB } from "./db";

async function guard<T>(action: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new StorageError(`Could not ${action}. Browser storage may be full or blocked.`, { cause: error });
  }
}

export class DexiePublishRepository implements PublishRepository {
  constructor(private readonly db: StudioDB) {}

  put(record: PublishRecord) {
    return guard("save the publishing record", async () => {
      await this.db.publishDrafts.put(record);
    });
  }

  list(limit = 100) {
    return guard("load the publishing history", () => this.db.publishDrafts.orderBy("createdAt").reverse().limit(limit).toArray());
  }

  remove(id: string) {
    return guard("remove the publishing record", () => this.db.publishDrafts.delete(id));
  }
}

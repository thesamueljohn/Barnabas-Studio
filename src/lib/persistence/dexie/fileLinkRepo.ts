import { StorageError, type FileLink, type FileLinkRepository } from "../repository";
import type { StudioDB } from "./db";

async function guard<T>(action: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new StorageError(`Could not ${action}. Browser storage may be full or blocked.`, { cause: error });
  }
}

export class DexieFileLinkRepository implements FileLinkRepository {
  constructor(private readonly db: StudioDB) {}

  get(projectId: string) {
    return guard("read the file link", async () => (await this.db.fileLinks.get(projectId)) ?? null);
  }

  put(link: FileLink) {
    return guard("remember the file", async () => {
      await this.db.fileLinks.put(link);
    });
  }

  list(limit = 10) {
    return guard("load recent files", async () => (await this.db.fileLinks.orderBy("savedAt").reverse().limit(limit).toArray()) as FileLink[]);
  }

  remove(projectId: string) {
    return guard("forget the file", () => this.db.fileLinks.delete(projectId));
  }
}

import { newId } from "@/lib/document/factories";
import { StorageError, type AssetKind, type AssetMeta, type AssetRecord, type AssetRepository, type ThumbnailRepository } from "../repository";
import type { AssetRow, StudioDB } from "./db";

const toMeta = (row: AssetRow): AssetMeta => ({
  id: row.id,
  kind: row.kind as AssetKind,
  name: row.name,
  mime: row.mime,
  size: row.size,
  createdAt: row.createdAt,
  width: row.width,
  height: row.height,
  ...(row.fontSource ? { fontSource: row.fontSource, fontWeight: row.fontWeight, fontItalic: row.fontItalic, fontSubset: row.fontSubset, fontUnicodeRange: row.fontUnicodeRange } : {}),
});

async function guard<T>(action: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new StorageError(`Could not ${action}. Browser storage may be full or blocked.`, { cause: error });
  }
}

export class DexieAssetRepository implements AssetRepository {
  constructor(private readonly db: StudioDB) {}

  add(meta: Omit<AssetMeta, "id" | "createdAt">, blob: Blob) {
    return guard("save the file", async () => {
      const row: AssetRow = { ...meta, id: newId(), createdAt: Date.now(), blob };
      await this.db.assets.add(row);
      return toMeta(row);
    });
  }

  get(id: string) {
    return guard("read the file", async () => {
      const row = await this.db.assets.get(id);
      return row ? ({ ...toMeta(row), blob: row.blob } satisfies AssetRecord) : null;
    });
  }

  list(kind: AssetKind) {
    return guard("load files", async () => {
      const rows = await this.db.assets.where("kind").equals(kind).sortBy("createdAt");
      return rows.reverse().map(toMeta);
    });
  }

  remove(id: string) {
    return guard("delete the file", () => this.db.assets.delete(id));
  }
}

export class DexieThumbnailRepository implements ThumbnailRepository {
  constructor(private readonly db: StudioDB) {}

  put(projectId: string, dataUrl: string) {
    return guard("save the preview", async () => {
      await this.db.thumbnails.put({ id: projectId, dataUrl, updatedAt: Date.now() });
    });
  }

  getMany(projectIds: readonly string[]) {
    return guard("load previews", async () => {
      const rows = await this.db.thumbnails.bulkGet([...projectIds]);
      const map = new Map<string, string>();
      for (const row of rows) if (row) map.set(row.id, row.dataUrl);
      return map;
    });
  }
}

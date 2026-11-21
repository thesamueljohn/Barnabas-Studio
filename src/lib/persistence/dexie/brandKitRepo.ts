import { BRAND_KIT_ID, parseBrandKit, type BrandKit } from "@/lib/brand/schema";
import { StorageError, type BrandKitRepository } from "../repository";
import type { StudioDB } from "./db";

export class DexieBrandKitRepository implements BrandKitRepository {
  constructor(private readonly db: StudioDB) {}

  async get() {
    let row;
    try {
      row = await this.db.brandKits.get(BRAND_KIT_ID);
    } catch (error) {
      throw new StorageError("Could not load the Brand Kit. Browser storage may be blocked.", { cause: error });
    }
    return row ? parseBrandKit(row.doc) : null;
  }

  async save(kit: BrandKit) {
    try {
      await this.db.brandKits.put({ id: BRAND_KIT_ID, doc: { ...kit, updatedAt: Date.now() } });
    } catch (error) {
      throw new StorageError("Could not save the Brand Kit. Browser storage may be full or blocked.", { cause: error });
    }
  }
}

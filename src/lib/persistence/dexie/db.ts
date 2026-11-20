import Dexie, { type EntityTable } from "dexie";

/** Stored project row. `doc` is validated through migrateAndValidate on read. */
export interface ProjectRow {
  id: string;
  name: string;
  kind: string;
  updatedAt: number;
  createdAt: number;
  width: number;
  height: number;
  pageCount: number;
  doc: unknown;
}

export interface AssetRow {
  id: string;
  kind: string;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  width?: number;
  height?: number;
  blob: Blob;
}

export interface ThumbnailRow {
  id: string; // project id
  dataUrl: string;
  updatedAt: number;
}

export class StudioDB extends Dexie {
  projects!: EntityTable<ProjectRow, "id">;
  assets!: EntityTable<AssetRow, "id">;
  thumbnails!: EntityTable<ThumbnailRow, "id">;

  constructor(name = "barnabas-studio") {
    super(name);
    // Indexed fields only; the full document lives in `doc`.
    this.version(1).stores({
      projects: "id, kind, updatedAt, name",
    });
    // v2 (Phase 2): binary assets (images, fonts) and project thumbnails.
    this.version(2).stores({
      projects: "id, kind, updatedAt, name",
      assets: "id, kind, createdAt",
      thumbnails: "id",
    });
  }
}

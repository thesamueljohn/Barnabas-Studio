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
  fontSource?: "upload" | "google";
  fontWeight?: number;
  fontItalic?: boolean;
  fontSubset?: string;
  fontUnicodeRange?: string;
  blob: Blob;
}

export interface ThumbnailRow {
  id: string; // project id
  dataUrl: string;
  updatedAt: number;
}

export interface BrandKitRow {
  id: string;
  /** Validated through parseBrandKit on read. */
  doc: unknown;
}

export interface BulkJobRow {
  id: string;
  name: string;
  updatedAt: number;
  createdAt: number;
  sourceProjectId: string;
  rowCount: number;
  /** Validated through parseBulkJob on read. */
  doc: unknown;
}

export class StudioDB extends Dexie {
  projects!: EntityTable<ProjectRow, "id">;
  assets!: EntityTable<AssetRow, "id">;
  thumbnails!: EntityTable<ThumbnailRow, "id">;
  brandKits!: EntityTable<BrandKitRow, "id">;
  bulkJobs!: EntityTable<BulkJobRow, "id">;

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
    // v3 (Phase 3): the Brand Kit.
    this.version(3).stores({
      projects: "id, kind, updatedAt, name",
      assets: "id, kind, createdAt",
      thumbnails: "id",
      brandKits: "id",
    });
    // v4 (Phase 4): bulk generation jobs.
    this.version(4).stores({
      projects: "id, kind, updatedAt, name",
      assets: "id, kind, createdAt",
      thumbnails: "id",
      brandKits: "id",
      bulkJobs: "id, updatedAt",
    });
  }
}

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

/** A project's link to a `.tbcs` file the user saved (Chromium keeps the handle so Save can rewrite it). */
export interface FileLinkRow {
  projectId: string;
  fileName: string;
  /** FileSystemFileHandle where the browser supports it; absent for download-only browsers. */
  handle?: unknown;
  savedAt: number;
}

export interface SyncLinkRow {
  projectId: string;
  providerId: string;
  remoteId: string;
  remoteRevision: string;
  lastSyncedHash: string;
  lastSyncedAt: number | null;
  state: string;
  error?: string;
  conflictAt?: number;
}

export interface SyncJobRow {
  id: string;
  projectId: string;
  providerId: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
}

export interface AuthRow {
  providerId: string;
  data: unknown;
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

/** A post sent (or attempted) through the Publishing Desk. Holds text and ids only, never image data. */
export interface PublishDraftRow {
  id: string;
  createdAt: number;
  projectId: string;
  projectName: string;
  mode: "draft" | "schedule";
  scheduledAt?: string;
  caption: string;
  channels: { id: string; name: string; platform: string }[];
  pageCount: number;
  status: "sending" | "sent" | "failed";
  postIds: string[];
  error?: string;
}

export class StudioDB extends Dexie {
  projects!: EntityTable<ProjectRow, "id">;
  assets!: EntityTable<AssetRow, "id">;
  thumbnails!: EntityTable<ThumbnailRow, "id">;
  brandKits!: EntityTable<BrandKitRow, "id">;
  bulkJobs!: EntityTable<BulkJobRow, "id">;
  fileLinks!: EntityTable<FileLinkRow, "projectId">;
  syncLinks!: EntityTable<SyncLinkRow, "projectId">;
  syncJobs!: EntityTable<SyncJobRow, "id">;
  providerAuth!: EntityTable<AuthRow, "providerId">;
  publishDrafts!: EntityTable<PublishDraftRow, "id">;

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
    // v5 (V3 milestone 3): links between projects and saved .tbcs files. Additive; no existing data changes.
    this.version(5).stores({
      projects: "id, kind, updatedAt, name",
      assets: "id, kind, createdAt",
      thumbnails: "id",
      brandKits: "id",
      bulkJobs: "id, updatedAt",
      fileLinks: "projectId, savedAt",
    });
    // v6 (V3 milestone 4): cloud sync tracking and provider credentials. Additive; no existing data changes.
    this.version(6).stores({
      projects: "id, kind, updatedAt, name",
      assets: "id, kind, createdAt",
      thumbnails: "id",
      brandKits: "id",
      bulkJobs: "id, updatedAt",
      fileLinks: "projectId, savedAt",
      syncLinks: "projectId, providerId, state",
      syncJobs: "id, projectId, nextAttemptAt",
      providerAuth: "providerId",
    });
    // v7 (V4 Publishing Desk): posts sent to Postiz. Additive; no existing data changes.
    this.version(7).stores({
      projects: "id, kind, updatedAt, name",
      assets: "id, kind, createdAt",
      thumbnails: "id",
      brandKits: "id",
      bulkJobs: "id, updatedAt",
      fileLinks: "projectId, savedAt",
      syncLinks: "projectId, providerId, state",
      syncJobs: "id, projectId, nextAttemptAt",
      providerAuth: "providerId",
      publishDrafts: "id, createdAt, projectId",
    });
  }
}

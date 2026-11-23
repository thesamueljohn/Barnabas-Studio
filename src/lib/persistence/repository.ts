import type { BulkJob } from "@/lib/bulk/job";
import type { BrandKit } from "@/lib/brand/schema";
import type { Project, ProjectKind } from "@/lib/document/schema";

export interface ProjectListItem {
  id: string;
  name: string;
  kind: ProjectKind;
  width: number;
  height: number;
  pageCount: number;
  updatedAt: number;
  createdAt: number;
}

export interface ProjectQuery {
  search?: string;
  kind?: ProjectKind | "all";
}

/**
 * Storage boundary for projects. The UI only depends on this interface, so a
 * Supabase/PostgreSQL implementation can replace the Dexie one later.
 */
export interface ProjectRepository {
  create(project: Project): Promise<Project>;
  /** Throws DocumentError for missing/corrupted documents. */
  get(id: string): Promise<Project | null>;
  list(query?: ProjectQuery): Promise<ProjectListItem[]>;
  save(project: Project): Promise<Project>;
  rename(id: string, name: string): Promise<void>;
  duplicate(id: string): Promise<Project>;
  remove(id: string): Promise<void>;
}

export class StorageError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StorageError";
  }
}

export type AssetKind = "image" | "font";

export interface AssetMeta {
  id: string;
  kind: AssetKind;
  /** Display name (file name for images, family name for fonts). */
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  /** Images only: natural pixel size (SVG: viewBox/width/height, or 512 fallback). */
  width?: number;
  height?: number;
  /** Fonts only. Uploaded fonts leave these unset; Google Fonts faces carry one row per weight/style/subset. */
  fontSource?: "upload" | "google";
  fontWeight?: number;
  fontItalic?: boolean;
  fontSubset?: string;
  fontUnicodeRange?: string;
}

export interface AssetRecord extends AssetMeta {
  blob: Blob;
}

/** Binary assets live in their own store so project documents stay small. */
export interface AssetRepository {
  add(meta: Omit<AssetMeta, "id" | "createdAt">, blob: Blob): Promise<AssetMeta>;
  get(id: string): Promise<AssetRecord | null>;
  list(kind: AssetKind): Promise<AssetMeta[]>;
  remove(id: string): Promise<void>;
}

export interface FileLink {
  projectId: string;
  fileName: string;
  /** A FileSystemFileHandle where supported (opaque to everything but lib/tbcs/files.ts). */
  handle?: unknown;
  savedAt: number;
}

/** Which projects are linked to a saved `.tbcs` file on disk, and when it was last written. */
export interface FileLinkRepository {
  get(projectId: string): Promise<FileLink | null>;
  put(link: FileLink): Promise<void>;
  /** Most recently saved first. */
  list(limit?: number): Promise<FileLink[]>;
  remove(projectId: string): Promise<void>;
}

export interface BulkJobListItem {
  id: string;
  name: string;
  sourceProjectId: string;
  rowCount: number;
  updatedAt: number;
  createdAt: number;
}

export interface BulkJobRepository {
  create(job: BulkJob): Promise<BulkJob>;
  /** Null if missing; throws BulkJobError if the stored job is unreadable. */
  get(id: string): Promise<BulkJob | null>;
  list(): Promise<BulkJobListItem[]>;
  save(job: BulkJob): Promise<void>;
  remove(id: string): Promise<void>;
}

/** One Brand Kit per browser profile for now; the interface leaves room for several later. */
export interface BrandKitRepository {
  /** Null when nothing has been saved yet. Throws if the stored kit is unreadable. */
  get(): Promise<BrandKit | null>;
  save(kit: BrandKit): Promise<void>;
}

export interface ThumbnailRepository {
  put(projectId: string, dataUrl: string): Promise<void>;
  getMany(projectIds: readonly string[]): Promise<Map<string, string>>;
}

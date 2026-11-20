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

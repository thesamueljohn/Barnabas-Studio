import { StudioDB } from "./dexie/db";
import { DexieProjectRepository } from "./dexie/projectRepo";
import type { ProjectRepository } from "./repository";

let repo: ProjectRepository | null = null;

/** Browser-only singleton. Swap the implementation here to change backends. */
export function getProjectRepository(): ProjectRepository {
  repo ??= new DexieProjectRepository(new StudioDB());
  return repo;
}

export type { ProjectRepository, ProjectListItem, ProjectQuery } from "./repository";
export { StorageError } from "./repository";

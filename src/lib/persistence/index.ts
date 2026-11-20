import { DexieAssetRepository, DexieThumbnailRepository } from "./dexie/assetRepo";
import { StudioDB } from "./dexie/db";
import { DexieProjectRepository } from "./dexie/projectRepo";
import type { AssetRepository, ProjectRepository, ThumbnailRepository } from "./repository";

interface Repos {
  projects: ProjectRepository;
  assets: AssetRepository;
  thumbnails: ThumbnailRepository;
}

let repos: Repos | null = null;

/** Browser-only singletons. Swap the implementations here to change backends. */
function get(): Repos {
  if (!repos) {
    const db = new StudioDB();
    repos = {
      projects: new DexieProjectRepository(db),
      assets: new DexieAssetRepository(db),
      thumbnails: new DexieThumbnailRepository(db),
    };
  }
  return repos;
}

export const getProjectRepository = (): ProjectRepository => get().projects;
export const getAssetRepository = (): AssetRepository => get().assets;
export const getThumbnailRepository = (): ThumbnailRepository => get().thumbnails;

export type { ProjectRepository, ProjectListItem, ProjectQuery, AssetRepository, AssetMeta, AssetRecord, AssetKind } from "./repository";
export { StorageError } from "./repository";

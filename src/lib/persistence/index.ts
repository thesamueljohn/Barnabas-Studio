import { DexieAssetRepository, DexieThumbnailRepository } from "./dexie/assetRepo";
import { DexieBulkJobRepository } from "./dexie/bulkJobRepo";
import { DexieBrandKitRepository } from "./dexie/brandKitRepo";
import { StudioDB } from "./dexie/db";
import { DexieFileLinkRepository } from "./dexie/fileLinkRepo";
import { DexieAuthRepository, DexieSyncRepository } from "./dexie/syncRepo";
import { DexieProjectRepository } from "./dexie/projectRepo";
import { DexiePublishRepository } from "./dexie/publishRepo";
import type { AssetRepository, AuthRepository, BrandKitRepository, SyncRepository, FileLinkRepository, BulkJobRepository, ProjectRepository, PublishRepository, ThumbnailRepository } from "./repository";

interface Repos {
  projects: ProjectRepository;
  assets: AssetRepository;
  thumbnails: ThumbnailRepository;
  brandKits: BrandKitRepository;
  bulkJobs: BulkJobRepository;
  fileLinks: FileLinkRepository;
  sync: SyncRepository;
  auth: AuthRepository;
  publish: PublishRepository;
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
      brandKits: new DexieBrandKitRepository(db),
      bulkJobs: new DexieBulkJobRepository(db),
      fileLinks: new DexieFileLinkRepository(db),
      sync: new DexieSyncRepository(db),
      auth: new DexieAuthRepository(db),
      publish: new DexiePublishRepository(db),
    };
  }
  return repos;
}

export const getProjectRepository = (): ProjectRepository => get().projects;
export const getAssetRepository = (): AssetRepository => get().assets;
export const getThumbnailRepository = (): ThumbnailRepository => get().thumbnails;
export const getBulkJobRepository = (): BulkJobRepository => get().bulkJobs;
export const getFileLinkRepository = (): FileLinkRepository => get().fileLinks;
export const getSyncRepository = (): SyncRepository => get().sync;
export const getAuthRepository = (): AuthRepository => get().auth;
export const getPublishRepository = (): PublishRepository => get().publish;
export const getBrandKitRepository = (): BrandKitRepository => get().brandKits;

export type { ProjectRepository, ProjectListItem, ProjectQuery, AssetRepository, AssetMeta, AssetRecord, AssetKind, FileLink, FileLinkRepository, SyncLink, SyncJob, SyncRepository, SyncState, AuthRepository, PublishRepository, PublishRecord } from "./repository";
export { StorageError } from "./repository";

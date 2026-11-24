import { getAuthRepository, getProjectRepository, getSyncRepository } from "@/lib/persistence";
import type { SyncLink } from "@/lib/persistence/repository";
import { DRIVE_PROVIDER_ID, GoogleDriveProvider } from "@/lib/storage/google/drive";
import { requestGisToken } from "@/lib/storage/google/gis";
import { loadStorageSettings } from "@/lib/storage/settings";
import { buildProjectFile, importTbcsFile, tbcsFileName } from "@/lib/tbcs/service";
import { resolveConflict, runQueue, syncProject, type ConflictChoice, type ResolveDeps, type SyncOutcome } from "./engine";

export const REDIRECT_PATH = "/auth/google/callback";

let drive: GoogleDriveProvider | null = null;

/** The one Google Drive provider. Reads the user's current OAuth settings every time it needs them. */
export function getDriveProvider(): GoogleDriveProvider {
  drive ??= new GoogleDriveProvider({
    auth: getAuthRepository(),
    fetch: (...a) => fetch(...a),
    config: () => {
      const s = loadStorageSettings();
      return s.googleClientId ? { clientId: s.googleClientId, redirectUri: `${location.origin}${REDIRECT_PATH}`, tokenUrl: s.googleTokenUrl || undefined } : null;
    },
    storage: sessionStorage,
    redirect: (url) => location.assign(url),
    requestToken: (config, hint) => requestGisToken(config, hint),
  });
  return drive;
}

export function syncDeps(): ResolveDeps {
  const projects = getProjectRepository();
  return {
    provider: getDriveProvider(),
    sync: getSyncRepository(),
    getProject: (id) => projects.get(id),
    buildFile: async (p) => (await buildProjectFile(p)).blob,
    fileName: tbcsFileName,
    // Keep a safety copy of the local design, then make the local design match the cloud one.
    replaceLocalWithRemote: async (projectId, remote) => {
      const local = await projects.get(projectId);
      if (!local) throw new Error("The local design is missing.");
      const backup = await projects.duplicate(projectId);
      await projects.rename(backup.id, `${local.name} (before cloud restore)`);
      const { project: imported } = await importTbcsFile(remote);
      await projects.save({ ...imported, id: projectId, createdAt: local.createdAt });
      await projects.remove(imported.id);
    },
    importRemoteAsCopy: async (remote, name) => {
      const { project } = await importTbcsFile(remote);
      await projects.rename(project.id, name);
    },
  };
}

export const syncNow = (projectId: string): Promise<SyncOutcome> => syncProject(projectId, syncDeps());
export const resolveSync = (projectId: string, choice: ConflictChoice) => resolveConflict(projectId, choice, syncDeps());
export const enqueueSync = (projectId: string) => getSyncRepository().enqueue(projectId, DRIVE_PROVIDER_ID, Date.now());
export const processSyncQueue = () => runQueue(syncDeps());

export const isDriveConnected = async () => (await getDriveProvider().connection()).status === "connected";
export type { SyncLink };

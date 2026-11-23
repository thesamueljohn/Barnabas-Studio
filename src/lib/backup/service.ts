import { downloadBlob } from "@/lib/export/download";
import { getProjectRepository } from "@/lib/persistence";
import { buildProjectFile, importTbcsFile, writeWarnings } from "@/lib/tbcs/service";
import { buildBackup, restoreBackup, type BackupResult, type RestoreResult } from "./backup";

export const backupFileName = (d = new Date()) => `barnabas-backup-${d.toISOString().slice(0, 10)}.zip`;

/** Download every design (and template) on this device as one ZIP of `.tbcs` files. */
export async function downloadLocalBackup(): Promise<BackupResult & { fileName: string }> {
  const repo = getProjectRepository();
  const result = await buildBackup({
    listProjects: () => repo.list(),
    getProject: (id) => repo.get(id),
    buildFile: async (p) => {
      const r = await buildProjectFile(p);
      return { blob: r.blob, warnings: writeWarnings(r) };
    },
  });
  const fileName = backupFileName();
  downloadBlob(result.blob, fileName);
  return { ...result, fileName };
}

export const restoreLocalBackup = (file: Blob): Promise<RestoreResult> => restoreBackup(file, { importOne: async (f) => ({ name: (await importTbcsFile(f)).project.name }) });

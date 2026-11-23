import JSZip from "jszip";
import type { Project } from "@/lib/document/schema";
import { LIMITS, TbcsError } from "@/lib/tbcs/format";

/**
 * A local backup is a plain ZIP: `backup.json` plus one `.tbcs` per design (`projects/<id>.tbcs`), so every
 * file in it can be opened on its own. Restoring always imports COPIES; it never overwrites a design.
 */
export const BACKUP_FORMAT = "tbcs-backup";
export const BACKUP_LIMITS = { entries: 5000, totalBytes: 4 * 1024 * 1024 * 1024 } as const;
const ENTRY = /^projects\/[A-Za-z0-9_-]{1,64}\.tbcs$/;

export interface BackupDeps {
  listProjects: () => Promise<{ id: string; name: string }[]>;
  getProject: (id: string) => Promise<Project | null>;
  buildFile: (project: Project) => Promise<{ blob: Blob; warnings: string[] }>;
  now?: () => number;
}

export interface BackupResult {
  blob: Blob;
  count: number;
  skipped: { name: string; reason: string }[];
  warnings: string[];
}

export async function buildBackup(deps: BackupDeps): Promise<BackupResult> {
  const zip = new JSZip();
  const items: { id: string; name: string; path: string }[] = [];
  const skipped: BackupResult["skipped"] = [];
  const warnings: string[] = [];
  for (const meta of await deps.listProjects()) {
    try {
      const project = await deps.getProject(meta.id);
      if (!project) throw new Error("not found");
      const built = await deps.buildFile(project);
      const path = `projects/${project.id}.tbcs`;
      zip.file(path, built.blob, { compression: "STORE" });
      items.push({ id: project.id, name: project.name, path });
      warnings.push(...built.warnings.map((w) => `${project.name}: ${w}`));
    } catch (e) {
      skipped.push({ name: meta.name, reason: e instanceof Error ? e.message : "couldn't be read" });
    }
  }
  zip.file("backup.json", JSON.stringify({ format: BACKUP_FORMAT, formatVersion: 1, createdAt: (deps.now ?? Date.now)(), items }, null, 2), { compression: "DEFLATE" });
  return { blob: await zip.generateAsync({ type: "blob", mimeType: "application/zip" }), count: items.length, skipped, warnings };
}

export interface RestoreDeps {
  /** Validate and import one `.tbcs` as a new design (throws TbcsError on a bad file). */
  importOne: (file: Blob) => Promise<{ name: string }>;
}

export interface RestoreResult {
  restored: string[];
  failed: { name: string; reason: string }[];
}

type Sized = JSZip.JSZipObject & { _data?: { uncompressedSize?: number } };

export async function restoreBackup(input: Blob, deps: RestoreDeps): Promise<RestoreResult> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await input.arrayBuffer());
  } catch {
    throw new TbcsError("not-a-zip", "This isn't a Barnabas Studio backup file.");
  }
  const entries = Object.values(zip.files) as Sized[];
  if (entries.length > BACKUP_LIMITS.entries) throw new TbcsError("unsafe", "This backup contains too many items to restore safely.");
  let total = 0;
  for (const e of entries) {
    if (e.dir) {
      if (e.name !== "projects/") throw new TbcsError("unsafe", "This backup contains unexpected folders, so it wasn't opened.");
      continue;
    }
    if (e.name !== "backup.json" && !ENTRY.test(e.name)) throw new TbcsError("unsafe", "This backup contains unexpected files, so it wasn't opened.");
    const size = e._data?.uncompressedSize;
    if (typeof size !== "number") throw new TbcsError("corrupt", "This backup is damaged.");
    if (size > LIMITS.fileBytes) throw new TbcsError("unsafe", `“${e.name}” is larger than the safety limit.`);
    total += size;
    if (total > BACKUP_LIMITS.totalBytes) throw new TbcsError("unsafe", "This backup expands to more than can be restored safely.");
  }
  const index = zip.file("backup.json");
  if (!index) throw new TbcsError("not-tbcs", "This archive isn't a Barnabas Studio backup (no backup.json).");
  let meta: { format?: unknown; formatVersion?: unknown; items?: { path?: string; name?: string }[] };
  try {
    meta = JSON.parse(await index.async("string"));
  } catch {
    throw new TbcsError("corrupt", "The backup index is damaged.");
  }
  if (meta.format !== BACKUP_FORMAT) throw new TbcsError("not-tbcs", "This archive isn't a Barnabas Studio backup.");
  if (typeof meta.formatVersion === "number" && meta.formatVersion > 1) throw new TbcsError("too-new", "This backup was made by a newer version of Barnabas Studio. Update the app to restore it.");

  const result: RestoreResult = { restored: [], failed: [] };
  for (const path of entries.filter((e) => !e.dir && ENTRY.test(e.name)).map((e) => e.name)) {
    const label = meta.items?.find((i) => i.path === path)?.name ?? path;
    try {
      const file = new Blob([await zip.file(path)!.async("uint8array") as BlobPart]);
      result.restored.push((await deps.importOne(file)).name);
    } catch (e) {
      result.failed.push({ name: label, reason: e instanceof Error ? e.message : "couldn't be restored" });
    }
  }
  return result;
}

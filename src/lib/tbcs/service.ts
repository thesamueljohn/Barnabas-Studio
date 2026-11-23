import { sanitizeSvg, svgIntrinsicSize } from "@/lib/assets/sanitizeSvg";
import { downloadBlob } from "@/lib/export/download";
import { safeFileName } from "@/lib/export/names";
import { FONT_CATALOG } from "@/lib/fonts/catalog";
import { activateFace, loadFace } from "@/lib/fonts/registry";
import type { Project } from "@/lib/document/schema";
import { getAssetRepository, getFileLinkRepository, getProjectRepository } from "@/lib/persistence";
import { SYSTEM_FONTS } from "@/lib/fonts/registry";
import { ensureWritable, pickSaveHandle, writeToHandle, canUseFilePicker, type FileHandleLike } from "./files";
import { TBCS_EXTENSION, TbcsError } from "./format";
import { importParsedTbcs, type ImportResult } from "./import";
import { parseTbcs } from "./read";
import { buildTbcs, type WriteResult } from "./write";

const bundled = new Set<string>([...FONT_CATALOG.map((f) => f.label), ...SYSTEM_FONTS]);
export const isBundledFamily = (family: string) => bundled.has(family);

export const tbcsFileName = (project: Pick<Project, "name">) => `${safeFileName(project.name, "design")}${TBCS_EXTENSION}`;

export async function buildProjectFile(project: Project): Promise<WriteResult> {
  const assets = getAssetRepository();
  return buildTbcs(project, { getAsset: (id) => assets.get(id), listFonts: () => assets.list("font"), isBundledFamily });
}

/** Human-readable notes about anything the file couldn't fully contain. */
export function writeWarnings(r: WriteResult): string[] {
  const out: string[] = [];
  if (r.missingAssets.length) out.push(`${r.missingAssets.length} image${r.missingAssets.length > 1 ? "s" : ""} couldn't be found on this device and ${r.missingAssets.length > 1 ? "aren't" : "isn't"} in the file.`);
  const sys = r.missingFonts.filter((f) => (SYSTEM_FONTS as readonly string[]).includes(f));
  const other = r.missingFonts.filter((f) => !sys.includes(f));
  if (other.length) out.push(`Font${other.length > 1 ? "s" : ""} ${other.map((f) => `“${f}”`).join(", ")} ${other.length > 1 ? "aren't" : "isn't"} stored on this device, so ${other.length > 1 ? "they're" : "it's"} saved by name only.`);
  return out;
}

export interface SaveOutcome {
  /** "file" = written to a file on disk; "download" = a copy was downloaded (nothing stays linked). */
  mode: "file" | "download";
  fileName: string;
  warnings: string[];
}

/** Download a `.tbcs` copy. Works in every browser; never links the project to a file. */
export async function exportProjectFile(project: Project): Promise<SaveOutcome> {
  const result = await buildProjectFile(project);
  const fileName = tbcsFileName(project);
  downloadBlob(result.blob, fileName);
  return { mode: "download", fileName, warnings: writeWarnings(result) };
}

/** Choose a file and save to it (Chromium), remembering it so Save can rewrite it. Elsewhere falls back to a download. Returns null if cancelled. */
export async function saveProjectAs(project: Project): Promise<SaveOutcome | null> {
  if (!canUseFilePicker()) return exportProjectFile(project);
  const handle = await pickSaveHandle(tbcsFileName(project));
  if (!handle) return null;
  const result = await buildProjectFile(project);
  await writeToHandle(handle, result.blob);
  await getFileLinkRepository().put({ projectId: project.id, fileName: handle.name, handle, savedAt: Date.now() });
  return { mode: "file", fileName: handle.name, warnings: writeWarnings(result) };
}

/** Rewrite the linked file, if there is one and we may write to it. Returns null when the project isn't linked. */
export async function saveProjectToLink(project: Project): Promise<SaveOutcome | "denied" | null> {
  const link = await getFileLinkRepository().get(project.id);
  const handle = link?.handle as FileHandleLike | undefined;
  if (!link || !handle) return null;
  if (!(await ensureWritable(handle))) return "denied";
  const result = await buildProjectFile(project);
  await writeToHandle(handle, result.blob);
  await getFileLinkRepository().put({ ...link, savedAt: Date.now() });
  return { mode: "file", fileName: link.fileName, warnings: writeWarnings(result) };
}

/** Validate a `.tbcs` and store it as a new project in the library. Throws TbcsError with a user-facing message. */
export async function importTbcsFile(file: Blob, handle?: FileHandleLike | null, fileName?: string): Promise<ImportResult> {
  const parsed = await parseTbcs(file);
  const assets = getAssetRepository();
  const result = await importParsedTbcs(parsed, {
    projects: getProjectRepository(),
    assets,
    existingFonts: await assets.list("font"),
    isBundledFamily,
    sanitizeSvg,
    svgSize: svgIntrinsicSize,
    decodeRaster: async (bytes, mime) => {
      const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return size;
    },
    prepareFont: async (assetId, family, bytes, meta) => {
      const face = await loadFace(family, bytes.slice().buffer, { weight: meta.font?.weight, italic: meta.font?.italic, unicodeRange: meta.font?.unicodeRange });
      if (assetId) activateFace(assetId, family, face);
    },
  });
  if (handle) await getFileLinkRepository().put({ projectId: result.project.id, fileName: fileName ?? handle.name, handle, savedAt: Date.now() });
  return result;
}

export const errorMessage = (e: unknown, fallback: string) => (e instanceof TbcsError ? e.message : e instanceof Error && e.name === "StorageError" ? e.message : fallback);

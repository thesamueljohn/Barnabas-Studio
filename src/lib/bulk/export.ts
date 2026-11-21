import JSZip from "jszip";
import type { Project } from "@/lib/document/schema";
import { downloadBlob } from "@/lib/export/download";
import { assertExportable, renderPageToBlob, type RenderOptions } from "@/lib/export/renderPage";
import { safeFileName } from "@/lib/export/names";
import { variationBaseName, variationPaths } from "./names";

export interface BulkItem {
  /** 1-based position among all rows (what the user sees as the row number). */
  row: number;
  label: string;
  project: Project;
}

export interface BulkProgress {
  done: number;
  total: number;
  failed: number;
}

export interface BulkResult {
  filename: string;
  /** Image files written. */
  files: number;
  variations: number;
  failures: { row: number; message: string }[];
}

export class ExportCancelled extends Error {
  constructor() {
    super("Export cancelled.");
    this.name = "ExportCancelled";
  }
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Render every variation into one ZIP. A variation that fails is recorded and skipped, never fatal; the
 * rest still export. Single-page designs become files, carousels become one folder of pages each.
 * Cancelling (via `signal`) discards everything and downloads nothing.
 */
export async function exportBulk(
  jobName: string,
  items: readonly BulkItem[],
  options: RenderOptions,
  hooks: { signal?: AbortSignal; onProgress?: (p: BulkProgress) => void; download?: (blob: Blob, filename: string) => void } = {},
): Promise<BulkResult> {
  if (items.length === 0) throw new Error("There are no variations to export.");
  assertExportable(items[0]!.project, options.scale);

  const zip = new JSZip();
  const root = zip.folder(safeFileName(jobName, "bulk"))!;
  const failures: BulkResult["failures"] = [];
  let files = 0;
  let variations = 0;
  const total = items.length;
  const totalRows = Math.max(...items.map((i) => i.row));

  for (let n = 0; n < items.length; n++) {
    if (hooks.signal?.aborted) throw new ExportCancelled();
    hooks.onProgress?.({ done: n, total, failed: failures.length });
    const item = items[n]!;
    try {
      const paths = variationPaths(variationBaseName(item.row - 1, totalRows, item.label), item.project.pages.length, options.format);
      // Render all pages first so a half-failed carousel doesn't leave a partial folder behind.
      const blobs: Blob[] = [];
      for (let p = 0; p < item.project.pages.length; p++) blobs.push(await renderPageToBlob(item.project, p, options));
      paths.forEach((path, p) => root.file(path, blobs[p]!));
      files += blobs.length;
      variations++;
    } catch (e) {
      failures.push({ row: item.row, message: e instanceof Error ? e.message : "Render failed." });
    }
    await yieldToUi();
  }
  if (hooks.signal?.aborted) throw new ExportCancelled();
  hooks.onProgress?.({ done: total, total, failed: failures.length });
  if (variations === 0) throw new Error(failures[0]?.message ?? "Nothing could be exported.");

  const archive = await zip.generateAsync({ type: "blob", compression: "STORE" });
  if (hooks.signal?.aborted) throw new ExportCancelled();
  const filename = `${safeFileName(jobName, "bulk")}.zip`;
  (hooks.download ?? downloadBlob)(archive, filename);
  return { filename, files, variations, failures };
}

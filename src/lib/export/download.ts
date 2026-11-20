import JSZip from "jszip";
import type { Project } from "@/lib/document/schema";
import { pageFileName, safeFileName } from "./names";
import { renderPageToBlob, type RenderOptions } from "./renderPage";

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface ExportProgress {
  done: number;
  total: number;
}

export interface ExportResult {
  filename: string;
  files: number;
  failures: { page: number; message: string }[];
}

/**
 * Export the given pages. One page downloads directly; several are bundled into a ZIP with the pages
 * in order inside a folder named after the design. Failed pages are reported, not fatal.
 */
export async function exportPages(
  project: Project,
  pageIndexes: readonly number[],
  options: RenderOptions,
  onProgress?: (p: ExportProgress) => void,
): Promise<ExportResult> {
  const failures: ExportResult["failures"] = [];
  const total = pageIndexes.length;
  const count = project.pages.length;

  if (total === 1) {
    const index = pageIndexes[0]!;
    onProgress?.({ done: 0, total });
    const blob = await renderPageToBlob(project, index, options);
    const filename = pageFileName(project.name, index, count, options.format);
    downloadBlob(blob, filename);
    onProgress?.({ done: 1, total });
    return { filename, files: 1, failures };
  }

  const zip = new JSZip();
  const folder = zip.folder(safeFileName(project.name))!;
  let done = 0;
  for (const index of pageIndexes) {
    onProgress?.({ done, total });
    try {
      const blob = await renderPageToBlob(project, index, options);
      folder.file(pageFileName(project.name, index, count, options.format), blob);
      done++;
    } catch (e) {
      failures.push({ page: index + 1, message: e instanceof Error ? e.message : "Render failed." });
    }
  }
  onProgress?.({ done: total, total });
  if (done === 0) throw new Error(failures[0]?.message ?? "Nothing could be exported.");

  const archive = await zip.generateAsync({ type: "blob", compression: "STORE" });
  const filename = `${safeFileName(project.name)}.zip`;
  downloadBlob(archive, filename);
  return { filename, files: done, failures };
}

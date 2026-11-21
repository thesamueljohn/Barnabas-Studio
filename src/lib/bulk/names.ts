import { extensionFor } from "@/lib/export/names";
import { safeFileName } from "@/lib/export/names";
import type { ExportFormat } from "@/lib/export/limits";

/** `007` for 7 of 120: zero-padded so files sort in row order. */
export const rowNumber = (index: number, total: number) => String(index + 1).padStart(Math.max(3, String(total).length), "0");

/** Base name for one variation: "007 Grace and peace" or just "007". */
export function variationBaseName(index: number, total: number, label: string): string {
  const num = rowNumber(index, total);
  const text = safeFileName(label, "").slice(0, 50).trim();
  return text ? `${num} ${text}` : num;
}

/** Path inside the ZIP. Single-page designs are files; carousels get a folder per variation. */
export function variationPaths(baseName: string, pageCount: number, format: ExportFormat): string[] {
  const ext = extensionFor(format);
  if (pageCount <= 1) return [`${baseName}.${ext}`];
  const width = Math.max(2, String(pageCount).length);
  return Array.from({ length: pageCount }, (_, i) => `${baseName}/page-${String(i + 1).padStart(width, "0")}.${ext}`);
}

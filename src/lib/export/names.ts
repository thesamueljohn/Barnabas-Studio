import type { GraphicFormat } from "./limits";

/** Make a string safe to use as a file or folder name on any OS. */
export function safeFileName(name: string, fallback = "design"): string {
  const cleaned = name.replace(/[\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return (cleaned || fallback).slice(0, 80);
}

export const extensionFor = (format: GraphicFormat) => (format === "jpeg" ? "jpg" : format);

export function pageFileName(projectName: string, pageIndex: number, pageCount: number, format: GraphicFormat): string {
  const base = safeFileName(projectName);
  const num = String(pageIndex + 1).padStart(Math.max(2, String(pageCount).length), "0");
  return pageCount > 1 ? `${base}-${num}.${extensionFor(format)}` : `${base}.${extensionFor(format)}`;
}

import type { Project } from "@/lib/document/schema";

export class ExportError extends Error {}

/** Raster image formats rendered through the canvas. */
export type ExportFormat = "png" | "jpeg" | "webp";
/** Everything the editor can export as a finished graphic. */
export type GraphicFormat = ExportFormat | "svg" | "pdf";

/** Browsers cap canvas size; stay well inside the common limits. */
export const MAX_EXPORT_SIDE = 16384;
export const MAX_EXPORT_PIXELS = 200_000_000;

export function exportDimensions(project: Pick<Project, "width" | "height">, scale: number) {
  return { width: Math.round(project.width * scale), height: Math.round(project.height * scale) };
}

export function assertExportable(project: Pick<Project, "width" | "height">, scale: number): void {
  const { width, height } = exportDimensions(project, scale);
  if (width > MAX_EXPORT_SIDE || height > MAX_EXPORT_SIDE || width * height > MAX_EXPORT_PIXELS) {
    throw new ExportError(`${width} × ${height} px is too large for your browser to render. Choose a smaller scale.`);
  }
}

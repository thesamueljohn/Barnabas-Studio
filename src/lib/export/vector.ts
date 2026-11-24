import { fontUsesOf } from "@/hooks/use-fonts-ready";
import type { Page, Project } from "@/lib/document/schema";
import { FONT_CATALOG } from "@/lib/fonts/catalog";
import { resolveFontFamily, SYSTEM_FONTS } from "@/lib/fonts/registry";
import { getAssetRepository } from "@/lib/persistence";
import { layoutElement } from "@/lib/text/canvasLayout";
import { runsOf } from "@/lib/text/runs";
import { ExportError, assertExportable, exportDimensions } from "./limits";
import { renderPageToBlob } from "./renderPage";
import { browserDeflate, buildPdf, splitRgba, type PdfPage } from "./pdf";
import { buildPageSvg, svgSupport, type SvgSupport } from "./svg";

const bundled = new Set<string>([...FONT_CATALOG.map((f) => f.label), ...SYSTEM_FONTS]);

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** @font-face rules (data URIs) for the installed/uploaded fonts the page's text uses. Built-in fonts can't be embedded. */
async function embeddedFontCss(page: Page): Promise<{ css: string; families: Set<string> }> {
  const used = new Set(fontUsesOf(page).map((u) => u.family));
  const repo = getAssetRepository();
  const families = new Set<string>();
  const rules: string[] = [];
  for (const meta of await repo.list("font")) {
    if (!used.has(meta.name)) continue;
    const rec = await repo.get(meta.id);
    if (!rec) continue;
    const data = toBase64(new Uint8Array(await rec.blob.arrayBuffer()));
    families.add(meta.name);
    const fmt = rec.mime === "font/woff2" ? "woff2" : rec.mime === "font/woff" ? "woff" : rec.mime === "font/otf" ? "opentype" : "truetype";
    rules.push(`@font-face{font-family:'${meta.name.replace(/'/g, "")}';src:url(data:${rec.mime};base64,${data}) format('${fmt}');font-weight:${meta.fontWeight ?? 400};font-style:${meta.fontItalic ? "italic" : "normal"}${meta.fontUnicodeRange ? `;unicode-range:${meta.fontUnicodeRange}` : ""}}`);
  }
  return { css: rules.join(""), families };
}

export async function svgSupportFor(page: Page): Promise<SvgSupport> {
  const { families } = await embeddedFontCss(page);
  return svgSupport(page, families, (f) => bundled.has(f));
}

/** One page as an SVG string, with installed/uploaded fonts embedded. */
export async function renderPageToSvg(project: Project, pageIndex: number, options: { transparent?: boolean } = {}): Promise<string> {
  const page = project.pages[pageIndex];
  if (!page) throw new ExportError(`Page ${pageIndex + 1} doesn't exist.`);
  const { css } = await embeddedFontCss(page);
  return buildPageSvg(
    project,
    page,
    {
      layoutOf: (el) => layoutElement(el, runsOf(el) ?? [{ text: el.text }], el.width),
      fontFamily: (label) => `${resolveFontFamily(label)}, sans-serif`,
      fontCss: css,
    },
    options,
  );
}

/** A PDF with one page per requested design page (lossless raster pages, so it matches the PNG exactly). */
export async function renderPagesToPdf(project: Project, pageIndexes: readonly number[], scale: number, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  assertExportable(project, scale);
  const { width, height } = exportDimensions(project, scale);
  const pages: PdfPage[] = [];
  for (const [i, index] of pageIndexes.entries()) {
    onProgress?.(i, pageIndexes.length);
    const png = await renderPageToBlob(project, index, { format: "png", scale });
    const bitmap = await createImageBitmap(png);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new ExportError("The browser couldn't prepare the PDF page.");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { rgb, alpha } = splitRgba(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
    pages.push({ widthPx: project.width, heightPx: project.height, imageWidth: canvas.width || width, imageHeight: canvas.height || height, rgb, alpha });
    canvas.width = canvas.height = 0; // release the bitmap memory before the next page
  }
  onProgress?.(pageIndexes.length, pageIndexes.length);
  const bytes = await buildPdf(pages, { title: project.name }, browserDeflate);
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

export function canEncodeWebp(): boolean {
  try {
    return document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

import { FONT_MIME, MAX_FONT_BYTES, sniffFontFormat } from "@/lib/assets/sniff";
import type { AssetMeta, AssetRepository } from "@/lib/persistence/repository";
import { FONT_CATALOG } from "./catalog";

const catalog = new Map(FONT_CATALOG.map((f) => [f.label, f.css]));
/** Faces registered with document.fonts, by asset id (uploaded fonts and installed Google Fonts). */
const faces = new Map<string, { family: string; face: FontFace }>();

export const SYSTEM_FONTS = ["Georgia", "Arial", "Times New Roman", "Courier New"] as const;

const hasFamily = (family: string) => [...faces.values()].some((f) => f.family === family);

/** CSS font-family string to hand to Konva / canvas for a stored font label. */
export function resolveFontFamily(label: string): string {
  const css = catalog.get(label);
  if (css) return css;
  return hasFamily(label) ? `"${label}"` : /\s/.test(label) ? `"${label}"` : label;
}

export function listCustomFonts(): string[] {
  return [...new Set([...faces.values()].map((f) => f.family))];
}

/** True when a stored font label will render as itself (bundled, system, uploaded or installed). */
export function isFontAvailable(label: string): boolean {
  return catalog.has(label) || (SYSTEM_FONTS as readonly string[]).includes(label) || hasFamily(label);
}

export class FontError extends Error {}

function uniqueFamily(base: string): string {
  let name = base;
  let i = 2;
  while (hasFamily(name) || catalog.has(name)) name = `${base} ${i++}`;
  return name;
}

export interface FaceDescriptors {
  weight?: number;
  italic?: boolean;
  unicodeRange?: string;
}

/** Parse a font file into a FontFace without adding it to the document. Throws if it isn't a usable font. */
export async function loadFace(family: string, data: ArrayBuffer, d: FaceDescriptors = {}): Promise<FontFace> {
  const descriptors: FontFaceDescriptors = {};
  if (d.weight !== undefined) descriptors.weight = String(d.weight);
  if (d.italic !== undefined) descriptors.style = d.italic ? "italic" : "normal";
  if (d.unicodeRange) descriptors.unicodeRange = d.unicodeRange;
  const face = new FontFace(family, data, descriptors);
  await face.load();
  return face;
}

export function activateFace(assetId: string, family: string, face: FontFace): void {
  if (faces.has(assetId)) return;
  document.fonts.add(face);
  faces.set(assetId, { family, face });
}

export function deactivateFace(assetId: string): void {
  const entry = faces.get(assetId);
  if (!entry) return;
  document.fonts.delete(entry.face);
  faces.delete(assetId);
}

/** Validate (by magic bytes, size, and an actual parse) and persist an uploaded font. */
export async function ingestFontFile(file: File, repo: AssetRepository): Promise<AssetMeta> {
  if (file.size > MAX_FONT_BYTES) throw new FontError(`“${file.name}” is larger than ${MAX_FONT_BYTES / 1024 / 1024} MB.`);
  const data = await file.arrayBuffer();
  const format = sniffFontFormat(new Uint8Array(data, 0, Math.min(4, data.byteLength)));
  if (!format) throw new FontError(`“${file.name}” isn't a supported font. Use TTF, OTF, WOFF or WOFF2.`);

  const family = uniqueFamily(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Custom font");
  let face: FontFace;
  try {
    face = await loadFace(family, data);
  } catch {
    throw new FontError(`“${file.name}” couldn't be loaded. The font file may be corrupted.`);
  }
  const blob = new Blob([data], { type: FONT_MIME[format] });
  const meta = await repo.add({ kind: "font", name: family, mime: blob.type, size: blob.size, fontSource: "upload" }, blob);
  activateFace(meta.id, family, face);
  return meta;
}

/** Re-register all saved fonts (call once when the editor starts). */
export async function restoreCustomFonts(repo: AssetRepository): Promise<void> {
  const fonts = await repo.list("font");
  await Promise.all(
    fonts.map(async (meta) => {
      if (faces.has(meta.id)) return;
      const record = await repo.get(meta.id);
      if (!record) return;
      try {
        const face = await loadFace(meta.name, await record.blob.arrayBuffer(), { weight: meta.fontWeight, italic: meta.fontItalic, unicodeRange: meta.fontUnicodeRange });
        activateFace(meta.id, meta.name, face);
      } catch {
        /* a broken saved font must not block the editor */
      }
    }),
  );
}

export interface FontUse {
  family: string;
  weight: number;
  italic: boolean;
}

/** Wait until every font in use has actually loaded, so canvas text and exports match what users see. */
export async function ensureFontsLoaded(uses: readonly FontUse[]): Promise<void> {
  const seen = new Set<string>();
  const jobs: Promise<unknown>[] = [];
  for (const u of uses) {
    const spec = `${u.italic ? "italic " : ""}${u.weight} 32px ${resolveFontFamily(u.family)}`;
    if (seen.has(spec)) continue;
    seen.add(spec);
    jobs.push(document.fonts.load(spec).catch(() => []));
  }
  await Promise.all(jobs);
  await document.fonts.ready;
}

import { FONT_MIME, MAX_FONT_BYTES, sniffFontFormat } from "@/lib/assets/sniff";
import type { AssetMeta, AssetRepository } from "@/lib/persistence/repository";
import { FONT_CATALOG } from "./catalog";

const catalog = new Map(FONT_CATALOG.map((f) => [f.label, f.css]));
/** Custom (uploaded) fonts registered with document.fonts under their label. */
const custom = new Set<string>();

export const SYSTEM_FONTS = ["Georgia", "Arial", "Times New Roman", "Courier New"] as const;

/** CSS font-family string to hand to Konva / canvas for a stored font label. */
export function resolveFontFamily(label: string): string {
  const css = catalog.get(label);
  if (css) return css;
  return custom.has(label) ? `"${label}"` : /\s/.test(label) ? `"${label}"` : label;
}

export function listCustomFonts(): string[] {
  return [...custom];
}

export class FontError extends Error {}

function uniqueFamily(base: string): string {
  let name = base;
  let i = 2;
  while (custom.has(name) || catalog.has(name)) name = `${base} ${i++}`;
  return name;
}

async function registerFont(family: string, data: ArrayBuffer): Promise<void> {
  const face = new FontFace(family, data);
  await face.load(); // throws if the file isn't a usable font
  document.fonts.add(face);
  custom.add(family);
}

/** Validate (by magic bytes, size, and an actual parse) and persist an uploaded font. */
export async function ingestFontFile(file: File, repo: AssetRepository): Promise<AssetMeta> {
  if (file.size > MAX_FONT_BYTES) throw new FontError(`“${file.name}” is larger than ${MAX_FONT_BYTES / 1024 / 1024} MB.`);
  const data = await file.arrayBuffer();
  const format = sniffFontFormat(new Uint8Array(data, 0, Math.min(4, data.byteLength)));
  if (!format) throw new FontError(`“${file.name}” isn't a supported font. Use TTF, OTF, WOFF or WOFF2.`);

  const family = uniqueFamily(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Custom font");
  try {
    await registerFont(family, data);
  } catch {
    throw new FontError(`“${file.name}” couldn't be loaded. The font file may be corrupted.`);
  }
  const blob = new Blob([data], { type: FONT_MIME[format] });
  return repo.add({ kind: "font", name: family, mime: blob.type, size: blob.size }, blob);
}

/** Re-register all saved custom fonts (call once when the editor starts). */
export async function restoreCustomFonts(repo: AssetRepository): Promise<void> {
  const fonts = await repo.list("font");
  await Promise.all(
    fonts.map(async (meta) => {
      if (custom.has(meta.name)) return;
      const record = await repo.get(meta.id);
      if (!record) return;
      try {
        await registerFont(meta.name, await record.blob.arrayBuffer());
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

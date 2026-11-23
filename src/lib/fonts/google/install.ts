import { sniffFontFormat } from "@/lib/assets/sniff";
import type { AssetMeta, AssetRepository } from "@/lib/persistence/repository";
import { activateFace, deactivateFace, loadFace } from "../registry";
import type { GoogleFontEntry } from "./catalog";
import { buildCssUrl, parseFontFaceCss, selectFaces, type ParsedFace } from "./css";

export class GoogleFontError extends Error {}

/** Safety limits: a hostile or broken response can't fill the user's storage. */
export const MAX_FACE_BYTES = 2 * 1024 * 1024;
export const MAX_FAMILY_BYTES = 24 * 1024 * 1024;
export const MAX_FACES = 40;

export interface InstallDeps {
  fetch: typeof fetch;
  repo: AssetRepository;
  /** Parse + register a downloaded face. Injected so unit tests don't need FontFace. */
  register?: (assetId: string, family: string, data: ArrayBuffer, face: ParsedFace) => Promise<void>;
  /** Parse only (before anything is stored). */
  validate?: (family: string, data: ArrayBuffer, face: ParsedFace) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
}

const browserValidate: NonNullable<InstallDeps["validate"]> = async (family, data, f) => {
  await loadFace(family, data, { weight: f.weight, italic: f.italic, unicodeRange: f.unicodeRange });
};
const browserRegister: NonNullable<InstallDeps["register"]> = async (id, family, data, f) => {
  activateFace(id, family, await loadFace(family, data, { weight: f.weight, italic: f.italic, unicodeRange: f.unicodeRange }));
};

/** The faces of `family` already stored on this device. */
export const installedFaces = (fonts: readonly AssetMeta[], family: string) => fonts.filter((f) => f.fontSource === "google" && f.name === family);

/** Download a family from Google Fonts and store each face on this device. All-or-nothing. */
export async function installGoogleFont(entry: GoogleFontEntry, existing: readonly AssetMeta[], deps: InstallDeps): Promise<AssetMeta[]> {
  const { repo } = deps;
  const validate = deps.validate ?? browserValidate;
  const register = deps.register ?? browserRegister;

  let css: string;
  try {
    const res = await deps.fetch(buildCssUrl(entry), { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new GoogleFontError(`Google Fonts doesn't offer “${entry.family}” with these styles (HTTP ${res.status}).`);
    css = await res.text();
  } catch (e) {
    if (e instanceof GoogleFontError) throw e;
    throw new GoogleFontError("Couldn't reach Google Fonts. Check your connection and try again; fonts you've already installed keep working offline.");
  }

  const faces = selectFaces(parseFontFaceCss(css));
  if (faces.length === 0) throw new GoogleFontError(`Google Fonts returned no usable files for “${entry.family}”.`);
  if (faces.length > MAX_FACES) throw new GoogleFontError(`“${entry.family}” has too many styles to install safely.`);

  // Download and validate everything before storing anything.
  const downloaded: { face: ParsedFace; blob: Blob; data: ArrayBuffer }[] = [];
  let total = 0;
  let done = 0;
  for (const face of faces) {
    let data: ArrayBuffer;
    try {
      const res = await deps.fetch(face.url, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error(String(res.status));
      data = await res.arrayBuffer();
    } catch {
      throw new GoogleFontError(`Downloading “${entry.family}” was interrupted. Nothing was installed; try again.`);
    }
    total += data.byteLength;
    if (data.byteLength > MAX_FACE_BYTES || total > MAX_FAMILY_BYTES) throw new GoogleFontError(`“${entry.family}” is larger than the safety limit, so it wasn't installed.`);
    if (sniffFontFormat(new Uint8Array(data, 0, 4)) !== "woff2") throw new GoogleFontError(`Google Fonts returned an unexpected file for “${entry.family}”, so it wasn't installed.`);
    try {
      await validate(entry.family, data, face);
    } catch {
      throw new GoogleFontError(`A downloaded “${entry.family}” file couldn't be read, so nothing was installed.`);
    }
    downloaded.push({ face, blob: new Blob([data], { type: "font/woff2" }), data });
    deps.onProgress?.(++done, faces.length);
  }

  // Replace any previous install of this family only once the new one is fully downloaded.
  const previous = installedFaces(existing, entry.family);
  const added: AssetMeta[] = [];
  try {
    for (const d of downloaded) {
      const meta = await repo.add(
        { kind: "font", name: entry.family, mime: "font/woff2", size: d.blob.size, fontSource: "google", fontWeight: d.face.weight, fontItalic: d.face.italic, fontSubset: d.face.subset, fontUnicodeRange: d.face.unicodeRange },
        d.blob,
      );
      added.push(meta);
      await register(meta.id, entry.family, d.data, d.face);
    }
  } catch (e) {
    for (const m of added) {
      deactivateFace(m.id);
      await repo.remove(m.id).catch(() => undefined);
    }
    throw new GoogleFontError(e instanceof Error && /storage/i.test(e.message) ? e.message : `“${entry.family}” couldn't be saved. Browser storage may be full.`);
  }
  for (const m of previous) {
    deactivateFace(m.id);
    await repo.remove(m.id).catch(() => undefined);
  }
  return added;
}

/** Remove every stored face of a family (Google or uploaded, by family name). */
export async function removeFontFamily(family: string, fonts: readonly AssetMeta[], repo: AssetRepository): Promise<void> {
  for (const f of fonts.filter((x) => x.name === family)) {
    deactivateFace(f.id);
    await repo.remove(f.id);
  }
}

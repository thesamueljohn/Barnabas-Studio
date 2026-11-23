import JSZip from "jszip";
import type { Project } from "@/lib/document/schema";
import type { AssetMeta, AssetRecord } from "@/lib/persistence/repository";
import { collectFontFamilies, collectImageAssetIds } from "./collect";
import { TBCS_FORMAT, TBCS_FORMAT_VERSION, type Manifest, type ManifestAsset } from "./format";

export interface WriteDeps {
  getAsset: (id: string) => Promise<AssetRecord | null>;
  /** All stored font faces (so the faces of the used families can be bundled). */
  listFonts: () => Promise<AssetMeta[]>;
  /** Font families that ship with the app and never need bundling. */
  isBundledFamily: (family: string) => boolean;
  now?: () => number;
  appVersion?: string;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "font/woff2": "woff2",
  "font/woff": "woff",
  "font/ttf": "ttf",
  "font/otf": "otf",
};

export interface WriteResult {
  blob: Blob;
  manifest: Manifest;
  /** Referenced assets that weren't found on this device (the file is still written). */
  missingAssets: string[];
  /** Used font families that are neither bundled nor stored on this device (they're recorded by name only). */
  missingFonts: string[];
}

/** Build a `.tbcs` archive for a project. Reads assets through the injected getters, so it never touches storage itself. */
export async function buildTbcs(project: Project, deps: WriteDeps): Promise<WriteResult> {
  const zip = new JSZip();
  const assets: ManifestAsset[] = [];
  const missingAssets: string[] = [];

  const addAsset = async (rec: AssetRecord, kind: "image" | "font") => {
    const ext = EXT[rec.mime];
    if (!ext) return false;
    const bytes = new Uint8Array(await rec.blob.arrayBuffer());
    const path = `${kind === "image" ? "assets" : "fonts"}/${rec.id}.${ext}`;
    zip.file(path, bytes, { compression: "STORE" }); // images and fonts are already compressed
    assets.push({
      id: rec.id,
      kind,
      name: rec.name,
      mime: rec.mime,
      size: bytes.byteLength,
      sha256: await sha256Hex(bytes),
      path,
      ...(rec.width ? { width: rec.width, height: rec.height } : {}),
      ...(kind === "font" ? { font: { source: rec.fontSource ?? "upload", weight: rec.fontWeight, italic: rec.fontItalic, subset: rec.fontSubset, unicodeRange: rec.fontUnicodeRange } } : {}),
    });
    return true;
  };

  for (const id of collectImageAssetIds(project)) {
    const rec = await deps.getAsset(id);
    if (!rec || !(await addAsset(rec, "image"))) missingAssets.push(id);
  }

  const families = new Set(collectFontFamilies(project).filter((f) => !deps.isBundledFamily(f)));
  const found = new Set<string>();
  for (const meta of await deps.listFonts()) {
    if (!families.has(meta.name)) continue;
    const rec = await deps.getAsset(meta.id);
    if (rec && (await addAsset(rec, "font"))) found.add(meta.name);
  }
  // System fonts (Georgia, Arial…) have no files to store; they're recorded only by name in the document.
  const missingFonts = [...families].filter((f) => !found.has(f));

  const manifest: Manifest = {
    format: TBCS_FORMAT,
    formatVersion: TBCS_FORMAT_VERSION,
    app: { name: "Barnabas Studio", version: deps.appVersion },
    createdAt: (deps.now ?? Date.now)(),
    project: { name: project.name, kind: project.kind, width: project.width, height: project.height, pageCount: project.pages.length, schemaVersion: project.schemaVersion },
    assets,
    missingAssets,
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2), { compression: "DEFLATE" });
  zip.file("document.json", JSON.stringify(project), { compression: "DEFLATE" });

  const blob = await zip.generateAsync({ type: "blob", mimeType: "application/zip" });
  return { blob, manifest, missingAssets, missingFonts };
}

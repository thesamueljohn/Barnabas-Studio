import JSZip from "jszip";
import { DocumentError, migrateAndValidate } from "@/lib/document/migrations";
import type { Project } from "@/lib/document/schema";
import { FONT_MIME, MAX_FONT_BYTES, MAX_IMAGE_BYTES, sniffFontFormat, sniffImageType } from "@/lib/assets/sniff";
import { collectImageAssetIds } from "./collect";
import { ASSET_PATH, LIMITS, TBCS_FORMAT_VERSION, TbcsError, manifestSchema, type Manifest, type ManifestAsset } from "./format";
import { sha256Hex } from "./write";

export interface ParsedAsset {
  meta: ManifestAsset;
  bytes: Uint8Array;
}

export interface ParsedTbcs {
  manifest: Manifest;
  project: Project;
  assets: ParsedAsset[];
  warnings: string[];
}

type SizedEntry = JSZip.JSZipObject & { _data?: { uncompressedSize?: number } };

const decoder = new TextDecoder("utf-8", { fatal: true });

async function toBytes(input: Blob | ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return new Uint8Array(await input.arrayBuffer());
}

/**
 * Open and fully validate a `.tbcs` archive without storing anything. Everything in it is untrusted:
 * names, sizes, hashes, file types and the document are all checked, and any problem throws a TbcsError
 * with a message fit to show the user.
 */
export async function parseTbcs(input: Blob | ArrayBuffer | Uint8Array): Promise<ParsedTbcs> {
  const size = input instanceof Blob ? input.size : input.byteLength;
  if (size > LIMITS.fileBytes) throw new TbcsError("too-large", `This file is larger than ${LIMITS.fileBytes / 1024 / 1024} MB, which is more than Barnabas Studio will open.`);
  if (size < 22) throw new TbcsError("not-a-zip", "This isn't a Barnabas Studio project file.");

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await toBytes(input));
  } catch {
    throw new TbcsError("not-a-zip", "This isn't a Barnabas Studio project file (it couldn't be read as a project archive).");
  }

  const entries = Object.values(zip.files) as SizedEntry[];
  if (entries.length > LIMITS.entries) throw new TbcsError("unsafe", "This file contains too many items to open safely.");

  // 1. Names and declared sizes, before anything is decompressed.
  let declaredTotal = 0;
  for (const e of entries) {
    if (e.dir) {
      if (e.name !== "assets/" && e.name !== "fonts/") throw new TbcsError("unsafe", "This file contains unexpected folders, so it wasn't opened.");
      continue;
    }
    if (e.name !== "manifest.json" && e.name !== "document.json" && !ASSET_PATH.test(e.name)) {
      throw new TbcsError("unsafe", "This file contains unexpected files, so it wasn't opened.");
    }
    const declared = e._data?.uncompressedSize;
    if (typeof declared !== "number") throw new TbcsError("corrupt", "This project file is damaged.");
    const cap = e.name === "manifest.json" ? LIMITS.manifestBytes : e.name === "document.json" ? LIMITS.documentBytes : LIMITS.entryBytes;
    if (declared > cap) throw new TbcsError("unsafe", `“${e.name}” is larger than the safety limit, so the file wasn't opened.`);
    declaredTotal += declared;
    if (declaredTotal > LIMITS.totalBytes) throw new TbcsError("unsafe", "This file expands to more than Barnabas Studio will open safely.");
  }

  const readText = async (name: string, cap: number): Promise<string> => {
    const entry = zip.file(name);
    if (!entry) throw new TbcsError("not-tbcs", name === "manifest.json" ? "This archive isn't a Barnabas Studio project (no manifest)." : "This project file has no document, so it can't be opened.");
    const bytes = await entry.async("uint8array");
    if (bytes.byteLength > cap) throw new TbcsError("unsafe", `“${name}” is larger than the safety limit.`);
    try {
      return decoder.decode(bytes);
    } catch {
      throw new TbcsError("corrupt", `“${name}” is damaged.`);
    }
  };

  // 2. Manifest.
  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(await readText("manifest.json", LIMITS.manifestBytes));
  } catch (e) {
    if (e instanceof TbcsError) throw e;
    throw new TbcsError("corrupt", "The project manifest is damaged.");
  }
  if (typeof manifestRaw !== "object" || manifestRaw === null || (manifestRaw as { format?: unknown }).format !== "tbcs") {
    throw new TbcsError("not-tbcs", "This archive isn't a Barnabas Studio project file.");
  }
  const fv = (manifestRaw as { formatVersion?: unknown }).formatVersion;
  if (typeof fv === "number" && fv > TBCS_FORMAT_VERSION) {
    throw new TbcsError("too-new", `This file was saved by a newer version of Barnabas Studio (file format v${fv}; this version reads up to v${TBCS_FORMAT_VERSION}). Update the app to open it.`);
  }
  const parsedManifest = manifestSchema.safeParse(manifestRaw);
  if (!parsedManifest.success) throw new TbcsError("corrupt", `The project manifest is invalid (${parsedManifest.error.issues[0]?.message ?? "unknown problem"}).`);
  const manifest = parsedManifest.data;

  // 3. Document (migrated + validated by the same code that loads stored projects).
  let project: Project;
  try {
    project = migrateAndValidate(JSON.parse(await readText("document.json", LIMITS.documentBytes)));
  } catch (e) {
    if (e instanceof TbcsError) throw e;
    if (e instanceof DocumentError) {
      throw new TbcsError(e.code === "too-new" ? "too-new" : "corrupt", e.code === "too-new" ? `${e.message} Update the app to open this file.` : `The design inside this file is damaged. ${e.message}`);
    }
    throw new TbcsError("corrupt", "The design inside this file is damaged.");
  }

  // 4. Assets: listed, present, the right size, the right hash, and really the kind of file they claim to be.
  const seen = new Set<string>();
  const assets: ParsedAsset[] = [];
  let total = 0;
  for (const meta of manifest.assets) {
    if (seen.has(meta.id)) throw new TbcsError("corrupt", "The project manifest lists the same file twice.");
    seen.add(meta.id);
    const expectedDir = meta.kind === "image" ? "assets/" : "fonts/";
    if (!meta.path.startsWith(expectedDir) || !meta.path.slice(expectedDir.length).startsWith(`${meta.id}.`)) throw new TbcsError("corrupt", `“${meta.name}” is listed with an invalid location.`);
    const entry = zip.file(meta.path);
    if (!entry) throw new TbcsError("corrupt", `“${meta.name}” is missing from the file.`);
    const bytes = await entry.async("uint8array");
    total += bytes.byteLength;
    if (total > LIMITS.totalBytes) throw new TbcsError("unsafe", "This file expands to more than Barnabas Studio will open safely.");
    if (bytes.byteLength !== meta.size) throw new TbcsError("corrupt", `“${meta.name}” doesn't match its recorded size.`);
    if ((await sha256Hex(bytes)) !== meta.sha256) throw new TbcsError("corrupt", `“${meta.name}” is damaged (checksum mismatch).`);
    if (meta.kind === "image") {
      if (bytes.byteLength > MAX_IMAGE_BYTES) throw new TbcsError("unsafe", `“${meta.name}” is larger than the image limit.`);
      const type = sniffImageType(bytes.subarray(0, 1024));
      if (!type || type !== meta.mime) throw new TbcsError("corrupt", `“${meta.name}” isn't the image type it claims to be.`);
    } else {
      if (bytes.byteLength > MAX_FONT_BYTES) throw new TbcsError("unsafe", `Font “${meta.name}” is larger than the font limit.`);
      const format = sniffFontFormat(bytes.subarray(0, 4));
      if (!format || FONT_MIME[format] !== meta.mime) throw new TbcsError("corrupt", `Font “${meta.name}” isn't the type it claims to be.`);
    }
    assets.push({ meta, bytes });
  }

  const warnings: string[] = [];
  const have = new Set(assets.filter((a) => a.meta.kind === "image").map((a) => a.meta.id));
  const lost = collectImageAssetIds(project).filter((id) => !have.has(id));
  if (lost.length) warnings.push(`${lost.length} image${lost.length > 1 ? "s" : ""} this design uses ${lost.length > 1 ? "weren't" : "wasn't"} in the file, so ${lost.length > 1 ? "they'll" : "it'll"} appear empty.`);
  return { manifest, project, assets, warnings };
}

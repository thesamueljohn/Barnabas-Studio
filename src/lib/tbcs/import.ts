import { newId } from "@/lib/document/factories";
import type { Project } from "@/lib/document/schema";
import type { AssetMeta, AssetRepository, ProjectRepository } from "@/lib/persistence/repository";
import { remapAssetIds } from "./collect";
import { TbcsError } from "./format";
import type { ParsedAsset, ParsedTbcs } from "./read";

export interface ImportDeps {
  projects: ProjectRepository;
  assets: AssetRepository;
  /** Font faces already stored on this device. */
  existingFonts: readonly AssetMeta[];
  /** Families that ship with the app; a file can't redefine them. */
  isBundledFamily: (family: string) => boolean;
  /** Returns clean SVG text (throws if unusable). */
  sanitizeSvg: (source: string) => string;
  svgSize: (svg: string) => { width: number; height: number } | null;
  /** Decodes a raster image and returns its real size (throws if it can't be decoded). */
  decodeRaster: (bytes: Uint8Array, mime: string) => Promise<{ width: number; height: number }>;
  /** Parses a font and makes it usable now. Throws if the file isn't a usable font. */
  prepareFont: (assetId: string | null, family: string, bytes: Uint8Array, meta: ParsedAsset["meta"]) => Promise<void>;
  /** Called to undo a prepared font if the import fails part way. */
  releaseFont?: (assetId: string) => void;
  now?: () => number;
}

export interface ImportResult {
  project: Project;
  warnings: string[];
  imagesAdded: number;
  fontsAdded: string[];
}

const MAX_IMAGE_PIXELS = 16384;

/**
 * Store a validated `.tbcs` as a NEW project. Existing projects, assets and fonts are never overwritten:
 * the design gets a fresh id and its images are stored under fresh ids. All-or-nothing.
 */
export async function importParsedTbcs(parsed: ParsedTbcs, deps: ImportDeps): Promise<ImportResult> {
  const warnings = [...parsed.warnings];
  const idMap = new Map<string, string>();
  const added: string[] = [];
  const fontsAdded: string[] = [];
  let imagesAdded = 0;
  const rollback = async () => {
    for (const id of added) {
      deps.releaseFont?.(id);
      await deps.assets.remove(id).catch(() => undefined);
    }
  };

  try {
    for (const a of parsed.assets.filter((x) => x.meta.kind === "image")) {
      let bytes: Uint8Array = a.bytes;
      let width: number | undefined;
      let height: number | undefined;
      try {
        if (a.meta.mime === "image/svg+xml") {
          const clean = deps.sanitizeSvg(new TextDecoder().decode(bytes));
          bytes = new TextEncoder().encode(clean);
          ({ width, height } = deps.svgSize(clean) ?? { width: 512, height: 512 });
        } else {
          ({ width, height } = await deps.decodeRaster(bytes, a.meta.mime));
          if (width > MAX_IMAGE_PIXELS || height > MAX_IMAGE_PIXELS) throw new Error("too large");
        }
      } catch {
        throw new TbcsError("corrupt", `The image “${a.meta.name}” in this file couldn't be read, so nothing was imported.`);
      }
      const blob = new Blob([bytes as BlobPart], { type: a.meta.mime });
      const meta = await deps.assets.add({ kind: "image", name: a.meta.name, mime: a.meta.mime, size: blob.size, width, height }, blob);
      added.push(meta.id);
      idMap.set(a.meta.id, meta.id);
      imagesAdded++;
    }

    const byFamily = new Map<string, ParsedAsset[]>();
    for (const a of parsed.assets.filter((x) => x.meta.kind === "font")) byFamily.set(a.meta.name, [...(byFamily.get(a.meta.name) ?? []), a]);
    for (const [family, faces] of byFamily) {
      if (deps.isBundledFamily(family)) continue;
      if (deps.existingFonts.some((f) => f.name === family)) {
        warnings.push(`You already have a font named “${family}”, so the one in the file wasn't added.`);
        continue;
      }
      for (const f of faces) {
        try {
          await deps.prepareFont(null, family, f.bytes, f.meta); // validate only
        } catch {
          throw new TbcsError("corrupt", `The font “${family}” in this file couldn't be read, so nothing was imported.`);
        }
      }
      for (const f of faces) {
        const blob = new Blob([f.bytes as BlobPart], { type: f.meta.mime });
        const meta = await deps.assets.add(
          {
            kind: "font",
            name: family,
            mime: f.meta.mime,
            size: blob.size,
            fontSource: f.meta.font?.source ?? "upload",
            fontWeight: f.meta.font?.weight,
            fontItalic: f.meta.font?.italic,
            fontSubset: f.meta.font?.subset,
            fontUnicodeRange: f.meta.font?.unicodeRange,
          },
          blob,
        );
        added.push(meta.id);
        await deps.prepareFont(meta.id, family, f.bytes, f.meta);
      }
      fontsAdded.push(family);
    }

    const now = (deps.now ?? Date.now)();
    const project: Project = { ...remapAssetIds(parsed.project, idMap), id: newId(), createdAt: now, updatedAt: now };
    await deps.projects.create(project);
    return { project, warnings, imagesAdded, fontsAdded };
  } catch (e) {
    await rollback();
    throw e;
  }
}

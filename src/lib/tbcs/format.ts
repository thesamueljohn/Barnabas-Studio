import { z } from "zod";

/**
 * `.tbcs` — the native Barnabas Studio project file. A ZIP archive:
 *
 *   manifest.json   what is inside, with a SHA-256 for every file (see manifestSchema)
 *   document.json   the project document (same schema the app stores; migrated on open)
 *   assets/<id>.<ext>  images the project uses (png, jpg, webp, svg)
 *   fonts/<id>.<ext>   font files for the non-bundled fonts the project uses (woff2, woff, ttf, otf)
 *
 * `formatVersion` changes only for incompatible container changes. Document changes are handled by the
 * document's own `schemaVersion` and migrations, so old files keep opening.
 */
export const TBCS_FORMAT = "tbcs";
export const TBCS_FORMAT_VERSION = 1;
export const TBCS_EXTENSION = ".tbcs";
export const TBCS_MIME = "application/vnd.barnabas.tbcs+zip";

/** Safety limits applied when opening a file from anywhere. */
export const LIMITS = {
  /** The archive as picked from disk. */
  fileBytes: 300 * 1024 * 1024,
  /** Everything after decompression. */
  totalBytes: 600 * 1024 * 1024,
  entryBytes: 60 * 1024 * 1024,
  documentBytes: 20 * 1024 * 1024,
  manifestBytes: 2 * 1024 * 1024,
  entries: 2000,
  assets: 1000,
} as const;

const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
export const ASSET_PATH = /^(assets|fonts)\/([A-Za-z0-9_-]{1,64})\.(png|jpg|webp|svg|woff2|woff|ttf|otf)$/;

export const manifestAssetSchema = z.object({
  id: z.string().regex(idPattern),
  kind: z.enum(["image", "font"]),
  name: z.string().min(1).max(300),
  mime: z.string().max(100),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  path: z.string().regex(ASSET_PATH),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  font: z
    .object({
      source: z.enum(["upload", "google"]),
      weight: z.number().int().min(100).max(900).optional(),
      italic: z.boolean().optional(),
      subset: z.string().max(40).optional(),
      unicodeRange: z.string().max(2000).optional(),
    })
    .optional(),
});

export const manifestSchema = z.object({
  format: z.literal(TBCS_FORMAT),
  formatVersion: z.number().int().min(1),
  app: z.object({ name: z.string().max(100), version: z.string().max(40).optional() }),
  createdAt: z.number(),
  project: z.object({
    name: z.string().max(200),
    kind: z.string().max(40),
    width: z.number(),
    height: z.number(),
    pageCount: z.number().int(),
    schemaVersion: z.number().int(),
  }),
  assets: z.array(manifestAssetSchema).max(LIMITS.assets),
  /** Asset ids the document referenced but that weren't on this device when the file was written. */
  missingAssets: z.array(z.string().max(100)).max(LIMITS.assets).default([]),
});

export type Manifest = z.infer<typeof manifestSchema>;
export type ManifestAsset = z.infer<typeof manifestAssetSchema>;

export type TbcsErrorCode = "too-large" | "not-a-zip" | "not-tbcs" | "too-new" | "corrupt" | "unsafe";

export class TbcsError extends Error {
  constructor(
    readonly code: TbcsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "TbcsError";
  }
}

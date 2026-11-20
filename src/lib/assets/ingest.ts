import type { AssetMeta, AssetRepository } from "@/lib/persistence/repository";
import { MAX_IMAGE_BYTES, sniffImageType, type ImageMime } from "./sniff";
import { sanitizeSvg, svgIntrinsicSize, SvgSanitizeError } from "./sanitizeSvg";

export class AssetError extends Error {}

/** Photos larger than this are downscaled on import to keep decoding and memory fast. */
export const MAX_RASTER_DIMENSION = 4096;

async function readBytes(file: Blob, length: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, length).arrayBuffer());
}

async function decodeRaster(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new AssetError("This image is corrupted or can't be decoded.");
  }
}

async function downscaleIfNeeded(blob: Blob, bitmap: ImageBitmap, mime: ImageMime): Promise<{ blob: Blob; width: number; height: number }> {
  const { width, height } = bitmap;
  const longest = Math.max(width, height);
  if (longest <= MAX_RASTER_DIMENSION) return { blob, width, height };

  const scale = MAX_RASTER_DIMENSION / longest;
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { blob, width, height };
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.92));
  return out ? { blob: out, width: w, height: h } : { blob, width, height };
}

export interface IngestResult {
  asset: AssetMeta;
  /** True when the image was downscaled to fit MAX_RASTER_DIMENSION. */
  downscaled: boolean;
}

/** Validate, sanitise/downscale and persist one image file. Throws AssetError with a user-facing message. */
export async function ingestImageFile(file: File, repo: AssetRepository): Promise<IngestResult> {
  if (file.size === 0) throw new AssetError(`“${file.name}” is empty.`);
  if (file.size > MAX_IMAGE_BYTES) throw new AssetError(`“${file.name}” is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`);

  const mime = sniffImageType(await readBytes(file, 1024));
  if (!mime) throw new AssetError(`“${file.name}” isn't a supported image. Use PNG, JPEG, WebP or SVG.`);

  const name = file.name.replace(/\.[^.]+$/, "") || "Image";

  if (mime === "image/svg+xml") {
    let clean: string;
    try {
      clean = sanitizeSvg(await file.text());
    } catch (e) {
      throw new AssetError(e instanceof SvgSanitizeError ? e.message : "This SVG couldn't be read.");
    }
    const size = svgIntrinsicSize(clean) ?? { width: 512, height: 512 };
    const blob = new Blob([clean], { type: "image/svg+xml" });
    const asset = await repo.add({ kind: "image", name, mime, size: blob.size, ...size }, blob);
    return { asset, downscaled: false };
  }

  const bitmap = await decodeRaster(file);
  try {
    const typed = file.type === mime ? file : new Blob([file], { type: mime });
    const { blob, width, height } = await downscaleIfNeeded(typed, bitmap, mime);
    const asset = await repo.add({ kind: "image", name, mime, size: blob.size, width, height }, blob);
    return { asset, downscaled: blob !== typed };
  } finally {
    bitmap.close();
  }
}

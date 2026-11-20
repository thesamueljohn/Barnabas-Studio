import { getAssetRepository } from "@/lib/persistence";

export interface LoadedImage {
  image: HTMLImageElement;
  width: number;
  height: number;
}

const cache = new Map<string, Promise<LoadedImage | null>>();

/**
 * Decode an asset once and share the HTMLImageElement between the live canvas, thumbnails and export.
 * Resolves to null if the asset is missing or fails to decode (callers draw a placeholder).
 */
export function loadAssetImage(assetId: string): Promise<LoadedImage | null> {
  let entry = cache.get(assetId);
  if (!entry) {
    entry = (async () => {
      try {
        const record = await getAssetRepository().get(assetId);
        if (!record) return null;
        const url = URL.createObjectURL(record.blob);
        const image = new Image();
        image.decoding = "async";
        image.src = url;
        await image.decode();
        // The decoded bitmap stays valid after the URL is revoked.
        URL.revokeObjectURL(url);
        return { image, width: image.naturalWidth || record.width || 1, height: image.naturalHeight || record.height || 1 };
      } catch {
        return null;
      }
    })();
    cache.set(assetId, entry);
  }
  return entry;
}

/** Forget a cached image (after the asset is deleted). */
export function evictAssetImage(assetId: string): void {
  cache.delete(assetId);
}

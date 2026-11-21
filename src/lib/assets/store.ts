"use client";

import { toast } from "sonner";
import { create } from "zustand";
import { ingestFontFile, FontError, restoreCustomFonts } from "@/lib/fonts/registry";
import { getAssetRepository, type AssetMeta } from "@/lib/persistence";
import { AssetError, ingestImageFile } from "./ingest";
import { evictAssetImage } from "./imageCache";

interface AssetsState {
  images: AssetMeta[];
  fonts: AssetMeta[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  load: () => Promise<void>;
  /** Import files one by one; failures are reported per file and never block the rest. */
  addImages: (files: File[]) => Promise<AssetMeta[]>;
  addFont: (file: File) => Promise<void>;
  /** Store an image the app produced itself (e.g. a background-removed copy). */
  addGenerated: (meta: { name: string; width: number; height: number }, blob: Blob) => Promise<AssetMeta>;
  remove: (asset: AssetMeta) => Promise<void>;
}

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Shared upload library (images + custom fonts), persisted in IndexedDB. */
export const useAssets = create<AssetsState>((set, get) => ({
  images: [],
  fonts: [],
  status: "idle",
  error: null,

  load: async () => {
    if (get().status === "loading") return;
    set({ status: "loading", error: null });
    try {
      const repo = getAssetRepository();
      const [images, fonts] = await Promise.all([repo.list("image"), repo.list("font")]);
      await restoreCustomFonts(repo);
      set({ images, fonts, status: "ready" });
    } catch (e) {
      set({ status: "error", error: message(e, "Could not load your uploads.") });
    }
  },

  addImages: async (files) => {
    const repo = getAssetRepository();
    const added: AssetMeta[] = [];
    for (const file of files) {
      try {
        const { asset, downscaled } = await ingestImageFile(file, repo);
        added.push(asset);
        set({ images: [asset, ...get().images] });
        if (downscaled) toast.info(`“${file.name}” was resized to fit within 4096 px.`);
      } catch (e) {
        toast.error(e instanceof AssetError ? e.message : message(e, `Couldn't import “${file.name}”.`));
      }
    }
    return added;
  },

  addGenerated: async ({ name, width, height }, blob) => {
    const asset = await getAssetRepository().add({ kind: "image", name, mime: blob.type || "image/png", size: blob.size, width, height }, blob);
    set({ images: [asset, ...get().images] });
    return asset;
  },

  addFont: async (file) => {
    try {
      const meta = await ingestFontFile(file, getAssetRepository());
      set({ fonts: [meta, ...get().fonts] });
      toast.success(`Added font “${meta.name}”.`);
    } catch (e) {
      toast.error(e instanceof FontError ? e.message : message(e, `Couldn't import “${file.name}”.`));
    }
  },

  remove: async (asset) => {
    try {
      await getAssetRepository().remove(asset.id);
      evictAssetImage(asset.id);
      set({ images: get().images.filter((a) => a.id !== asset.id), fonts: get().fonts.filter((a) => a.id !== asset.id) });
    } catch (e) {
      toast.error(message(e, "Couldn't delete the file."));
    }
  },
}));

"use client";

import { toast } from "sonner";
import { create } from "zustand";
import { deactivateFace, ingestFontFile, FontError, restoreCustomFonts } from "@/lib/fonts/registry";
import type { GoogleFontEntry } from "@/lib/fonts/google/catalog";
import { GoogleFontError, installGoogleFont, removeFontFamily } from "@/lib/fonts/google/install";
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
  /** Download a Google Fonts family to this device (only ever called from an explicit user action). */
  installGoogle: (entry: GoogleFontEntry) => Promise<boolean>;
  /** Remove every stored face of a font family. */
  removeFamily: (family: string) => Promise<void>;
  /** Google families currently downloading, with progress. */
  installing: Record<string, { done: number; total: number }>;
  /** Store an image the app produced itself (e.g. a background-removed copy). */
  addGenerated: (meta: { name: string; width: number; height: number }, blob: Blob) => Promise<AssetMeta>;
  remove: (asset: AssetMeta) => Promise<void>;
}

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Shared upload library (images + custom fonts), persisted in IndexedDB. */
export const useAssets = create<AssetsState>((set, get) => ({
  images: [],
  fonts: [],
  installing: {},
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

  installGoogle: async (entry) => {
    if (get().installing[entry.family]) return false;
    const setProgress = (p: { done: number; total: number } | null) => {
      const next = { ...get().installing };
      if (p) next[entry.family] = p;
      else delete next[entry.family];
      set({ installing: next });
    };
    setProgress({ done: 0, total: 1 });
    try {
      const repo = getAssetRepository();
      const added = await installGoogleFont(entry, get().fonts, { fetch: (...a) => fetch(...a), repo, onProgress: (done, total) => setProgress({ done, total }) });
      set({ fonts: [...added, ...get().fonts.filter((f) => !(f.fontSource === "google" && f.name === entry.family))] });
      toast.success(`Installed “${entry.family}” on this device.`);
      return true;
    } catch (e) {
      toast.error(e instanceof GoogleFontError || e instanceof Error ? e.message : `Couldn't install “${entry.family}”.`);
      return false;
    } finally {
      setProgress(null);
    }
  },

  removeFamily: async (family) => {
    try {
      await removeFontFamily(family, get().fonts, getAssetRepository());
      set({ fonts: get().fonts.filter((f) => f.name !== family) });
    } catch (e) {
      toast.error(message(e, `Couldn't remove “${family}”.`));
    }
  },

  remove: async (asset) => {
    try {
      deactivateFace(asset.id);
      await getAssetRepository().remove(asset.id);
      evictAssetImage(asset.id);
      set({ images: get().images.filter((a) => a.id !== asset.id), fonts: get().fonts.filter((a) => a.id !== asset.id) });
    } catch (e) {
      toast.error(message(e, "Couldn't delete the file."));
    }
  },
}));

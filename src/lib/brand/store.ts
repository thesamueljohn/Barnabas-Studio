"use client";

import { create } from "zustand";
import { getBrandKitRepository } from "@/lib/persistence";
import type { BrandCommand } from "./commands";
import { createDefaultBrandKit, type BrandKit } from "./schema";

const SAVE_DELAY_MS = 400;

interface BrandState {
  kit: BrandKit | null;
  status: "idle" | "loading" | "ready" | "error";
  saveStatus: "saved" | "saving" | "error";
  error: string | null;
  load: () => Promise<void>;
  update: (command: BrandCommand) => void;
  /** Resolves once any pending write has finished. */
  flush: () => Promise<void>;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> = Promise.resolve();

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Shared Brand Kit, persisted through the repository with a short debounce. */
export const useBrandKit = create<BrandState>((set, get) => {
  const write = (): Promise<void> => {
    const kit = get().kit;
    if (!kit) return inflight;
    inflight = inflight.then(async () => {
      try {
        await getBrandKitRepository().save(kit);
        if (get().kit === kit) set({ saveStatus: "saved", error: null });
      } catch (e) {
        set({ saveStatus: "error", error: message(e, "Couldn’t save the Brand Kit.") });
      }
    });
    return inflight;
  };

  return {
    kit: null,
    status: "idle",
    saveStatus: "saved",
    error: null,

    load: async () => {
      if (get().status === "loading" || get().status === "ready") return;
      set({ status: "loading", error: null });
      try {
        const stored = await getBrandKitRepository().get();
        set({ kit: stored ?? createDefaultBrandKit(), status: "ready" });
      } catch (e) {
        set({ status: "error", error: message(e, "Couldn’t load the Brand Kit.") });
      }
    },

    update: (command) => {
      const kit = get().kit;
      if (!kit) return;
      const next = command(kit);
      if (next === kit) return;
      set({ kit: next, saveStatus: "saving" });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void write();
      }, SAVE_DELAY_MS);
    },

    flush: async () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        await write();
      } else {
        await inflight;
      }
    },
  };
});

/** Retry after a load error. */
export function reloadBrandKit() {
  useBrandKit.setState({ status: "idle" });
  return useBrandKit.getState().load();
}

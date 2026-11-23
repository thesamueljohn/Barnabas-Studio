"use client";

import { useEffect } from "react";
import { APPEARANCE_KEY } from "@/lib/appearance/model";
import { applyAppearance, useAppearance } from "./appearance-store";

/** Loads saved preferences, keeps <html> in step with them and with the system theme, and syncs other tabs. */
export function AppearanceSync() {
  useEffect(() => {
    useAppearance.getState().load();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onMedia = (e: MediaQueryListEvent) => useAppearance.getState().setSystemDark(e.matches);
    const onStorage = (e: StorageEvent) => e.key === APPEARANCE_KEY && useAppearance.getState().load();
    media.addEventListener("change", onMedia);
    window.addEventListener("storage", onStorage);
    const unsubscribe = useAppearance.subscribe((s) => {
      if (s.loaded) applyAppearance({ theme: s.theme, accent: s.accent, density: s.density, motion: s.motion }, s.resolved);
    });
    return () => {
      media.removeEventListener("change", onMedia);
      window.removeEventListener("storage", onStorage);
      unsubscribe();
    };
  }, []);
  return null;
}

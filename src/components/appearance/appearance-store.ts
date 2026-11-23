"use client";

import { create } from "zustand";
import { oklchToHex } from "@/lib/appearance/color";
import { ACCENT_LIGHTNESS, accentFromHex, APPEARANCE_KEY, DEFAULT_APPEARANCE, resolveTheme, sanitizeAppearance, type Appearance, type ResolvedTheme } from "@/lib/appearance/model";

interface AppearanceState extends Appearance {
  /** What "system" currently means on this device. */
  systemDark: boolean;
  resolved: ResolvedTheme;
  loaded: boolean;
  load: () => void;
  update: (patch: Partial<Omit<Appearance, "accent">> & { accent?: Appearance["accent"] }) => void;
  setCustomAccent: (hex: string) => boolean;
  reset: () => void;
  setSystemDark: (dark: boolean) => void;
}

function persist(a: Appearance) {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(a));
  } catch {
    /* private mode / storage blocked: the setting still applies for this session */
  }
}

const pick = (s: AppearanceState): Appearance => ({ theme: s.theme, accent: s.accent, density: s.density, motion: s.motion });

/** Write the preferences onto <html>. CSS does the rest; nothing here touches a design's own colours. */
export function applyAppearance(a: Appearance, resolved: ResolvedTheme, root: HTMLElement = document.documentElement): void {
  root.setAttribute("data-theme", resolved);
  root.style.colorScheme = resolved;
  root.setAttribute("data-density", a.density);
  root.setAttribute("data-motion", a.motion);
  root.style.setProperty("--accent-h", String(a.accent.h));
  root.style.setProperty("--accent-c", String(a.accent.c));
}

export const useAppearance = create<AppearanceState>((set, get) => ({
  ...DEFAULT_APPEARANCE,
  systemDark: false,
  resolved: "light",
  loaded: false,

  load: () => {
    let stored: unknown = null;
    try {
      stored = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null");
    } catch {
      /* corrupt or blocked: fall back to defaults */
    }
    const a = sanitizeAppearance(stored);
    const systemDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches === true;
    set({ ...a, systemDark, resolved: resolveTheme(a.theme, systemDark), loaded: true });
  },

  update: (patch) => {
    const next = sanitizeAppearance({ ...pick(get()), ...patch });
    persist(next);
    set({ ...next, resolved: resolveTheme(next.theme, get().systemDark) });
  },

  setCustomAccent: (hex) => {
    const accent = accentFromHex(hex);
    if (!accent) return false;
    get().update({ accent });
    return true;
  },

  reset: () => {
    persist(DEFAULT_APPEARANCE);
    set({ ...DEFAULT_APPEARANCE, resolved: resolveTheme(DEFAULT_APPEARANCE.theme, get().systemDark) });
  },

  setSystemDark: (systemDark) => set({ systemDark, resolved: resolveTheme(get().theme, systemDark) }),
}));

/** The UI accent as a hex colour, for canvas chrome (selection handles) that can't read CSS variables. */
export function accentHex(a: Pick<Appearance, "accent">, resolved: ResolvedTheme): string {
  return oklchToHex({ l: ACCENT_LIGHTNESS[resolved], c: a.accent.c, h: a.accent.h });
}

export function useAccentHex(): string {
  const accent = useAppearance((s) => s.accent);
  const resolved = useAppearance((s) => s.resolved);
  return accentHex({ accent }, resolved);
}

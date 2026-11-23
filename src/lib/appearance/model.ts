/**
 * UI appearance preferences. These describe the application chrome only; they are stored apart from projects
 * and Brand Kits and are never applied to a design's own colours.
 */
import { hexToOklch } from "./color";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export type Density = "comfortable" | "compact";
export type MotionPreference = "system" | "reduce" | "full";

export interface Accent {
  id: string;
  label: string;
  /** OKLCH hue (degrees) and chroma. Lightness is fixed per theme in CSS so contrast is guaranteed. */
  h: number;
  c: number;
}

export const ACCENTS: readonly Accent[] = [
  { id: "forest", label: "Forest", h: 165, c: 0.09 },
  { id: "ocean", label: "Ocean", h: 245, c: 0.12 },
  { id: "violet", label: "Violet", h: 295, c: 0.13 },
  { id: "rose", label: "Rose", h: 5, c: 0.14 },
  { id: "amber", label: "Amber", h: 60, c: 0.11 },
  { id: "graphite", label: "Graphite", h: 260, c: 0.02 },
];

/** Lightness of the accent in each theme: dark enough for white text on it (light), bright enough for dark text on it (dark). */
export const ACCENT_LIGHTNESS = { light: 0.42, dark: 0.76 } as const;
/** Chroma is capped so every hue stays inside sRGB at those lightnesses. */
export const MAX_ACCENT_CHROMA = 0.16;

export interface Appearance {
  theme: ThemePreference;
  accent: { id: string; h: number; c: number; /** Set when the user picked their own colour. */ hex?: string };
  density: Density;
  motion: MotionPreference;
}

export const DEFAULT_ACCENT = ACCENTS[0]!;
export const DEFAULT_APPEARANCE: Appearance = {
  theme: "system",
  accent: { id: DEFAULT_ACCENT.id, h: DEFAULT_ACCENT.h, c: DEFAULT_ACCENT.c },
  density: "comfortable",
  motion: "system",
};

export const APPEARANCE_KEY = "tbcs.appearance";

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);

/** Accept anything (stored JSON may be old, edited or corrupt) and return valid preferences. */
export function sanitizeAppearance(raw: unknown): Appearance {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const a = (typeof o.accent === "object" && o.accent !== null ? o.accent : {}) as Record<string, unknown>;
  const preset = ACCENTS.find((p) => p.id === a.id);
  const hex = typeof a.hex === "string" && hexToOklch(a.hex) ? a.hex.toLowerCase() : undefined;
  const base = preset ?? DEFAULT_ACCENT;
  return {
    theme: oneOf(o.theme, ["system", "light", "dark"], DEFAULT_APPEARANCE.theme),
    accent:
      a.id === "custom" && hex
        ? { id: "custom", hex, h: num(a.h, 0, 360, hexToOklch(hex)!.h), c: num(a.c, 0, MAX_ACCENT_CHROMA, Math.min(MAX_ACCENT_CHROMA, hexToOklch(hex)!.c)) }
        : { id: base.id, h: base.h, c: base.c },
    density: oneOf(o.density, ["comfortable", "compact"], DEFAULT_APPEARANCE.density),
    motion: oneOf(o.motion, ["system", "reduce", "full"], DEFAULT_APPEARANCE.motion),
  };
}

export function accentFromHex(hex: string): Appearance["accent"] | null {
  const lch = hexToOklch(hex);
  if (!lch) return null;
  // Near-neutral picks keep a little chroma so the accent is still distinguishable from the text colour.
  return { id: "custom", hex: hex.toLowerCase(), h: Math.round(lch.h * 10) / 10, c: Math.round(Math.min(MAX_ACCENT_CHROMA, Math.max(0.02, lch.c)) * 1000) / 1000 };
}

export const resolveTheme = (pref: ThemePreference, systemPrefersDark: boolean): ResolvedTheme => (pref === "system" ? (systemPrefersDark ? "dark" : "light") : pref);

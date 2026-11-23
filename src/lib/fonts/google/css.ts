import type { GoogleFontEntry } from "./catalog";

/** Subsets we download. Others (cyrillic, greek, vietnamese, CJK…) are not installed; see V3_UPGRADE_PLAN.md. */
export const INSTALL_SUBSETS: readonly string[] = ["latin", "latin-ext"];

export const GSTATIC_PREFIX = "https://fonts.gstatic.com/";

/** The CSS2 API URL for one catalog entry (static weights, normal + italic when available). */
export function buildCssUrl(entry: GoogleFontEntry): string {
  const name = encodeURIComponent(entry.family).replace(/%20/g, "+");
  const weights = [...entry.weights].sort((a, b) => a - b);
  const spec = entry.italic ? `ital,wght@${[0, 1].flatMap((i) => weights.map((w) => `${i},${w}`)).join(";")}` : `wght@${weights.join(";")}`;
  return `https://fonts.googleapis.com/css2?family=${name}:${spec}&display=swap`;
}

export interface ParsedFace {
  subset: string;
  weight: number;
  italic: boolean;
  url: string;
  unicodeRange?: string;
}

/**
 * Parse the @font-face blocks Google returns. Anything unexpected (a non-gstatic URL, a non-woff2
 * format, missing weight) is skipped rather than trusted.
 */
export function parseFontFaceCss(css: string): ParsedFace[] {
  const faces: ParsedFace[] = [];
  const re = /\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  for (const m of css.matchAll(re)) {
    const subset = m[1]!;
    const body = m[2]!;
    const style = /font-style:\s*(\w+)/.exec(body)?.[1];
    const weightText = /font-weight:\s*(\d+)(?:\s+\d+)?\s*;/.exec(body)?.[1];
    const url = /src:\s*url\(\s*['"]?([^)'"\s]+)['"]?\s*\)\s*format\(\s*['"]woff2['"]\s*\)/.exec(body)?.[1];
    if (!style || !weightText || !url || !url.startsWith(GSTATIC_PREFIX)) continue;
    faces.push({
      subset,
      weight: Number(weightText),
      italic: style === "italic",
      url,
      unicodeRange: /unicode-range:\s*([^;]+);/.exec(body)?.[1]?.trim(),
    });
  }
  return faces;
}

export const selectFaces = (faces: readonly ParsedFace[]): ParsedFace[] => faces.filter((f) => INSTALL_SUBSETS.includes(f.subset));

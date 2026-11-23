/**
 * A curated, static index of popular Google Fonts families. Browsing it needs no network.
 * Only installing a family contacts Google (see install.ts). Weights/italics here are what we request;
 * `scripts/verify-google-catalog.mjs` checks every entry against the live CSS API.
 */
export type GoogleCategory = "sans" | "serif" | "display" | "script" | "mono";

export interface GoogleFontEntry {
  family: string;
  category: GoogleCategory;
  /** Static weights requested at install time. */
  weights: readonly number[];
  /** Whether italic faces exist for every listed weight. */
  italic: boolean;
}

const W4 = [400, 700] as const;
const W5 = [300, 400, 500, 600, 700] as const;
const W7 = [300, 400, 500, 600, 700, 800] as const;

const row = (family: string, category: GoogleCategory, weights: readonly number[], italic = false): GoogleFontEntry => ({ family, category, weights, italic });

export const GOOGLE_FONTS: readonly GoogleFontEntry[] = [
  row("Roboto", "sans", [300, 400, 500, 700, 900], true),
  row("Open Sans", "sans", W7, true),
  row("Lato", "sans", [300, 400, 700, 900], true),
  row("Nunito", "sans", W7, true),
  row("Nunito Sans", "sans", W7, true),
  row("Source Sans 3", "sans", W7, true),
  row("Raleway", "sans", W7, true),
  row("Work Sans", "sans", W7, true),
  row("Rubik", "sans", W7, true),
  row("DM Sans", "sans", W5, true),
  row("Manrope", "sans", W7),
  row("Outfit", "sans", W7),
  row("Plus Jakarta Sans", "sans", W7, true),
  row("Figtree", "sans", W7, true),
  row("Mulish", "sans", W7, true),
  row("Karla", "sans", W7, true),
  row("Barlow", "sans", W7, true),
  row("Barlow Condensed", "sans", W7, true),
  row("Fira Sans", "sans", W7, true),
  row("Noto Sans", "sans", W7, true),
  row("PT Sans", "sans", W4, true),
  row("Ubuntu", "sans", [300, 400, 500, 700], true),
  row("Cabin", "sans", W7, true),
  row("Quicksand", "sans", W5),
  row("Josefin Sans", "sans", W7, true),
  row("Archivo", "sans", W7, true),
  row("Lexend", "sans", W7),
  row("Sora", "sans", W7),
  row("Urbanist", "sans", W7, true),
  row("Red Hat Display", "sans", W7, true),
  row("Kanit", "sans", W7, true),
  row("Heebo", "sans", W7),
  row("Assistant", "sans", W7),
  row("Hind", "sans", W5),
  row("Titillium Web", "sans", [300, 400, 600, 700], true),
  row("Oxygen", "sans", [300, 400, 700]),
  row("Inconsolata", "mono", W7),
  row("Space Mono", "mono", W4, true),
  row("JetBrains Mono", "mono", W7, true),
  row("Fira Code", "mono", W5),
  row("Source Code Pro", "mono", W7, true),
  row("IBM Plex Mono", "mono", W5, true),
  row("IBM Plex Sans", "sans", W5, true),
  row("Libre Franklin", "sans", W7, true),
  row("Merriweather Sans", "sans", W7, true),
  row("Playfair Display SC", "serif", W4, true),
  row("Cormorant Garamond", "serif", W5, true),
  row("EB Garamond", "serif", [400, 500, 600, 700, 800], true),
  row("Libre Baskerville", "serif", W4, true),
  row("Crimson Text", "serif", [400, 600, 700], true),
  row("Crimson Pro", "serif", W7, true),
  row("Source Serif 4", "serif", W7, true),
  row("PT Serif", "serif", W4, true),
  row("Noto Serif", "serif", W7, true),
  row("Bitter", "serif", W7, true),
  row("Roboto Slab", "serif", W7),
  row("Roboto Serif", "serif", W7, true),
  row("Spectral", "serif", W7, true),
  row("Cardo", "serif", W4, true),
  row("Domine", "serif", [400, 500, 600, 700]),
  row("Arvo", "serif", W4, true),
  row("Zilla Slab", "serif", W5, true),
  row("Vollkorn", "serif", [400, 500, 600, 700, 800], true),
  row("Libre Caslon Text", "serif", W4, true),
  row("Cinzel", "serif", [400, 500, 600, 700, 800]),
  row("Abril Fatface", "display", [400]),
  row("Anton", "display", [400]),
  row("Archivo Black", "display", [400]),
  row("Alfa Slab One", "display", [400]),
  row("Bangers", "display", [400]),
  row("Black Ops One", "display", [400]),
  row("Fjalla One", "display", [400]),
  row("Lobster", "script", [400]),
  row("Righteous", "display", [400]),
  row("Staatliches", "display", [400]),
  row("Teko", "display", W5),
  row("Passion One", "display", [400, 700, 900]),
  row("Fredoka", "display", W5),
  row("Bungee", "display", [400]),
  row("Monoton", "display", [400]),
  row("Permanent Marker", "script", [400]),
  row("Pacifico", "script", [400]),
  row("Dancing Script", "script", [400, 500, 600, 700]),
  row("Satisfy", "script", [400]),
  row("Great Vibes", "script", [400]),
  row("Sacramento", "script", [400]),
  row("Shadows Into Light", "script", [400]),
  row("Indie Flower", "script", [400]),
  row("Amatic SC", "script", W4),
  row("Kaushan Script", "script", [400]),
  row("Yellowtail", "script", [400]),
  row("Courgette", "script", [400]),
  row("Parisienne", "script", [400]),
  row("Allura", "script", [400]),
  row("Rock Salt", "script", [400]),
  row("Gloria Hallelujah", "script", [400]),
  row("Bebas Neue", "display", [400]),
  row("Oswald", "sans", [300, 400, 500, 600, 700]),
  row("Montserrat", "sans", W7, true),
  row("Poppins", "sans", W7, true),
  row("Inter", "sans", W7),
  row("Playfair Display", "serif", [400, 500, 600, 700, 800], true),
  row("Lora", "serif", [400, 500, 600, 700], true),
  row("Merriweather", "serif", [300, 400, 700, 900], true),
  row("DM Serif Display", "display", [400], true),
  row("Caveat", "script", [400, 500, 600, 700]),
];

const byFamily = new Map(GOOGLE_FONTS.map((f) => [f.family.toLowerCase(), f]));
export const findGoogleFont = (family: string): GoogleFontEntry | undefined => byFamily.get(family.toLowerCase());

export const googleFontsPageUrl = (family: string): string => `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, "+")}`;

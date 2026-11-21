import { newId } from "@/lib/document/factories";
import { isHex6, type BrandColor, type BrandKit, type BrandTextStyle } from "./schema";

/** Pure updates for the Brand Kit: (kit) => kit, never mutating the input. */
export type BrandCommand = (kit: BrandKit) => BrandKit;

const MAX_COLORS = 24;

export const renameKit =
  (name: string): BrandCommand =>
  (kit) => (name === kit.name ? kit : { ...kit, name: name.slice(0, 80) });

/** Adds a colour unless the same hex is already in the palette (case-insensitive) or the palette is full. */
export const addColor =
  (hex: string, name?: string): BrandCommand =>
  (kit) => {
    if (!isHex6(hex) || kit.colors.length >= MAX_COLORS) return kit;
    const normalized = hex.toLowerCase();
    if (kit.colors.some((c) => c.hex.toLowerCase() === normalized)) return kit;
    const color: BrandColor = { id: newId(), name: name?.trim().slice(0, 60) || `Colour ${kit.colors.length + 1}`, hex: normalized };
    return { ...kit, colors: [...kit.colors, color] };
  };

export const updateColor =
  (id: string, patch: Partial<Pick<BrandColor, "name" | "hex">>): BrandCommand =>
  (kit) => {
    if (patch.hex !== undefined && !isHex6(patch.hex)) return kit;
    const colors = kit.colors.map((c) =>
      c.id === id ? { ...c, ...(patch.name !== undefined && { name: patch.name.slice(0, 60) }), ...(patch.hex !== undefined && { hex: patch.hex.toLowerCase() }) } : c,
    );
    return { ...kit, colors };
  };

export const removeColor =
  (id: string): BrandCommand =>
  (kit) => ({ ...kit, colors: kit.colors.filter((c) => c.id !== id) });

export const setFonts =
  (fonts: Partial<Pick<BrandKit, "headingFont" | "bodyFont">>): BrandCommand =>
  (kit) => ({ ...kit, ...fonts });

export const addLogo =
  (assetId: string): BrandCommand =>
  (kit) => (kit.logos.includes(assetId) || kit.logos.length >= 24 ? kit : { ...kit, logos: [...kit.logos, assetId] });

export const removeLogo =
  (assetId: string): BrandCommand =>
  (kit) => ({ ...kit, logos: kit.logos.filter((id) => id !== assetId) });

export const updateTextStyle =
  (id: string, patch: Partial<Omit<BrandTextStyle, "id">>): BrandCommand =>
  (kit) => ({ ...kit, textStyles: kit.textStyles.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

export const addTextStyle =
  (name: string, from?: Partial<Omit<BrandTextStyle, "id" | "name">>): BrandCommand =>
  (kit) => {
    if (kit.textStyles.length >= 12) return kit;
    const style: BrandTextStyle = {
      id: newId(),
      name: name.trim().slice(0, 60) || "Text style",
      fontFamily: kit.bodyFont,
      fontWeight: 400,
      fontSize: 48,
      italic: false,
      color: "#171717",
      lineHeight: 1.3,
      letterSpacing: 0,
      ...from,
    };
    return { ...kit, textStyles: [...kit.textStyles, style] };
  };

export const removeTextStyle =
  (id: string): BrandCommand =>
  (kit) => ({ ...kit, textStyles: kit.textStyles.filter((s) => s.id !== id) });

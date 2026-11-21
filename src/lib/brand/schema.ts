import { z } from "zod";
import { newId } from "@/lib/document/factories";

/**
 * The Brand Kit holds what the user decides: colours, fonts, logos and text styles.
 * It starts empty on purpose; no brand colours or logos are invented for anyone.
 */
const hex6 = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const brandColorSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(60),
  hex: hex6,
});

export const brandTextStyleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  fontFamily: z.string().min(1),
  fontWeight: z.number().int().min(100).max(900),
  /** Size on a 1080 px design; scaled to the canvas when inserted. */
  fontSize: z.number().positive().max(1000),
  italic: z.boolean(),
  color: hex6,
  lineHeight: z.number().positive().max(4),
  letterSpacing: z.number().min(-50).max(100),
});

export const BRAND_KIT_ID = "default";

export const brandKitSchema = z.object({
  id: z.literal(BRAND_KIT_ID),
  name: z.string().max(80),
  colors: z.array(brandColorSchema).max(24),
  headingFont: z.string().min(1),
  bodyFont: z.string().min(1),
  /** Asset ids from the upload library. */
  logos: z.array(z.string().min(1)).max(24),
  textStyles: z.array(brandTextStyleSchema).max(12),
  updatedAt: z.number(),
});

export type BrandColor = z.infer<typeof brandColorSchema>;
export type BrandTextStyle = z.infer<typeof brandTextStyleSchema>;
export type BrandKit = z.infer<typeof brandKitSchema>;

export function createDefaultBrandKit(now = Date.now()): BrandKit {
  const style = (name: string, fontFamily: string, fontWeight: number, fontSize: number, lineHeight: number): BrandTextStyle => ({
    id: newId(),
    name,
    fontFamily,
    fontWeight,
    fontSize,
    italic: false,
    color: "#171717",
    lineHeight,
    letterSpacing: 0,
  });
  return {
    id: BRAND_KIT_ID,
    name: "My brand",
    colors: [],
    headingFont: "Inter",
    bodyFont: "Inter",
    logos: [],
    textStyles: [style("Heading", "Inter", 700, 96, 1.1), style("Subheading", "Inter", 600, 56, 1.2), style("Body", "Inter", 400, 36, 1.4)],
    updatedAt: now,
  };
}

export class BrandKitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BrandKitError";
  }
}

/** Validates a stored document. Throws BrandKitError rather than guessing at corrupted data. */
export function parseBrandKit(doc: unknown): BrandKit {
  const result = brandKitSchema.safeParse(doc);
  if (!result.success) throw new BrandKitError("The saved Brand Kit couldn’t be read.");
  return result.data;
}

const HEX6 = /^#[0-9a-fA-F]{6}$/;
export const isHex6 = (value: string) => HEX6.test(value);

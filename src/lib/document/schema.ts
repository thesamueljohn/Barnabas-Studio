import { z } from "zod";

/** Bump when the persisted shape changes, and add a step in migrations.ts. */
export const CURRENT_SCHEMA_VERSION = 1;

const hexColor = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);

const baseElement = {
  id: z.string().min(1),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
  hidden: z.boolean(),
  /** Elements sharing a groupId (within one page) select, move and transform together. Optional, so older documents need no migration. */
  groupId: z.string().min(1).optional(),
  /** Custom name shown in the Layers panel (text layers otherwise show their text). */
  layerName: z.string().max(80).optional(),
  /** Keep the width:height ratio when resizing. Images default to locked when unset. */
  lockAspect: z.boolean().optional(),
};

export const shadowSchema = z.object({
  color: hexColor,
  blur: z.number().min(0),
  offsetX: z.number(),
  offsetY: z.number(),
  opacity: z.number().min(0).max(1),
});

export const textElementSchema = z.object({
  ...baseElement,
  type: z.literal("text"),
  text: z.string(),
  fontFamily: z.string(),
  fontSize: z.number().positive(),
  fontWeight: z.number().int().min(100).max(900),
  italic: z.boolean(),
  underline: z.boolean(),
  align: z.enum(["left", "center", "right", "justify"]),
  lineHeight: z.number().positive(),
  letterSpacing: z.number(),
  color: hexColor,
  /** Name of the bulk-generation variable this text is bound to, e.g. "quote". */
  variable: z.string().optional(),
  shadow: shadowSchema.optional(),
  /**
   * Partial styling: pieces of `text` that override weight, italic, underline or colour, or carry a highlight.
   * Their joined text always equals `text`; if they ever disagree, the text is simply drawn plain.
   */
  runs: z
    .array(
      z.object({
        text: z.string(),
        fontWeight: z.number().int().min(100).max(900).optional(),
        italic: z.boolean().optional(),
        underline: z.boolean().optional(),
        color: hexColor.optional(),
        highlight: hexColor.optional(),
      }),
    )
    .optional(),
});

export const shapeElementSchema = z.object({
  ...baseElement,
  type: z.literal("shape"),
  shape: z.enum(["rect", "ellipse"]),
  fill: hexColor,
  stroke: hexColor,
  strokeWidth: z.number().min(0),
  cornerRadius: z.number().min(0),
  /** A photo-frame placeholder: dropping an image on it fills it (the shape becomes an image). */
  frame: z.boolean().optional(),
});

export const lineElementSchema = z.object({
  ...baseElement,
  type: z.literal("line"),
  stroke: hexColor,
  strokeWidth: z.number().positive(),
  arrowHead: z.boolean(),
});

export const imageElementSchema = z.object({
  ...baseElement,
  type: z.literal("image"),
  assetId: z.string().min(1),
  /** Bulk-generation variable that supplies the image, if any. */
  variable: z.string().optional(),
  /** How the image fills its frame. Defaults to "cover". */
  fit: z.enum(["cover", "contain", "stretch"]).optional(),
  /** Extra zoom inside the frame (>= 1). */
  zoom: z.number().min(1).max(10).optional(),
  /** Focal point 0..1 used to pan the visible area when zoomed/cropped. */
  focusX: z.number().min(0).max(1).optional(),
  focusY: z.number().min(0).max(1).optional(),
  cornerRadius: z.number().min(0).optional(),
  /** Mask shape. Rectangle (default, with optional cornerRadius) or ellipse (a circle when width = height). */
  frame: z.enum(["rect", "ellipse"]).optional(),
  /**
   * Non-destructive crop: the visible part of the source image as fractions (0..1) of its natural size.
   * The uploaded asset itself is never changed.
   */
  /**
   * Set when this picture is a background-removed copy: `originalAssetId` is the untouched upload, kept so the
   * original can be restored and so removal can always be redone from the real pixels.
   */
  bgRemoved: z.object({ originalAssetId: z.string().min(1) }).optional(),
  crop: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().gt(0).max(1), height: z.number().gt(0).max(1) }).optional(),
  /** -1..1 */
  brightness: z.number().min(-1).max(1).optional(),
  /** -100..100 */
  contrast: z.number().min(-100).max(100).optional(),
  blur: z.number().min(0).max(40).optional(),
  grayscale: z.boolean().optional(),
});

export const elementSchema = z.discriminatedUnion("type", [
  textElementSchema,
  shapeElementSchema,
  lineElementSchema,
  imageElementSchema,
]);

export const backgroundSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("color"), color: hexColor }),
  z.object({ kind: z.literal("image"), assetId: z.string().min(1) }),
]);

export const pageSchema = z.object({
  id: z.string().min(1),
  background: backgroundSchema,
  /** Array order is z-order: index 0 is the bottom layer. */
  elements: z.array(elementSchema),
});

export const projectKindSchema = z.enum(["design", "template", "carousel"]);

export const projectSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  name: z.string().min(1).max(200),
  kind: projectKindSchema,
  width: z.number().int().min(16).max(8000),
  height: z.number().int().min(16).max(8000),
  pages: z.array(pageSchema).min(1),
  tags: z.array(z.string()),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export type Shadow = z.infer<typeof shadowSchema>;
export type TextElement = z.infer<typeof textElementSchema>;
export type ShapeElement = z.infer<typeof shapeElementSchema>;
export type LineElement = z.infer<typeof lineElementSchema>;
export type ImageElement = z.infer<typeof imageElementSchema>;
export type DesignElement = z.infer<typeof elementSchema>;
export type PageBackground = z.infer<typeof backgroundSchema>;
export type Page = z.infer<typeof pageSchema>;
export type ProjectKind = z.infer<typeof projectKindSchema>;
export type Project = z.infer<typeof projectSchema>;

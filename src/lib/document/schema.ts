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
};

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
});

export const shapeElementSchema = z.object({
  ...baseElement,
  type: z.literal("shape"),
  shape: z.enum(["rect", "ellipse"]),
  fill: hexColor,
  stroke: hexColor,
  strokeWidth: z.number().min(0),
  cornerRadius: z.number().min(0),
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

export type TextElement = z.infer<typeof textElementSchema>;
export type ShapeElement = z.infer<typeof shapeElementSchema>;
export type LineElement = z.infer<typeof lineElementSchema>;
export type ImageElement = z.infer<typeof imageElementSchema>;
export type DesignElement = z.infer<typeof elementSchema>;
export type PageBackground = z.infer<typeof backgroundSchema>;
export type Page = z.infer<typeof pageSchema>;
export type ProjectKind = z.infer<typeof projectKindSchema>;
export type Project = z.infer<typeof projectSchema>;

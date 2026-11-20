export type ImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml";

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_FONT_BYTES = 10 * 1024 * 1024;

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);

/**
 * Identify an image by its bytes, not its extension or declared MIME type.
 * Returns null for anything we don't accept (GIF, BMP, HTML pretending to be an image, ...).
 */
export function sniffImageType(bytes: Uint8Array): ImageMime | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  const head = new TextDecoder().decode(bytes.subarray(0, 512)).replace(/^\uFEFF/, "").trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "image/svg+xml";
  return null;
}

export type FontFormat = "ttf" | "otf" | "woff" | "woff2";

export function sniffFontFormat(bytes: Uint8Array): FontFormat | null {
  if (startsWith(bytes, [0x00, 0x01, 0x00, 0x00]) || startsWith(bytes, [0x74, 0x72, 0x75, 0x65])) return "ttf";
  if (startsWith(bytes, [0x4f, 0x54, 0x54, 0x4f])) return "otf";
  if (startsWith(bytes, [0x77, 0x4f, 0x46, 0x46])) return "woff";
  if (startsWith(bytes, [0x77, 0x4f, 0x46, 0x32])) return "woff2";
  return null;
}

export const FONT_MIME: Record<FontFormat, string> = {
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
};

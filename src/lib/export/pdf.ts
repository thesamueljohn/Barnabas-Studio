/**
 * A small, dependency-free PDF writer: one page per design page, each page one lossless full-page image
 * (Flate-compressed RGB, with a soft mask when the page has transparency). Text therefore isn't selectable.
 * Page size is the design size at 96 dpi (1 px = 0.75 pt), so a 1080 px design is 810 pt wide.
 */
export interface PdfPage {
  /** Design size in px; the page size in points is derived from it. */
  widthPx: number;
  heightPx: number;
  /** Bitmap size (px × scale). */
  imageWidth: number;
  imageHeight: number;
  /** imageWidth × imageHeight × 3 bytes. */
  rgb: Uint8Array;
  /** imageWidth × imageHeight bytes; omit when fully opaque. */
  alpha?: Uint8Array;
}

export const PX_TO_PT = 0.75;

export type Deflate = (data: Uint8Array) => Promise<Uint8Array>;

/** zlib-wrapped deflate, which is what PDF's FlateDecode expects. */
export const browserDeflate: Deflate = async (data) => {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const enc = new TextEncoder();
const pdfString = (s: string) => `(${s.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?")})`;
const n = (v: number) => String(Math.round(v * 1000) / 1000);

export interface PdfInfo {
  title: string;
  producer?: string;
  createdAt?: Date;
}

export async function buildPdf(pages: readonly PdfPage[], info: PdfInfo, deflate: Deflate = browserDeflate): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("A PDF needs at least one page.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.byteLength;
  };
  const object = (id: number, dict: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n<< ${dict}${stream ? ` /Length ${stream.byteLength}` : ""} >>\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };

  // Object numbering: 1 catalog, 2 page tree, 3 info, then per page: page, content, image, [mask].
  const ids = pages.map((p, i) => {
    const base = 4 + i * 4;
    return { page: base, content: base + 1, image: base + 2, mask: p.alpha ? base + 3 : null };
  });
  const objectCount = 4 + pages.length * 4;

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object(1, "/Type /Catalog /Pages 2 0 R");
  object(2, `/Type /Pages /Kids [${ids.map((i) => `${i.page} 0 R`).join(" ")}] /Count ${pages.length}`);
  const d = info.createdAt ?? new Date();
  const stamp = `D:${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}Z`;
  object(3, `/Title ${pdfString(info.title)} /Producer ${pdfString(info.producer ?? "Barnabas Studio")} /CreationDate ${pdfString(stamp)}`);

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!;
    const id = ids[i]!;
    if (p.rgb.byteLength !== p.imageWidth * p.imageHeight * 3) throw new Error(`Page ${i + 1} has inconsistent image data.`);
    const w = p.widthPx * PX_TO_PT;
    const h = p.heightPx * PX_TO_PT;
    object(id.page, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(w)} ${n(h)}] /Resources << /XObject << /Im0 ${id.image} 0 R >> >> /Contents ${id.content} 0 R`);
    object(id.content, "", enc.encode(`q ${n(w)} 0 0 ${n(h)} 0 0 cm /Im0 Do Q`));
    object(id.image, `/Type /XObject /Subtype /Image /Width ${p.imageWidth} /Height ${p.imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode${id.mask ? ` /SMask ${id.mask} 0 R` : ""}`, await deflate(p.rgb));
    if (id.mask && p.alpha) object(id.mask, `/Type /XObject /Subtype /Image /Width ${p.imageWidth} /Height ${p.imageHeight} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, await deflate(p.alpha));
  }

  const xref = length;
  push(`xref\n0 ${objectCount}\n0000000000 65535 f \n`);
  for (let id = 1; id < objectCount; id++) {
    const off = offsets[id];
    // Unused slots (pages without a mask) are listed as free so the table stays contiguous.
    push(off === undefined ? "0000000000 65535 f \n" : `${String(off).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${objectCount} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Split RGBA pixels into the RGB and alpha planes PDF wants. `alpha` is omitted when the image is fully opaque. */
export function splitRgba(rgba: Uint8ClampedArray | Uint8Array): { rgb: Uint8Array; alpha?: Uint8Array } {
  const px = rgba.length / 4;
  const rgb = new Uint8Array(px * 3);
  const alpha = new Uint8Array(px);
  let opaque = true;
  for (let i = 0; i < px; i++) {
    const a = rgba[i * 4 + 3]!;
    alpha[i] = a;
    if (a !== 255) opaque = false;
    // Canvas data is un-premultiplied RGBA, which is what PDF image data should be too.
    rgb[i * 3] = rgba[i * 4]!;
    rgb[i * 3 + 1] = rgba[i * 4 + 1]!;
    rgb[i * 3 + 2] = rgba[i * 4 + 2]!;
  }
  return opaque ? { rgb } : { rgb, alpha };
}

import { inflateSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createProject } from "@/lib/document/factories";
import type { Page, TextElement } from "@/lib/document/schema";
import { buildPdf, splitRgba, type PdfPage } from "@/lib/export/pdf";
import { buildPageSvg, svgSupport, type SvgDeps } from "@/lib/export/svg";
import { extensionFor, pageFileName } from "@/lib/export/names";
import type { Layout } from "@/lib/text/layout";

const base = { x: 10, y: 20, width: 200, height: 100, rotation: 0, opacity: 1, locked: false, hidden: false, name: "n" };
const text = (over: Partial<TextElement> = {}): TextElement => ({ ...base, id: "t", type: "text", text: "Hi & <you>", fontFamily: "My Font", fontSize: 40, fontWeight: 700, italic: false, underline: false, align: "left", lineHeight: 1.2, letterSpacing: 0, color: "#112233", ...over }) as TextElement;
const layout: Layout = { lineHeight: 48, height: 96, lines: [{ y: 0, width: 80, fragments: [{ text: "Hi & ", x: 0, width: 80, style: { fontWeight: 700, italic: false, underline: false, color: "#112233" } }] }, { y: 48, width: 60, fragments: [{ text: "<you>", x: 0, width: 60, style: { fontWeight: 400, italic: true, underline: true, color: "#ff0000", highlight: "#ffff00" } }] }] };
const deps: SvgDeps = { layoutOf: () => layout, fontFamily: (l) => `"${l}", sans-serif`, fontCss: "@font-face{font-family:'My Font';}" };
const project = { ...createProject({ name: "A & B", width: 1080, height: 1350 }) };
const pageWith = (elements: Page["elements"], bg: Page["background"] = { kind: "color", color: "#fafafa" }): Page => ({ id: "p", background: bg, elements });

describe("file names", () => {
  it("uses the right extension for every format", () => {
    expect(["png", "jpeg", "webp", "svg", "pdf"].map((f) => extensionFor(f as never))).toEqual(["png", "jpg", "webp", "svg", "pdf"]);
    expect(pageFileName("Deck", 2, 10, "webp")).toBe("Deck-03.webp");
    expect(pageFileName("Deck", 0, 1, "svg")).toBe("Deck.svg");
  });
});

describe("SVG export", () => {
  it("writes a vector document with the design's exact size and background", () => {
    const svg = buildPageSvg(project, pageWith([]), deps);
    expect(svg).toContain('width="1080" height="1350" viewBox="0 0 1080 1350"');
    expect(svg).toContain('<rect width="1080" height="1350" fill="#fafafa"/>');
    expect(svg).toContain("<title>A &amp; B</title>");
  });

  it("omits the background when transparent is asked for", () => {
    expect(buildPageSvg(project, pageWith([]), deps, { transparent: true })).not.toContain('fill="#fafafa"');
  });

  it("keeps layer order, rotation about the top-left, opacity and shape styling", () => {
    const shapes = [
      { ...base, id: "a", type: "shape", shape: "rect", fill: "#111111", stroke: "#222222", strokeWidth: 4, cornerRadius: 12, rotation: 30, opacity: 0.5 },
      { ...base, id: "b", type: "shape", shape: "ellipse", fill: "#333333", stroke: "#000000", strokeWidth: 0, cornerRadius: 0 },
      { ...base, id: "c", type: "line", stroke: "#444444", strokeWidth: 6, arrowHead: true },
    ] as Page["elements"];
    const svg = buildPageSvg(project, pageWith(shapes), deps);
    expect(svg.indexOf('fill="#111111"')).toBeLessThan(svg.indexOf('fill="#333333"'));
    expect(svg.indexOf('fill="#333333"')).toBeLessThan(svg.indexOf('stroke="#444444"'));
    expect(svg).toContain('transform="translate(10 20) rotate(30)" opacity="0.5"');
    expect(svg).toContain('rx="12"');
    expect(svg).toContain('stroke="#222222" stroke-width="4"');
    expect(svg).toMatch(/<ellipse cx="100" cy="50" rx="100" ry="50" fill="#333333"\/>/);
    expect(svg).not.toMatch(/ellipse[^>]*stroke=/); // zero stroke width draws no stroke
    expect(svg).toContain("<polygon"); // arrow head
  });

  it("keeps text live and positioned: escaped, styled per fragment, with highlights and the embedded fonts", () => {
    const svg = buildPageSvg(project, pageWith([text()]), deps);
    expect(svg).toContain('font-family="&quot;My Font&quot;, sans-serif"');
    expect(svg).toContain(">Hi &amp; </text>");
    expect(svg).toContain(">&lt;you&gt;</text>");
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain('font-style="italic" text-decoration="underline" fill="#ff0000"');
    expect(svg).toContain('<rect x="0" y="48" width="60" height="48" fill="#ffff00"/>'); // highlight
    expect(svg).toContain('y="24"'); // first line centre
    expect(svg).toContain("@font-face{font-family:'My Font';}");
    expect(svg).not.toContain("<script");
  });

  it("adds a drop-shadow filter for shadowed text", () => {
    const svg = buildPageSvg(project, pageWith([text({ shadow: { color: "#000000", blur: 10, offsetX: 2, offsetY: 3, opacity: 0.4 } })]), deps);
    expect(svg).toContain('<feDropShadow dx="2" dy="3" stdDeviation="5" flood-color="#000000" flood-opacity="0.4"/>');
    expect(svg).toContain('filter="url(#shadow-0)"');
  });

  it("skips hidden layers", () => {
    const svg = buildPageSvg(project, pageWith([{ ...base, id: "h", type: "shape", shape: "rect", fill: "#abcdef", stroke: "#000000", strokeWidth: 0, cornerRadius: 0, hidden: true }] as Page["elements"]), deps);
    expect(svg).not.toContain("#abcdef");
  });

  it("refuses pages with pictures instead of exporting something wrong, and explains font limits", () => {
    const pic = { ...base, id: "i", type: "image", assetId: "x" } as Page["elements"][number];
    expect(svgSupport(pageWith([pic])).reasons).toEqual(["this page contains pictures"]);
    expect(svgSupport(pageWith([], { kind: "image", assetId: "x" })).ok).toBe(false);
    expect(() => buildPageSvg(project, pageWith([pic]), deps)).toThrow(/can't represent/);
    expect(svgSupport(pageWith([text({ fontFamily: "Inter" })]), new Set(), (f) => f === "Inter").notes[0]).toMatch(/not embedded/);
    expect(svgSupport(pageWith([text({ fontFamily: "My Font" })]), new Set(["My Font"])).notes).toEqual([]);
    expect(svgSupport(pageWith([text({ align: "justify" })]), new Set(["My Font"])).notes[0]).toMatch(/Justified/);
  });
});

/** Read a PDF back with a tiny parser: enough to prove it is structurally valid and carries the exact pixels. */
function readPdf(bytes: Uint8Array) {
  const latin = Buffer.from(bytes).toString("latin1");
  const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(latin)![1]);
  const table = latin.slice(startxref).split("\n");
  expect(table[0]).toBe("xref");
  const count = Number(table[1]!.split(" ")[1]);
  const offsets = new Map<number, number>();
  for (let id = 0; id < count; id++) {
    const entry = table[2 + id]!;
    if (entry.endsWith(" n ")) offsets.set(id, Number(entry.slice(0, 10)));
  }
  const objectAt = (id: number) => {
    const off = offsets.get(id)!;
    expect(latin.slice(off, off + `${id} 0 obj`.length)).toBe(`${id} 0 obj`);
    const end = latin.indexOf("endobj", off);
    return { text: latin.slice(off, end), off, end };
  };
  const streamOf = (id: number) => {
    const o = objectAt(id);
    const len = Number(/\/Length (\d+)/.exec(o.text)![1]);
    const start = latin.indexOf("stream\n", o.off) + "stream\n".length;
    return Buffer.from(bytes.subarray(start, start + len));
  };
  return { latin, offsets, objectAt, streamOf, count };
}

describe("PDF export", () => {
  const w = 3;
  const h = 2;
  const px = (r: number, g: number, b: number, a = 255) => [r, g, b, a];
  const rgba = new Uint8Array([...px(255, 0, 0), ...px(0, 255, 0), ...px(0, 0, 255), ...px(10, 20, 30), ...px(40, 50, 60), ...px(70, 80, 90)]);
  const page = (extra: Partial<PdfPage> = {}): PdfPage => ({ widthPx: 1080, heightPx: 1350, imageWidth: w, imageHeight: h, ...splitRgba(rgba), ...extra });
  const deflate = async (d: Uint8Array) => new Uint8Array(deflateSync(d));

  it("writes a valid single-page PDF with the right page size and the exact pixels", async () => {
    const bytes = await buildPdf([page()], { title: "My (design)" }, deflate);
    expect(Buffer.from(bytes.subarray(0, 9)).toString("latin1")).toBe("%PDF-1.4\n");
    const pdf = readPdf(bytes);
    expect(pdf.objectAt(1).text).toContain("/Type /Catalog");
    expect(pdf.objectAt(2).text).toContain("/Count 1");
    expect(pdf.objectAt(3).text).toContain("/Title (My \\(design\\))");
    expect(pdf.objectAt(4).text).toContain("/MediaBox [0 0 810 1012.5]"); // 1080 × 1350 px at 0.75 pt/px
    expect(pdf.streamOf(5).toString()).toBe("q 810 0 0 1012.5 0 0 cm /Im0 Do Q");
    expect(pdf.objectAt(6).text).toContain(`/Width ${w} /Height ${h} /ColorSpace /DeviceRGB`);
    expect(pdf.objectAt(6).text).not.toContain("/SMask"); // fully opaque
    expect(new Uint8Array(inflateSync(pdf.streamOf(6)))).toEqual(splitRgba(rgba).rgb);
  });

  it("keeps transparency in a soft mask", async () => {
    const see = new Uint8Array([...px(1, 2, 3, 0), ...px(4, 5, 6, 128), ...px(7, 8, 9, 255), ...px(0, 0, 0, 255), ...px(0, 0, 0, 255), ...px(0, 0, 0, 255)]);
    const bytes = await buildPdf([page(splitRgba(see))], { title: "t" }, deflate);
    const pdf = readPdf(bytes);
    expect(pdf.objectAt(6).text).toContain("/SMask 7 0 R");
    expect(new Uint8Array(inflateSync(pdf.streamOf(7)))).toEqual(new Uint8Array([0, 128, 255, 255, 255, 255]));
  });

  it("keeps page order and numbers objects consistently for several pages", async () => {
    const bytes = await buildPdf([page(), page({ widthPx: 1920, heightPx: 1080 }), page()], { title: "Carousel" }, deflate);
    const pdf = readPdf(bytes);
    expect(pdf.objectAt(2).text).toContain("/Kids [4 0 R 8 0 R 12 0 R] /Count 3");
    expect(pdf.objectAt(8).text).toContain("/MediaBox [0 0 1440 810]");
    expect(pdf.count).toBe(16);
  });

  it("rejects empty documents and inconsistent pixel data", async () => {
    await expect(buildPdf([], { title: "x" }, deflate)).rejects.toThrow(/at least one page/);
    await expect(buildPdf([page({ rgb: new Uint8Array(5) })], { title: "x" }, deflate)).rejects.toThrow(/inconsistent/);
  });

  it("splitRgba drops the mask for opaque images", () => {
    expect(splitRgba(rgba).alpha).toBeUndefined();
    expect(splitRgba(new Uint8Array([1, 2, 3, 200])).alpha).toEqual(new Uint8Array([200]));
  });
});

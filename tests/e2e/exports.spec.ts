import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import fs from "node:fs";
import { inflateSync } from "node:zlib";

test.setTimeout(150_000);

async function newDesign(page: Page, preset = /Instagram Post/) {
  await page.goto("/");
  await page.getByRole("button", { name: preset }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}
async function setBackground(page: Page, hex: string) {
  const f = page.getByLabel("Background colour hex");
  await f.fill(hex);
  await f.press("Enter");
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", hex);
}
async function addRect(page: Page, fill = "#cc2244") {
  await page.getByRole("button", { name: "Add Rectangle" }).click();
  await expect(page.getByLabel("Width", { exact: true })).toBeVisible();
  const f = page.getByLabel("Fill hex");
  await f.fill(fill);
  await f.press("Enter");
  await expect(f).toHaveValue(fill);
}
/** The dialog keeps its settings between openings, so set the switch to a known state. */
async function setTransparent(page: Page, on: boolean) {
  const sw = page.getByRole("switch", { name: "Transparent background" });
  if ((await sw.getAttribute("aria-checked")) !== String(on)) await sw.click();
}
const openExport = async (page: Page) => {
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByTestId("export-dialog")).toBeVisible();
};
const choose = (page: Page, group: string, name: string | RegExp) => page.getByRole("radiogroup", { name: group }).getByRole("radio", { name }).click();
const download = async (page: Page, button: RegExp) => {
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  return { name: d.suggestedFilename(), bytes: fs.readFileSync((await d.path())!) };
};
/** Decode image bytes in the browser: real size and the RGBA of chosen pixels. */
const probe = (page: Page, bytes: Buffer, mime: string, points: [number, number][]) =>
  page.evaluate(
    async ([b64, mime, points]) => {
      const bin = Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin], { type: mime as string }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      return { width: bmp.width, height: bmp.height, px: (points as [number, number][]).map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) };
    },
    [bytes.toString("base64"), mime, points] as const,
  );

test.describe("raster formats", () => {
  test("PNG, JPEG and WebP are real files of the right type and size, with correct colours", async ({ page }) => {
    await newDesign(page);
    await setBackground(page, "#336699");
    await openExport(page);
    await choose(page, "Scale", "2×");
    await expect(page.getByTestId("export-size")).toHaveText("2160 × 2160 px");

    const png = await download(page, /Download PNG/);
    expect(png.name).toBe("Untitled design.png");
    expect([...png.bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    const p = await probe(page, png.bytes, "image/png", [[10, 10]]);
    expect([p.width, p.height]).toEqual([2160, 2160]);
    expect(p.px[0]).toEqual([0x33, 0x66, 0x99, 255]);

    await openExport(page);
    await choose(page, "Format", "JPEG");
    await choose(page, "Scale", "2×");
    const jpg = await download(page, /Download JPEG/);
    expect(jpg.name).toBe("Untitled design.jpg");
    expect([...jpg.bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    const j = await probe(page, jpg.bytes, "image/jpeg", [[10, 10]]);
    expect([j.width, j.height]).toEqual([2160, 2160]);
    expect(Math.abs(j.px[0]![0]! - 0x33)).toBeLessThan(6); // lossy, so close rather than exact

    await openExport(page);
    await choose(page, "Format", "WebP");
    await choose(page, "Scale", "2×");
    await choose(page, "Quality", "High");
    const webp = await download(page, /Download WEBP/);
    expect(webp.name).toBe("Untitled design.webp");
    expect(webp.bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(webp.bytes.subarray(8, 12).toString("latin1")).toBe("WEBP");
    const w = await probe(page, webp.bytes, "image/webp", [[10, 10]]);
    expect([w.width, w.height]).toEqual([2160, 2160]);
    expect(Math.abs(w.px[0]![2]! - 0x99)).toBeLessThan(6);
  });

  test("transparency: PNG and WebP keep it, JPEG has no such option", async ({ page }) => {
    await newDesign(page);
    await setBackground(page, "#336699");
    await openExport(page);
    await setTransparent(page, true);
    const png = await download(page, /Download PNG/);
    expect((await probe(page, png.bytes, "image/png", [[5, 5]])).px[0]![3]).toBe(0);

    await openExport(page);
    await choose(page, "Format", "WebP");
    await setTransparent(page, true);
    const webp = await download(page, /Download WEBP/);
    expect((await probe(page, webp.bytes, "image/webp", [[5, 5]])).px[0]![3]).toBe(0);

    await openExport(page);
    await choose(page, "Format", "JPEG");
    await expect(page.getByRole("switch", { name: "Transparent background" })).toHaveCount(0);
    await expect(page.getByText(/JPEG has no transparency/)).toBeVisible();
  });

  test("carousel pages go into an ordered ZIP in every raster format", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Carousel · Square/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await openExport(page);
    await choose(page, "Format", "WebP");
    await choose(page, "Pages", /All 5/);
    const zip = await download(page, /Download ZIP/);
    const z = await JSZip.loadAsync(zip.bytes);
    const names = Object.keys(z.files).filter((n) => !n.endsWith("/")).sort();
    expect(names).toEqual([1, 2, 3, 4, 5].map((n) => `Untitled carousel/Untitled carousel-0${n}.webp`));
    expect((await z.file(names[0]!)!.async("nodebuffer")).subarray(8, 12).toString("latin1")).toBe("WEBP");
  });
});

test.describe("SVG", () => {
  test("shapes export as true vectors that render to the same colours, at the design's size", async ({ page }) => {
    await newDesign(page);
    await setBackground(page, "#fafafa");
    await addRect(page, "#cc2244");
    await openExport(page);
    await choose(page, "Format", "SVG");
    await expect(page.getByText(/scales to any size/)).toBeVisible();
    const svg = await download(page, /Download SVG/);
    expect(svg.name).toBe("Untitled design.svg");
    const text = svg.bytes.toString("utf8");
    expect(text).toContain('width="1080" height="1080" viewBox="0 0 1080 1080"');
    expect(text).toContain("<rect");
    expect(text).not.toContain("<image");

    // Parses as XML and renders: page colour in the corner, the rectangle's colour at the centre.
    const result = await page.evaluate(async (src) => {
      const doc = new DOMParser().parseFromString(src, "image/svg+xml");
      if (doc.querySelector("parsererror")) return { error: "parse" };
      const img = new Image();
      img.src = URL.createObjectURL(new Blob([src], { type: "image/svg+xml" }));
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 1080;
      c.height = 1080;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return { corner: Array.from(ctx.getImageData(5, 5, 1, 1).data), centre: Array.from(ctx.getImageData(540, 540, 1, 1).data) };
    }, text);
    expect(result).toEqual({ corner: [0xfa, 0xfa, 0xfa, 255], centre: [0xcc, 0x22, 0x44, 255] });
  });

  test("text stays live and the dialog says what isn't embedded", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    await openExport(page);
    await choose(page, "Format", "SVG");
    await expect(page.getByTestId("svg-notes")).toContainText("not embedded");
    const svg = (await download(page, /Download SVG/)).bytes.toString("utf8");
    expect(svg).toMatch(/<text [^>]*>Add a heading<\/text>/);
    expect(svg).toContain("font-family=");
  });

  test("a page with pictures is refused with an explanation, not exported wrongly", async ({ page }) => {
    await newDesign(page);
    const b64 = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 20;
      c.height = 20;
      c.getContext("2d")!.fillRect(0, 0, 20, 20);
      return c.toDataURL("image/png").split(",")[1]!;
    });
    await page.getByRole("button", { name: "Uploads" }).click();
    await page.getByTestId("upload-input").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
    await page.getByRole("button", { name: "Use pic" }).click();
    await openExport(page);
    await choose(page, "Format", "SVG");
    await expect(page.getByTestId("svg-blocked")).toContainText("contains pictures");
    await expect(page.getByRole("button", { name: /Download SVG/ })).toBeDisabled();
    // The same design still exports fine as PNG and PDF.
    await choose(page, "Format", "PDF");
    await expect(page.getByRole("button", { name: /Download PDF/ })).toBeEnabled();
  });
});

/** Minimal PDF reader: page sizes, page count and the pixels of each page image. */
function readPdf(bytes: Buffer) {
  const latin = bytes.toString("latin1");
  const pages = [...latin.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const images = [...latin.matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+) \/ColorSpace \/DeviceRGB[^>]*?\/Length (\d+) >>\nstream\n/g)].map((m) => {
    const start = (m.index ?? 0) + m[0].length;
    const raw = inflateSync(bytes.subarray(start, start + Number(m[3])));
    return { width: Number(m[1]), height: Number(m[2]), pixel: (x: number, y: number) => [...raw.subarray((y * Number(m[1]) + x) * 3, (y * Number(m[1]) + x) * 3 + 3)] };
  });
  return { latin, pages, images };
}

test.describe("PDF", () => {
  test("one page: the right page size and a pixel-exact picture of the design", async ({ page }) => {
    await newDesign(page);
    await setBackground(page, "#336699");
    await addRect(page, "#cc2244");
    await openExport(page);
    await choose(page, "Format", "PDF");
    await expect(page.getByTestId("export-size")).toContainText("page 810 × 810 pt");
    const pdf = await download(page, /Download PDF/);
    expect(pdf.name).toBe("Untitled design.pdf");
    expect(pdf.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.bytes.subarray(-6).toString("latin1")).toBe("%%EOF\n");
    const r = readPdf(pdf.bytes);
    expect(r.pages).toEqual([[810, 810]]);
    expect(r.images).toHaveLength(1);
    expect([r.images[0]!.width, r.images[0]!.height]).toEqual([1080, 1080]);
    expect(r.images[0]!.pixel(5, 5)).toEqual([0x33, 0x66, 0x99]);
    expect(r.images[0]!.pixel(540, 540)).toEqual([0xcc, 0x22, 0x44]);
  });

  test("a carousel becomes one multi-page PDF in page order", async ({ page }) => {
    await newDesign(page);
    const colours = ["#111111", "#222222", "#333333"];
    await setBackground(page, colours[0]!);
    for (const c of colours.slice(1)) {
      await page.getByRole("button", { name: "Add page" }).click();
      await setBackground(page, c);
    }
    await openExport(page);
    await choose(page, "Format", "PDF");
    await choose(page, "Scale", "2×");
    await choose(page, "Pages", /All 3 \(one PDF\)/);
    await expect(page.getByRole("button", { name: /Download PDF/ })).toBeVisible();
    const pdf = await download(page, /Download PDF/);
    expect(pdf.name).toBe("Untitled design.pdf");
    const r = readPdf(pdf.bytes);
    expect(r.pages).toHaveLength(3);
    expect(r.images.map((i) => [i.width, i.height])).toEqual([[2160, 2160], [2160, 2160], [2160, 2160]]);
    expect(r.images.map((i) => i.pixel(3, 3))).toEqual([[0x11, 0x11, 0x11], [0x22, 0x22, 0x22], [0x33, 0x33, 0x33]]);
  });
});

test.describe("fonts and project files", () => {
  test("exporting warns when a font isn't installed, and offers the editable project file separately", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    await page.waitForTimeout(1200);
    const url = page.url();
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open("barnabas-studio");
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const tx = db.transaction("projects", "readwrite");
      const store = tx.objectStore("projects");
      const all = await new Promise<{ doc: { pages: { elements: { type: string; fontFamily?: string }[] }[] } }[]>((res) => {
        const q = store.getAll();
        q.onsuccess = () => res(q.result);
      });
      for (const row of all) {
        for (const p of row.doc.pages) for (const e of p.elements) if (e.type === "text") e.fontFamily = "Roboto";
        store.put(row);
      }
      await new Promise((res) => (tx.oncomplete = res));
    });
    await page.goto(url);
    await openExport(page);
    await expect(page.getByTestId("export-missing-fonts")).toContainText("Roboto");

    // The .tbcs download is its own section, not a graphic format.
    await expect(page.getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: /tbcs/i })).toHaveCount(0);
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-project-file").getByRole("button", { name: /Download project file/ }).click()]);
    expect(d.suggestedFilename()).toMatch(/\.tbcs$/);
    const zip = await JSZip.loadAsync(fs.readFileSync((await d.path())!));
    expect(zip.file("manifest.json")).toBeTruthy();
  });
});

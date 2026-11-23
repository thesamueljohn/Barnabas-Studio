import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import fs from "node:fs";

async function newDesign(page: Page, preset = /Instagram Post/) {
  await page.goto("/");
  await page.getByRole("button", { name: preset }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
  // Open the Elements panel (collapsed on narrow viewports).
  if (!(await page.getByRole("button", { name: "Add Rectangle" }).isVisible())) await page.getByRole("button", { name: "Elements" }).click();
}

const waitSaved = (page: Page) => expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
const num = async (page: Page, label: string) => Number(await page.getByLabel(label, { exact: true }).inputValue());

/** Screen position of a document-space point, using the page frame as reference. */
async function toScreen(page: Page, canvasWidth: number, x: number, y: number) {
  const b = (await page.getByTestId("page-frame").boundingBox())!;
  const z = b.width / canvasWidth;
  return { x: b.x + x * z, y: b.y + y * z, z };
}

const guides = (page: Page) => page.locator("[data-guides]").first().getAttribute("data-guides");

async function addRect(page: Page) {
  await page.getByRole("button", { name: "Add Rectangle" }).click();
  await expect(page.getByLabel("Width", { exact: true })).toBeVisible();
}

async function setField(page: Page, label: string, value: number) {
  const f = page.getByLabel(label, { exact: true });
  await f.fill(String(value));
  await f.press("Enter");
}

async function makePng(page: Page, w: number, h: number, color: string): Promise<Buffer> {
  const b64 = await page.evaluate(
    ([w, h, color]) => {
      const c = document.createElement("canvas");
      c.width = w as number;
      c.height = h as number;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color as string;
      ctx.fillRect(0, 0, c.width, c.height);
      return c.toDataURL("image/png").split(",")[1]!;
    },
    [w, h, color],
  );
  return Buffer.from(b64, "base64");
}

const pngSize = (buf: Buffer) => ({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });

test.describe("canvas editing", () => {
  test("add shapes, drag, resize and rotate update the model", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    expect(await num(page, "Width")).toBe(324);
    const startX = await num(page, "X");

    // Drag by ~60 screen px.
    const c = await toScreen(page, 1080, 540, 540);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 30, c.y + 10, { steps: 4 });
    await page.mouse.move(c.x + 60, c.y + 20, { steps: 4 });
    await page.mouse.up();
    expect(await num(page, "X")).toBeGreaterThan(startX + 20);
    expect(await num(page, "Y")).toBeGreaterThan(378 + 10); // started centred at y=378

    // Resize via the numeric field and rotate.
    await setField(page, "Width", 400);
    expect(await num(page, "Width")).toBe(400);
    await setField(page, "Rotation", 45);
    expect(await num(page, "Rotation")).toBe(45);
    await waitSaved(page);
  });

  test("resizing with the corner handle changes size", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    const before = await num(page, "Width");
    // Bottom-right handle: element spans 378..702 × 513..837 in a 1080×1080 page.
    const br = await toScreen(page, 1080, 702, 702);
    await page.mouse.move(br.x, br.y);
    await page.mouse.down();
    await page.mouse.move(br.x + 25, br.y + 25, { steps: 5 });
    await page.mouse.up();
    expect(await num(page, "Width")).toBeGreaterThan(before + 20);
  });

  test("center snapping shows guides, snaps exactly, and guides disappear on release", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 300); // centre x = 462, i.e. 78 units left of centre
    await setField(page, "Y", 700); // centre y = 862

    const start = await toScreen(page, 1080, 462, 862);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    // Move so the element's centre is ~3 units from the vertical centre line (540) and 3 from horizontal.
    const target = await toScreen(page, 1080, 543, 543);
    await page.mouse.move((start.x + target.x) / 2, (start.y + target.y) / 2, { steps: 5 });
    await page.mouse.move(target.x, target.y, { steps: 5 });

    const during = await guides(page);
    expect(during).toContain("v:540");
    expect(during).toContain("h:540");

    await page.mouse.up();
    expect(await guides(page)).toBe("");
    // 324 wide → exact centre means x = 540 - 162 = 378
    expect(await num(page, "X")).toBe(378);
    expect(await num(page, "Y")).toBe(378);
  });

  test("snapping can be switched off", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("button", { name: "Snapping settings" }).click();
    await page.getByRole("switch", { name: "Snap to guides" }).click();
    await page.keyboard.press("Escape");
    await setField(page, "X", 300);
    const start = await toScreen(page, 1080, 462, 702);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    const target = await toScreen(page, 1080, 543, 702);
    await page.mouse.move(target.x, target.y, { steps: 8 });
    expect(await guides(page)).toBe("");
    await page.mouse.up();
    expect(await num(page, "X")).not.toBe(378);
  });

  test("snaps to another element's edge", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await setField(page, "Width", 200);
    await setField(page, "Height", 200); // occupies 100..300
    await page.getByRole("button", { name: "Add Circle" }).click();
    await setField(page, "Width", 100);
    await setField(page, "Height", 100);
    await setField(page, "X", 600);
    await setField(page, "Y", 104); // top is 4 units off the rectangle's top edge (100)
    const c = await toScreen(page, 1080, 650, 154);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 5, c.y + 1, { steps: 3 });
    expect(await guides(page)).toContain("h:100");
    await page.mouse.up();
    expect(await num(page, "Y")).toBe(100);
  });

  test("layer order is preserved and can be changed", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("button", { name: "Add Circle" }).click();
    await page.getByRole("button", { name: "Add Line" }).click();
    await page.getByRole("tab", { name: "Layers" }).click();
    const names = () => page.getByTestId("layer-row").locator("button[aria-pressed]").allInnerTexts();
    expect(await names()).toEqual(["Line", "Circle", "Rectangle"]); // top first

    await page.getByRole("button", { name: "Select layer Rectangle" }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await page.getByRole("button", { name: "Bring to front" }).click();
    await page.getByRole("tab", { name: "Layers" }).click();
    expect(await names()).toEqual(["Rectangle", "Line", "Circle"]);
    await waitSaved(page);

    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    expect(await names()).toEqual(["Rectangle", "Line", "Circle"]);
  });

  test("undo and redo work for canvas edits, and designs survive refresh", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 111);
    await page.getByRole("button", { name: "Undo" }).click();
    expect(await num(page, "X")).toBe(378);
    await page.getByRole("button", { name: "Redo" }).click();
    expect(await num(page, "X")).toBe(111);
    await waitSaved(page);
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: "Select layer Rectangle" }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBe(111);
  });

  test("keyboard: delete, duplicate, copy/paste, nudge", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("main", { name: "Canvas" }).hover();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    expect(await num(page, "X")).toBe(379);
    expect(await num(page, "Y")).toBe(388);
    await page.keyboard.press("Control+d");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(2);
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect(page.getByTestId("layer-row")).toHaveCount(3);
    await page.keyboard.press("Delete");
    await expect(page.getByTestId("layer-row")).toHaveCount(2);
  });

  test("marquee multi-select, move together, and align", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await setField(page, "Width", 150);
    await setField(page, "Height", 150);
    await page.getByRole("button", { name: "Add Circle" }).click();
    await setField(page, "X", 400);
    await setField(page, "Y", 300);
    await setField(page, "Width", 150);
    await setField(page, "Height", 150);

    // Drag a marquee from empty space across both shapes.
    const from = await toScreen(page, 1080, 40, 40);
    const to = await toScreen(page, 1080, 700, 600);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByText("Arrange · 2 selected")).toBeVisible();

    // Align both to the left edge of the selection (x = 100).
    await page.getByRole("button", { name: "Align left" }).click();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: "Select layer Circle" }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBe(100);

    // Escape clears the selection and shows page properties again.
    await page.getByRole("main", { name: "Canvas" }).hover();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Background colour hex")).toBeVisible();
  });

  test("lock and hide from the layers panel", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: "Lock Rectangle" }).click();
    const c = await toScreen(page, 1080, 540, 540);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 60, c.y + 30, { steps: 5 });
    await page.mouse.up();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBe(378); // locked → did not move
  });

  test("text: add, edit in place, style", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    const w = await num(page, "Width");
    const x = await num(page, "X");
    const y = await num(page, "Y");
    const h = await num(page, "Height");
    expect(h).toBeGreaterThan(20);

    // Double-click the text to edit.
    const c = await toScreen(page, 1080, x + w / 2, y + h / 2);
    await page.mouse.dblclick(c.x, c.y);
    const editor = page.getByLabel("Edit text");
    await expect(editor).toBeVisible();
    await editor.fill("Hello Barnabas");
    await editor.press("Escape");
    await expect(editor).toBeHidden();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: "Select layer Hello Barnabas" })).toBeVisible();

    // Style it.
    await page.getByRole("tab", { name: "Design" }).click();
    await setField(page, "Font size", 120);
    await page.getByRole("button", { name: "Italic" }).click();
    await expect(page.getByRole("button", { name: "Italic" })).toHaveAttribute("aria-pressed", "true");
    // Choosing a bundled font must actually load its (self-hosted) font file in the browser.
    const loadedFaces = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").length);
    const before = await loadedFaces();
    await page.getByLabel("Font", { exact: true }).selectOption("Playfair Display");
    await expect.poll(loadedFaces).toBeGreaterThan(before);
    await waitSaved(page);
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: "Select layer Hello Barnabas" }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "Font size")).toBe(120);
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Playfair Display");
  });

  test("emptying a text box removes it", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a little body text/ }).click();
    const [x, y, w, h] = [await num(page, "X"), await num(page, "Y"), await num(page, "Width"), await num(page, "Height")];
    const c = await toScreen(page, 1080, x + w / 2, y + h / 2);
    await page.mouse.dblclick(c.x, c.y);
    await page.getByLabel("Edit text").fill("   ");
    await page.getByLabel("Edit text").press("Escape");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(0);
  });
});

test.describe("uploads and backgrounds", () => {
  test("upload, place, persist, reject bad files", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Uploads" }).click();
    const png = await makePng(page, 400, 300, "#ff0000");
    await page.getByTestId("upload-input").first().setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
    await expect(page.getByTestId("asset-grid").getByRole("button", { name: "Use logo" })).toBeVisible();

    // Wrong content with an image extension is rejected, and the library is unchanged.
    await page.getByTestId("upload-input").first().setInputFiles({ name: "evil.png", mimeType: "image/png", buffer: Buffer.from("<html>not an image</html>") });
    await expect(page.getByText(/isn't a supported image/)).toBeVisible();
    await expect(page.getByTestId("asset-grid").getByRole("listitem")).toHaveCount(1);

    await page.getByRole("button", { name: "Use logo" }).click();
    await expect(page.getByRole("button", { name: "Replace image" })).toBeVisible();
    const w = await num(page, "Width");
    expect(w).toBeGreaterThan(100);
    await setField(page, "X", 50);
    await waitSaved(page);

    // Survives reload, including the asset library.
    await page.reload();
    // The chosen side panel is remembered across reloads, so Uploads is already open.
    await expect(page.getByRole("complementary", { name: "Uploads" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use logo" })).toBeVisible();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: "Select layer logo" })).toBeVisible();
  });

  test("SVG uploads are sanitised", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Uploads" }).click();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><rect width="100" height="100" fill="#0a0" onclick="evil()"/></svg>`;
    await page.getByTestId("upload-input").first().setInputFiles({ name: "mark.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
    await expect(page.getByRole("button", { name: "Use mark" })).toBeVisible();
    const stored = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open("barnabas-studio");
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const rows = await new Promise<{ blob: Blob; kind: string }[]>((res) => {
        const q = db.transaction("assets").objectStore("assets").getAll();
        q.onsuccess = () => res(q.result);
      });
      return rows.find((r) => r.kind === "image")!.blob.text();
    });
    expect(stored).not.toMatch(/script|onclick/);
    expect(stored).toContain("<rect");
  });

  test("background image from upload, persisted", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Backgrounds" }).click();
    const png = await makePng(page, 800, 800, "#3366cc");
    await page.getByTestId("upload-input").first().setInputFiles({ name: "bg.png", mimeType: "image/png", buffer: png });
    await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "image");
    await waitSaved(page);
    await page.reload();
    await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "image");
  });
});

test.describe("export", () => {
  test("PNG export has the correct resolution and matches the canvas without editor chrome", async ({ page }) => {
    await newDesign(page);
    await addRect(page); // selected → handles are visible while exporting; they must not appear in the file
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("radio", { name: "2×" }).click();
    await expect(page.getByTestId("export-size")).toHaveText("2160 × 2160 px");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    expect(download.suggestedFilename()).toBe("Untitled design.png");
    const buf = fs.readFileSync((await download.path())!);
    expect(pngSize(buf)).toEqual({ width: 2160, height: 2160 });

    // Rectangle occupies 378..702 (×2 in export). Sample just inside its corner (handle location) and the page corner.
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      return { corner: at(5, 5), center: at(1080, 1080), insideRectCorner: at(378 * 2 + 3, 378 * 2 + 3) };
    }, buf.toString("base64"));
    expect(px.corner).toEqual([255, 255, 255, 255]);
    expect(px.center).toEqual([47, 111, 94, 255]); // #2f6f5e
    expect(px.insideRectCorner).toEqual([47, 111, 94, 255]); // no transform handle drawn over it
  });

  test("transparent PNG and JPEG", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("switch", { name: "Transparent background" }).click();
    const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    const buf = fs.readFileSync((await png.path())!);
    const alpha = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(5, 5, 1, 1).data[3];
    }, buf.toString("base64"));
    expect(alpha).toBe(0);

    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("radio", { name: "JPEG" }).click();
    const [jpg] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download JPEG/ }).click()]);
    expect(jpg.suggestedFilename()).toBe("Untitled design.jpg");
    const jbuf = fs.readFileSync((await jpg.path())!);
    expect([jbuf[0], jbuf[1]]).toEqual([0xff, 0xd8]);
  });

  test("all pages export to an ordered ZIP", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Carousel · Square/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await page.getByLabel("Design name").fill("Weekly Post");
    await page.getByLabel("Design name").press("Enter");
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("radio", { name: /All 5/ }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download ZIP/ }).click()]);
    expect(download.suggestedFilename()).toBe("Weekly Post.zip");
    const zip = await JSZip.loadAsync(fs.readFileSync((await download.path())!));
    const names = Object.keys(zip.files).filter((n) => !n.endsWith("/")).sort();
    expect(names).toEqual([1, 2, 3, 4, 5].map((n) => `Weekly Post/Weekly Post-0${n}.png`));
    const first = await zip.file(names[0]!)!.async("nodebuffer");
    expect(pngSize(first)).toEqual({ width: 1080, height: 1080 });
  });
});

test("dashboard shows a real thumbnail after editing", async ({ page }) => {
  await newDesign(page);
  await addRect(page);
  await waitSaved(page);
  await page.waitForTimeout(2500); // thumbnail sync is debounced
  await page.goto("/");
  await expect(page.getByTestId("project-card").locator("img")).toBeVisible();
});

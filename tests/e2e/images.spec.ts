import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}
async function openRail(page: Page, name: string) {
  const b = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
}
const num = async (page: Page, label: string) => Number(await page.getByLabel(label, { exact: true }).inputValue());
async function setField(page: Page, label: string, value: number) {
  const f = page.getByLabel(label, { exact: true });
  await f.fill(String(value));
  await f.press("Enter");
}
async function toScreen(page: Page, x: number, y: number) {
  const b = (await page.getByTestId("page-frame").boundingBox())!;
  const z = b.width / 1080;
  return { x: b.x + x * z, y: b.y + y * z, z };
}
const focusCanvas = (page: Page) => page.getByRole("main", { name: "Canvas" }).focus();
const layerNames = async (page: Page) => {
  await page.getByRole("tab", { name: "Layers" }).click();
  const names = await page.getByTestId("layer-row").getByRole("button", { name: /^Select layer/ }).allTextContents();
  await page.getByRole("tab", { name: /Design|Page/ }).click();
  return names;
};

/** A PNG whose left half is `left` and right half is `right`. */
async function makePng(page: Page, w: number, h: number, left: string, right = left): Promise<Buffer> {
  const b64 = await page.evaluate(
    ([w, h, left, right]) => {
      const c = document.createElement("canvas");
      c.width = w as number;
      c.height = h as number;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = left as string;
      ctx.fillRect(0, 0, (w as number) / 2, h as number);
      ctx.fillStyle = right as string;
      ctx.fillRect((w as number) / 2, 0, (w as number) / 2, h as number);
      return c.toDataURL("image/png").split(",")[1]!;
    },
    [w, h, left, right],
  );
  return Buffer.from(b64, "base64");
}
async function upload(page: Page, name: string, png: Buffer) {
  await openRail(page, "Uploads");
  await page.getByTestId("upload-input").setInputFiles({ name, mimeType: "image/png", buffer: png });
  await expect(page.getByRole("button", { name: `Use ${name.replace(".png", "")}` })).toBeVisible();
}
/** Upload a picture and place it on the canvas; returns once its inspector is showing. */
async function placeImageOnCanvas(page: Page, name = "pic.png", left = "#ff0000", right = "#0000ff") {
  await upload(page, name, await makePng(page, 400, 200, left, right));
  await page.getByRole("button", { name: `Use ${name.replace(".png", "")}` }).click();
  await expect(page.getByRole("button", { name: "Crop", exact: true })).toBeVisible();
}
const readPixels = (page: Page, b64: string, points: [number, number][]) =>
  page.evaluate(
    async ([b64, points]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return (points as [number, number][]).map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
    },
    [b64, points] as const,
  );

test.describe("photo frames", () => {
  test("dragging an upload onto a frame fills it and keeps the frame's shape", async ({ page }) => {
    await newDesign(page);
    await upload(page, "face.png", await makePng(page, 300, 300, "#00aa00"));
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Round photo frame" }).click();
    await expect(page.getByLabel("Width", { exact: true })).toBeVisible();
    const x = await num(page, "X");
    const y = await num(page, "Y");
    const w = await num(page, "Width");
    await focusCanvas(page);
    await page.keyboard.press("Escape");

    await openRail(page, "Uploads");
    const target = await toScreen(page, x + w / 2, y + w / 2);
    const main = page.getByRole("main", { name: "Canvas" });
    const mb = (await main.boundingBox())!;
    await page.getByRole("button", { name: "Use face" }).dragTo(main, { targetPosition: { x: target.x - mb.x, y: target.y - mb.y } });

    expect(await layerNames(page)).toEqual(["face"]); // same slot: the frame became the picture
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer face/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBe(x);
    expect(await num(page, "Width")).toBe(w);
    await expect(page.getByRole("radio", { name: "Circle frame" })).toBeChecked();
    // One undo brings the empty frame back.
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    expect(await layerNames(page)).toEqual(["Circle photo frame"]);
  });

  test("clicking an upload with a frame selected fills it; with nothing selected it adds a layer", async ({ page }) => {
    await newDesign(page);
    await upload(page, "one.png", await makePng(page, 200, 200, "#aa0000"));
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Photo frame" }).click();
    await openRail(page, "Uploads");
    await page.getByRole("button", { name: "Use one" }).click();
    expect(await layerNames(page)).toEqual(["one"]);
    await focusCanvas(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Use one" }).click();
    expect((await layerNames(page)).length).toBe(2);
  });

  test("a plain shape can be filled from its inspector, and the picture can change frame shape", async ({ page }) => {
    await newDesign(page);
    await upload(page, "p.png", await makePng(page, 300, 200, "#0088ff"));
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await page.getByRole("button", { name: "Fill with image" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Use p" }).click();
    await expect(page.getByRole("button", { name: "Crop", exact: true })).toBeVisible();

    await page.getByRole("radio", { name: "Circle frame" }).click();
    expect(await num(page, "Width")).toBe(await num(page, "Height"));
    await page.getByRole("radio", { name: "Ellipse frame" }).click();
    await expect(page.getByRole("radio", { name: "Ellipse frame" })).toBeChecked();
    await page.getByRole("radio", { name: "Rounded rectangle frame" }).click();
    await expect(page.getByRole("radio", { name: "Rounded rectangle frame" })).toBeChecked();
    await page.getByRole("radio", { name: "Rectangle frame", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Rectangle frame", exact: true })).toBeChecked();
  });

  test("a circle-framed picture exports with transparent corners and the image in the middle", async ({ page }) => {
    await newDesign(page);
    await upload(page, "dot.png", await makePng(page, 300, 300, "#ff0000"));
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Round photo frame" }).click();
    await setField(page, "Width", 400);
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await openRail(page, "Uploads");
    await page.getByRole("button", { name: "Use dot" }).click();
    await focusCanvas(page);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("switch", { name: "Transparent background" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    const buf = fs.readFileSync((await download.path())!);
    const [center, corner] = await readPixels(page, buf.toString("base64"), [[300, 300], [104, 104]]);
    expect(center).toEqual([255, 0, 0, 255]);
    expect(corner![3]).toBe(0); // inside the box, outside the circle
  });
});

test.describe("crop mode", () => {
  test("double-click enters crop mode; dragging a handle then Done crops non-destructively; Reset crop undoes it", async ({ page }) => {
    await newDesign(page);
    await placeImageOnCanvas(page);
    await setField(page, "X", 200);
    await setField(page, "Y", 300);
    const w0 = await num(page, "Width");
    const h0 = await num(page, "Height");
    const c = await toScreen(page, 200 + w0 / 2, 300 + h0 / 2);
    await page.mouse.dblclick(c.x, c.y);
    const toolbar = page.getByRole("toolbar", { name: "Crop" });
    await expect(toolbar).toBeVisible();

    // Drag the right-middle handle left by a quarter of the width.
    const handle = await toScreen(page, 200 + w0, 300 + h0 / 2);
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x - 20, handle.y, { steps: 4 });
    await page.mouse.move(handle.x - (w0 / 4) * handle.z, handle.y, { steps: 4 });
    await page.mouse.up();
    await toolbar.getByRole("button", { name: "Done" }).click();
    await expect(toolbar).toHaveCount(0);

    expect(await num(page, "Width")).toBeLessThan(w0 - 20);
    expect(await num(page, "X")).toBe(200); // left edge didn't move
    await expect(page.getByRole("button", { name: "Reset crop" })).toBeEnabled();

    // Restoring brings back the full picture; one undo also works.
    await page.getByRole("button", { name: "Reset crop" }).click();
    await expect(page.getByRole("button", { name: "Reset crop" })).toBeDisabled();
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    await expect(page.getByRole("button", { name: "Reset crop" })).toBeEnabled();
  });

  test("Escape and Cancel leave the image untouched; Enter applies; dragging the picture moves it under the frame", async ({ page }) => {
    await newDesign(page);
    await placeImageOnCanvas(page);
    const w0 = await num(page, "Width");
    const x0 = await num(page, "X");
    const y0 = await num(page, "Y");
    const h0 = await num(page, "Height");
    const c = await toScreen(page, x0 + w0 / 2, y0 + h0 / 2);

    await page.mouse.dblclick(c.x, c.y);
    const toolbar = page.getByRole("toolbar", { name: "Crop" });
    await expect(toolbar).toBeVisible();
    const handle = await toScreen(page, x0 + w0, y0 + h0 / 2);
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x - 40, handle.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press("Escape");
    await expect(toolbar).toHaveCount(0);
    await page.getByRole("main", { name: "Canvas" }).click({ position: { x: 14, y: 14 } });
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer pic/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "Width")).toBe(w0);
    await expect(page.getByRole("button", { name: "Reset crop" })).toBeDisabled();

    // Cancel button.
    await page.getByRole("button", { name: "Crop", exact: true }).click();
    await expect(toolbar).toBeVisible();
    await toolbar.getByRole("button", { name: "Cancel" }).click();
    await expect(toolbar).toHaveCount(0);

    // Pan the picture under the frame, then apply with Enter: the frame stays, a crop is stored.
    await page.getByRole("button", { name: "Crop", exact: true }).click();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 10, c.y + 5, { steps: 3 });
    await page.mouse.move(c.x + 40, c.y + 10, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.press("Enter");
    await expect(toolbar).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reset crop" })).toBeEnabled();
    expect(await num(page, "Width")).toBeLessThan(w0); // the window shrank to the part of the picture it still covers
  });

  test("Crop is also in the context menu, and Restore original resets size and crop", async ({ page }) => {
    await newDesign(page);
    await placeImageOnCanvas(page);
    const w0 = await num(page, "Width");
    const h0 = await num(page, "Height");
    await page.getByRole("switch", { name: "Lock aspect ratio" }).click(); // images are locked by default
    await setField(page, "Height", 50); // squash it
    const c = await toScreen(page, (await num(page, "X")) + w0 / 2, (await num(page, "Y")) + 25);
    await page.mouse.click(c.x, c.y, { button: "right" });
    await page.getByRole("menuitem", { name: /^Crop/ }).click();
    await expect(page.getByRole("toolbar", { name: "Crop" })).toBeVisible();
    await page.getByRole("toolbar", { name: "Crop" }).getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: "Restore original" }).click();
    await expect.poll(() => num(page, "Height")).toBeCloseTo(h0, 0); // 2:1 picture again at the same width
    expect(await num(page, "Width")).toBe(w0);
  });

  test("a cropped picture exports only the cropped pixels", async ({ page }) => {
    await newDesign(page);
    await placeImageOnCanvas(page, "half.png", "#ff0000", "#0000ff");
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    const w0 = await num(page, "Width");
    const h0 = await num(page, "Height");
    // Crop away the left half: drag the left-middle handle to the centre.
    await page.getByRole("button", { name: "Crop", exact: true }).click();
    const handle = await toScreen(page, 100, 100 + h0 / 2);
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 20, handle.y, { steps: 4 });
    await page.mouse.move(handle.x + (w0 / 2) * handle.z, handle.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press("Enter");
    const w1 = await num(page, "Width");
    expect(w1).toBeLessThan(w0 * 0.6);
    const x1 = await num(page, "X");
    expect(x1).toBeGreaterThan(100 + w0 * 0.3); // the frame's left edge moved right with the crop

    await focusCanvas(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    const buf = fs.readFileSync((await download.path())!);
    const [left, right] = await readPixels(page, buf.toString("base64"), [[Math.round(x1 + 4), Math.round(100 + h0 / 2)], [Math.round(x1 + w1 - 4), Math.round(100 + h0 / 2)]]);
    expect(left).toEqual([0, 0, 255, 255]); // only the blue half is left
    expect(right).toEqual([0, 0, 255, 255]);
  });
});

test.describe("getting images in", () => {
  test("pasting an image from the clipboard adds it to the library and the canvas", async ({ page }) => {
    await newDesign(page);
    const png = await makePng(page, 120, 80, "#336699");
    await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const file = new File([bytes], "screenshot.png", { type: "image/png" });
      const dt = new DataTransfer();
      dt.items.add(file);
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, png.toString("base64"));
    await expect.poll(() => layerNames(page)).toEqual(["screenshot"]);
    await openRail(page, "Uploads");
    await expect(page.getByRole("button", { name: "Use screenshot" })).toBeVisible();
  });

  test("pasting into a text field does not import anything", async ({ page }) => {
    await newDesign(page);
    const png = await makePng(page, 40, 40, "#000000");
    await page.getByLabel("Design name").focus();
    await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], "x.png", { type: "image/png" }));
      document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, png.toString("base64"));
    await page.waitForTimeout(300);
    expect(await layerNames(page)).toEqual([]);
  });

  test("dropping an image file from the desktop places it where it was dropped, and fills a frame under it", async ({ page }) => {
    await newDesign(page);
    const png = (await makePng(page, 100, 100, "#aa00aa")).toString("base64");
    const drop = (at: { x: number; y: number }) =>
      page.evaluate(
        async ([b64, at]) => {
          const bytes = Uint8Array.from(atob(b64 as string), (ch) => ch.charCodeAt(0));
          const dt = new DataTransfer();
          dt.items.add(new File([bytes], "drop.png", { type: "image/png" }));
          const target = document.querySelector("main[aria-label=Canvas] canvas")!;
          const p = at as { x: number; y: number };
          target.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
        },
        [png, at] as const,
      );
    const where = await toScreen(page, 300, 300);
    await drop(where);
    await expect.poll(() => layerNames(page)).toEqual(["drop"]);
    expect(await num(page, "X")).toBeLessThan(300); // centred on the drop point

    // A frame under the drop point is filled instead.
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Photo frame" }).click();
    await setField(page, "X", 600);
    await setField(page, "Y", 600);
    const onFrame = await toScreen(page, 700, 700);
    await drop(onFrame);
    await expect.poll(async () => (await layerNames(page)).length).toBeGreaterThan(1);
    const names = await layerNames(page);
    expect(names).not.toContain("Photo frame"); // it became a picture
    expect(names.length).toBe(3 - 1); // the dropped image + the filled frame (no extra layer)
  });
});

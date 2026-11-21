import { expect, test, type Page } from "@playwright/test";

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
  if (!(await page.getByRole("button", { name: "Add Rectangle" }).isVisible())) await page.getByRole("button", { name: "Elements" }).click();
}
const addRect = async (page: Page) => {
  await page.getByRole("button", { name: "Add Rectangle" }).click();
  await expect(page.getByLabel("Width", { exact: true })).toBeVisible();
};
const num = async (page: Page, label: string) => Number(await page.getByLabel(label, { exact: true }).inputValue());
async function setField(page: Page, label: string, value: number | string) {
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
const layerRows = async (page: Page) => {
  await page.getByRole("tab", { name: "Layers" }).click();
  const n = await page.getByTestId("layer-row").count();
  await page.getByRole("tab", { name: /Design|Page/ }).click();
  return n;
};
/** Select layer by position from the top (0 = top-most) via the Layers list, then show the inspector. */
async function pickLayer(page: Page, fromTop: number) {
  await page.getByRole("tab", { name: "Layers" }).click();
  await page.getByTestId("layer-row").nth(fromTop).getByRole("button", { name: /Select layer/ }).click();
  await page.getByRole("tab", { name: "Design" }).click();
}
/** Three rectangles of width 100 at the given X positions (bottom to top). */
async function threeRects(page: Page, xsList: number[]) {
  for (const x of xsList) {
    await addRect(page);
    await setField(page, "Width", 100);
    await setField(page, "Height", 100);
    await setField(page, "X", x);
    await setField(page, "Y", 300);
  }
}

test.describe("context menu", () => {
  test("right-click selects the element and offers only applicable actions", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("Escape");

    // Empty canvas: only Select all.
    const empty = await toScreen(page, 40, 40);
    await page.mouse.click(empty.x, empty.y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Element actions" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveText([/Select all/]);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    // On the element: it gets selected and the menu is full.
    const c = await toScreen(page, 540, 540);
    await page.mouse.click(c.x, c.y, { button: "right" });
    await expect(page.getByLabel("Width", { exact: true })).toBeVisible();
    for (const name of [/^Copy(?! style)/, /^Cut/, /^Duplicate/, /^Delete/, /^Lock/, /^Bring forward/, /^Align left/, /^Copy style/]) {
      await expect(menu.getByRole("menuitem", { name })).toBeVisible();
    }
    await expect(menu.getByRole("menuitem", { name: /^Group/ })).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: /^Paste$/ })).toHaveCount(0);

    // Click an item: it runs and the menu closes.
    await menu.getByRole("menuitem", { name: /^Duplicate/ }).click();
    await expect(menu).toHaveCount(0);
    expect(await layerRows(page)).toBe(2);
  });

  test("keyboard: arrows move, Enter runs, Escape closes and returns focus to the canvas", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    const c = await toScreen(page, 540, 540);
    await page.mouse.click(c.x, c.y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Element actions" });
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("ArrowDown"); // Cut
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    expect(await layerRows(page)).toBe(0);

    // Now the clipboard has the element: Paste is offered on empty canvas.
    const empty = await toScreen(page, 40, 40);
    await page.mouse.click(empty.x, empty.y, { button: "right" });
    await expect(menu.getByRole("menuitem", { name: /^Paste/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("main", { name: "Canvas" })).toBeFocused();
    await page.mouse.click(empty.x, empty.y, { button: "right" });
    await page.mouse.click(empty.x + 300, empty.y + 300); // outside click closes
    await expect(menu).toHaveCount(0);
  });

  test("Copy style and Paste style from the menu", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "Fill hex", "#ff0000");
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await addRect(page);
    await setField(page, "X", 600);
    await setField(page, "Y", 600);
    const a = await toScreen(page, 250, 250);
    const b = await toScreen(page, 750, 750);
    await page.mouse.click(a.x, a.y, { button: "right" });
    await page.getByRole("menuitem", { name: /^Copy style/ }).click();
    await page.mouse.click(b.x, b.y, { button: "right" });
    await page.getByRole("menuitem", { name: /^Paste style/ }).click();
    await expect(page.getByLabel("Fill hex")).toHaveValue("#ff0000");
    expect(await num(page, "X")).toBe(600); // position untouched
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    await expect(page.getByLabel("Fill hex")).not.toHaveValue("#ff0000");
  });
});

test.describe("precision tools", () => {
  test("distribute horizontally makes the gaps equal", async ({ page }) => {
    await newDesign(page);
    await threeRects(page, [0, 130, 800]);
    await focusCanvas(page);
    await page.keyboard.press("Control+a");
    await expect(page.getByRole("button", { name: "Distribute horizontally" })).toBeEnabled();
    await page.getByRole("button", { name: "Distribute horizontally" }).click();
    await pickLayer(page, 1); // the middle rectangle
    expect(await num(page, "X")).toBe(400); // span 0..900, gaps 300
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    await pickLayer(page, 1);
    expect(await num(page, "X")).toBe(130);
  });

  test("distribute needs three elements", async ({ page }) => {
    await newDesign(page);
    await threeRects(page, [0, 300]);
    await focusCanvas(page);
    await page.keyboard.press("Control+a");
    await expect(page.getByRole("button", { name: "Distribute horizontally" })).toBeDisabled();
  });

  test("aspect-ratio lock links width and height", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "Width", 200);
    await setField(page, "Height", 100);
    await setField(page, "Width", 300);
    expect(await num(page, "Height")).toBe(100); // free by default for shapes
    await setField(page, "Width", 200);
    await page.getByRole("switch", { name: "Lock aspect ratio" }).click();
    await setField(page, "Width", 400);
    expect(await num(page, "Height")).toBe(200);
    await setField(page, "Height", 50);
    expect(await num(page, "Width")).toBe(100);
    // The setting is part of the design and survives a reload.
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await pickLayer(page, 0);
    await expect(page.getByRole("switch", { name: "Lock aspect ratio" })).toBeChecked();
  });

  test("layers can be renamed, and names persist", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /^Rename layer/ }).click();
    await page.getByLabel(/^Name of layer/).fill("Hero box");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Select layer Hero box" })).toBeVisible();
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: "Select layer Hero box" })).toBeVisible();
    // Escape cancels; an empty name restores the default.
    await page.getByRole("button", { name: /^Rename layer/ }).click();
    await page.getByLabel(/^Name of layer/).fill("");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Select layer Rectangle" })).toBeVisible();
  });

  test("a locked element ignores inspector edits, nudging, alignment and dragging", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 200);
    await setField(page, "Y", 200);
    await page.getByRole("button", { name: "Lock", exact: true }).click();
    await setField(page, "X", 700);
    expect(await num(page, "X")).toBe(200);
    await focusCanvas(page);
    await page.keyboard.press("ArrowRight");
    await page.getByRole("button", { name: "Align to page left" }).click();
    expect(await num(page, "X")).toBe(200);
    const c = await toScreen(page, 300, 300);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 60, c.y + 20, { steps: 4 });
    await page.mouse.up();
    expect(await num(page, "X")).toBe(200);
    await page.keyboard.press("Delete");
    expect(await layerRows(page)).toBe(1);
    // Unlocking restores editing.
    await page.getByRole("button", { name: "Unlock", exact: true }).click();
    await setField(page, "X", 700);
    expect(await num(page, "X")).toBe(700);
  });

  test("grouped elements resize together and keep their relative layout", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "Width", 100);
    await setField(page, "Height", 100);
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await addRect(page);
    await setField(page, "Width", 100);
    await setField(page, "Height", 100);
    await setField(page, "X", 400);
    await setField(page, "Y", 100);
    await focusCanvas(page);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+g");
    await expect(page.getByTestId("page-frame")).toBeVisible();

    // Drag the bottom-right corner of the group's box (document 500,200) outward.
    const corner = await toScreen(page, 500, 200);
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 30, corner.y + 4, { steps: 4 });
    await page.mouse.move(corner.x + 90, corner.y + 12, { steps: 4 });
    await page.mouse.up();

    await pickLayer(page, 1); // first rectangle (bottom)
    const wA = await num(page, "Width");
    const xA = await num(page, "X");
    await pickLayer(page, 0);
    const wB = await num(page, "Width");
    const xB = await num(page, "X");
    expect(wA).toBeGreaterThan(110); // it did grow
    const sx = wA / 100;
    expect(wB / 100).toBeCloseTo(sx, 1); // same horizontal scale for every member
    expect((xB - xA) / 300).toBeCloseTo(sx, 1); // spacing scaled by the same factor
    expect(xA).toBeCloseTo(100, 0); // the opposite corner stayed anchored
  });

  test("layers show which elements are grouped", async ({ page }) => {
    await newDesign(page);
    await threeRects(page, [0, 200]);
    await focusCanvas(page);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+g");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-group-icon")).toHaveCount(2);
    await focusCanvas(page);
    await page.keyboard.press("Control+Shift+g");
    await expect(page.getByTestId("layer-group-icon")).toHaveCount(0);
  });
});

test.describe("snapping stays correct at other zoom levels", () => {
  for (const zoomClicks of [0, 1, 2]) {
    test(`centre snap lands exactly after ${zoomClicks} zoom-in click(s)`, async ({ page }) => {
      await newDesign(page);
      for (let i = 0; i < zoomClicks; i++) await page.getByRole("button", { name: "Zoom in" }).click();
      await addRect(page);
      await setField(page, "X", 366); // centre at 528, 12 px left of the page centre (540)
      await setField(page, "Y", 378);
      const start = await toScreen(page, 366 + 162, 540);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x + 3 * start.z, start.y, { steps: 4 });
      await page.mouse.move(start.x + 11 * start.z, start.y, { steps: 4 }); // 1 doc px short of centre
      const guides = await page.locator("[data-guides]").first().getAttribute("data-guides");
      expect(guides).toContain("v:540");
      await page.mouse.up();
      expect(await num(page, "X")).toBe(378);
      await expect(page.locator("[data-guides]").first()).toHaveAttribute("data-guides", "");
    });
  }
});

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
const layerCount = async (page: Page) => {
  await page.getByRole("tab", { name: "Layers" }).click();
  const n = await page.getByTestId("layer-row").count();
  await page.getByRole("tab", { name: /Design|Page/ }).click();
  return n;
};
const focusCanvas = (page: Page) => page.getByRole("main", { name: "Canvas" }).focus();
const selectedHeader = (page: Page, n: number) => page.getByText(`Arrange · ${n} selected`);

test.describe("keyboard", () => {
  test("? opens an accessible shortcuts reference; Escape closes it; the toolbar button works too", async ({ page }) => {
    await newDesign(page);
    await focusCanvas(page);
    await page.keyboard.press("Shift+?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Group");
    await expect(dialog).toContainText("Ctrl+Shift+G");
    await expect(dialog).toContainText("Alt+Drag");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await expect(dialog).toBeVisible();
  });

  test("cut, paste, group and ungroup work from the keyboard and undo cleanly", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("Control+a");
    await expect(selectedHeader(page, 2)).toBeVisible();

    await page.keyboard.press("Control+g");
    await expect(page.getByRole("button", { name: "Ungroup" })).toBeEnabled();
    await page.keyboard.press("Control+Shift+g");
    await expect(page.getByRole("button", { name: "Ungroup" })).toBeDisabled();
    await page.keyboard.press("Control+z"); // regroup
    await expect(page.getByRole("button", { name: "Ungroup" })).toBeEnabled();

    await page.keyboard.press("Control+x");
    expect(await layerCount(page)).toBe(0);
    await focusCanvas(page);
    await page.keyboard.press("Control+v");
    expect(await layerCount(page)).toBe(2);
    // The pasted copies are a group of their own.
    await expect(page.getByRole("button", { name: "Ungroup" })).toBeEnabled();
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    expect(await layerCount(page)).toBe(0);
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    expect(await layerCount(page)).toBe(2);
  });

  test("shortcuts never hijack typing in fields", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    const name = page.getByLabel("Design name");
    await name.focus();
    await name.press("Control+a"); // selects the text, not the canvas
    await expect(page.getByText("Arrange · 2 selected")).toHaveCount(0);
    await page.keyboard.press("Backspace"); // deletes characters, not the rectangle
    await expect(name).toHaveValue("");
    await page.keyboard.type("A ?B");
    await expect(name).toHaveValue("A ?B"); // space and ? are just characters
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.keyboard.press("Control+d"); // no duplicate while typing
    await name.press("Enter");
    expect(await layerCount(page)).toBe(1);

    // A numeric field keeps its own arrow keys and Delete.
    await page.getByLabel("X", { exact: true }).focus();
    await page.keyboard.press("Delete");
    expect(await layerCount(page)).toBe(1);
  });

  test("Delete removes the selection and nothing happens with an empty selection", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("Delete");
    expect(await layerCount(page)).toBe(0);
    await focusCanvas(page);
    await page.keyboard.press("Delete");
    await page.keyboard.press("Control+x");
    await page.keyboard.press("Control+g");
    expect(await layerCount(page)).toBe(0);
  });
});

test.describe("pointer modifiers", () => {
  test("Shift+click adds and removes elements from the selection", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await addRect(page);
    await setField(page, "X", 600);
    await setField(page, "Y", 600);
    await focusCanvas(page);
    const a = await toScreen(page, 250, 250);
    const b = await toScreen(page, 750, 750);
    await page.mouse.click(a.x, a.y);
    await expect(page.getByText(/selected/)).toHaveCount(0);
    await page.keyboard.down("Shift");
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up("Shift");
    await expect(selectedHeader(page, 2)).toBeVisible();
    await page.keyboard.down("Shift");
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up("Shift");
    await expect(page.getByText(/selected/)).toHaveCount(0);
    expect(await num(page, "X")).toBe(100);
  });

  test("Ctrl+click walks down through overlapping objects and wraps; locked ones are skipped", async ({ page }) => {
    await newDesign(page);
    await addRect(page); // A at 378
    await addRect(page); // B at 414, on top
    await focusCanvas(page);
    const overlap = await toScreen(page, 600, 600);
    await page.mouse.click(overlap.x, overlap.y);
    expect(await num(page, "X")).toBe(414); // plain click picks the top-most

    const pick = async () => {
      await page.keyboard.down("Control");
      await page.mouse.click(overlap.x, overlap.y);
      await page.keyboard.up("Control");
    };
    await pick();
    expect(await num(page, "X")).toBe(378);
    await pick();
    expect(await num(page, "X")).toBe(414);

    // Lock the top one: Ctrl+click can no longer land on it.
    await page.getByRole("button", { name: "Lock", exact: true }).click();
    await page.mouse.click(overlap.x, overlap.y);
    await pick();
    expect(await num(page, "X")).toBe(378);
    await pick();
    expect(await num(page, "X")).toBe(378);
  });

  test("Alt+drag duplicates in one undo step and leaves the original in place", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    const c = await toScreen(page, 540, 540);
    await page.keyboard.down("Alt");
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 40, c.y + 10, { steps: 4 });
    await page.mouse.move(c.x + 120, c.y + 30, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Alt");
    expect(await layerCount(page)).toBe(2);
    expect(await num(page, "X")).toBeGreaterThan(378 + 50); // the dragged copy moved
    // The other rectangle is still at its original position.
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByTestId("layer-row").last().getByRole("button", { name: /Select layer/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBe(378);

    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    expect(await layerCount(page)).toBe(1);
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBe(378); // one undo put the original back and removed the copy
  });

  test("a plain drag without Alt does not duplicate", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    const c = await toScreen(page, 540, 540);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 60, c.y + 20, { steps: 5 });
    await page.mouse.up();
    expect(await layerCount(page)).toBe(1);
  });

  test("Shift+drag constrains movement to one axis", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    const y0 = await num(page, "Y");
    const x0 = await num(page, "X");
    const c = await toScreen(page, 540, 540);
    await page.keyboard.down("Shift");
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 30, c.y + 6, { steps: 4 });
    await page.mouse.move(c.x + 90, c.y + 25, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    expect(await num(page, "Y")).toBe(y0);
    expect(await num(page, "X")).toBeGreaterThan(x0 + 20);
  });

  test("Space+drag pans the canvas without moving or selecting anything", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("Escape"); // deselect
    await expect(page.getByLabel("Width", { exact: true })).toHaveCount(0);
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    const main = page.getByRole("main", { name: "Canvas" });
    const scroll = () => main.evaluate((m) => ({ left: m.scrollLeft, top: m.scrollTop }));
    await main.evaluate((m) => { m.scrollLeft = 0; m.scrollTop = 0; });
    const before = await scroll();
    const box = (await main.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await main.focus();
    await page.keyboard.down("Space");
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 80, cy - 60, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up("Space");
    const after = await scroll();
    expect(after.left).toBeGreaterThan(before.left + 40);
    expect(after.top).toBeGreaterThan(before.top + 30);
    await expect(page.getByLabel("Width", { exact: true })).toHaveCount(0); // nothing got selected
    expect(await layerCount(page)).toBe(1);
  });

  test("grouped elements select and move together; double-click edits one member; Escape leaves the group", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await setField(page, "X", 100);
    await setField(page, "Y", 100);
    await addRect(page);
    await setField(page, "X", 600);
    await setField(page, "Y", 600);
    await focusCanvas(page);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+g");
    await page.keyboard.press("Escape");
    await expect(page.getByText(/selected/)).toHaveCount(0);

    const a = await toScreen(page, 250, 250);
    await page.mouse.click(a.x, a.y);
    await expect(selectedHeader(page, 2)).toBeVisible(); // clicking one selects the whole group

    // Dragging moves both.
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y + 10, { steps: 3 });
    await page.mouse.move(a.x + 60, a.y + 20, { steps: 3 });
    await page.mouse.up();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByTestId("layer-row").first().getByRole("button", { name: /Select layer/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    const x1 = await num(page, "X");
    expect(x1).toBeGreaterThan(600 + 20);
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByTestId("layer-row").last().getByRole("button", { name: /Select layer/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    expect(await num(page, "X")).toBeGreaterThan(100 + 20);

    // Double-click steps into the group: a single member is selected.
    const moved = await toScreen(page, 100 + (await num(page, "X")) - 100 + 150, 100 + (await num(page, "Y")) - 100 + 150);
    await page.mouse.dblclick(moved.x, moved.y);
    await expect(page.getByText(/selected/)).toHaveCount(0);
    await expect(page.getByLabel("Width", { exact: true })).toBeVisible();
    await focusCanvas(page);
    await page.keyboard.press("Escape");
    await expect(selectedHeader(page, 2)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText(/selected/)).toHaveCount(0);
  });
});

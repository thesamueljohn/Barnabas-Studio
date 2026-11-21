import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

test.setTimeout(90_000);

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
  await page.getByRole("button", { name: "Text", exact: true }).click();
}
const num = async (page: Page, label: string) => Number(await page.getByLabel(label, { exact: true }).inputValue());
async function setField(page: Page, label: string, value: number) {
  const f = page.getByLabel(label, { exact: true });
  await f.fill(String(value));
  await f.press("Enter");
}
const bar = (page: Page) => page.getByRole("toolbar", { name: "Text formatting" });
const editor = (page: Page) => page.getByLabel("Edit text");
const centre = async (page: Page) => {
  const b = (await page.getByTestId("page-frame").boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** Add a body-text layer containing `text` and leave it selected (editor closed). */
async function addText(page: Page, text: string) {
  await page.getByRole("button", { name: /Add a little body text/ }).click();
  const c = await centre(page);
  await page.mouse.dblclick(c.x, c.y);
  await editor(page).fill(text);
  await editor(page).press("Escape");
  await expect(editor(page)).toBeHidden();
}
async function openEditor(page: Page) {
  const w = await num(page, "Width");
  const x = await num(page, "X");
  const y = await num(page, "Y");
  const h = await num(page, "Height");
  const b = (await page.getByTestId("page-frame").boundingBox())!;
  const z = b.width / 1080;
  await page.mouse.dblclick(b.x + (x + w / 2) * z, b.y + (y + h / 2) * z);
  await expect(editor(page)).toBeVisible();
}
/** Select characters [from, to) of the text on the first line, using the keyboard. */
async function select(page: Page, from: number, to: number) {
  await editor(page).press("Control+Home");
  for (let i = 0; i < from; i++) await page.keyboard.press("ArrowRight");
  for (let i = from; i < to; i++) await page.keyboard.press("Shift+ArrowRight");
}
async function exportPixels(page: Page) {
  await page.getByRole("button", { name: "Export" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
  const buf = fs.readFileSync((await download.path())!);
  await expect(page.getByRole("dialog")).toHaveCount(0); // the export dialog must be fully gone before the next click
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let green = 0;
    let red = 0;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
      if (g > 200 && r < 90 && b < 90) green++;
      else if (r > 150 && g < 70 && b < 70) red++;
      else if (r < 90 && g < 90 && b < 90) dark++;
    }
    return { green, red, dark, data: Array.from(d.slice(0, 0)) };
  }, buf.toString("base64"));
}
const layerLabels = async (page: Page) => {
  await page.getByRole("tab", { name: "Layers" }).click();
  const names = await page.getByTestId("layer-row").getByRole("button", { name: /^Select layer/ }).allTextContents();
  await page.getByRole("tab", { name: /Design|Page/ }).click(); // "Page" when nothing is selected
  return names;
};

test.describe("partial text styling", () => {
  test("one word can be bold, coloured and highlighted; the rest stays plain; it exports and persists", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Grace and peace");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toHaveCount(0);

    await openEditor(page);
    await select(page, 6, 9); // "and"
    await bar(page).getByRole("button", { name: "Bold" }).click();
    await page.getByLabel("Selected text highlight").fill("#00ff00");
    await page.getByLabel("Selected text colour").fill("#ff0000");
    await editor(page).press("Escape");
    await expect(editor(page)).toBeHidden();

    // Text content and layer name are unchanged; the element now has partial formatting.
    expect(await layerLabels(page)).toEqual(["Grace and peace"]);
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toBeVisible();

    // The export contains the highlight (green) and the coloured word (red) as well as the plain dark text.
    const px = await exportPixels(page);
    expect(px.green).toBeGreaterThan(300);
    expect(px.red).toBeGreaterThan(40);
    expect(px.dark).toBeGreaterThan(100);

    // It survives a reload, and the format bar reports the selection's state.
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer Grace and peace/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await openEditor(page);
    await select(page, 6, 9);
    await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await select(page, 0, 5);
    await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "false");
    await editor(page).press("Escape");
  });

  test("toggling a style off returns the text to plain; editing without changes adds no undo step", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Grace and peace");
    await openEditor(page);
    await select(page, 6, 9);
    await bar(page).getByRole("button", { name: "Bold" }).click();
    await bar(page).getByRole("button", { name: "Bold" }).click();
    await editor(page).press("Escape");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toHaveCount(0);

    // Opening and leaving the editor without changes isn't an edit.
    await openEditor(page);
    await editor(page).press("Escape");
    await page.getByRole("main", { name: "Canvas" }).focus();
    await page.keyboard.press("Control+z"); // undoes the typing of the text (the last real step), not a phantom edit
    await expect.poll(() => layerLabels(page)).toEqual(["Add a little bit of body text"]);
    await page.getByRole("main", { name: "Canvas" }).focus();
    await page.keyboard.press("Control+z");
    await expect.poll(() => layerLabels(page)).toEqual([]);
  });

  test("with no selection the bar styles the whole text; Clear formatting and undo both revert it", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Hold fast");
    await openEditor(page);
    await editor(page).press("Control+Home"); // caret only
    await bar(page).getByRole("button", { name: "Italic" }).click();
    await expect(bar(page).getByRole("button", { name: "Italic" })).toHaveAttribute("aria-pressed", "true");
    await editor(page).press("Escape");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toBeVisible();
    await page.getByRole("button", { name: "Clear partial formatting" }).click();
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toHaveCount(0);
    await page.getByRole("main", { name: "Canvas" }).focus();
    await page.keyboard.press("Control+z");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toBeVisible();
    await page.keyboard.press("Control+z");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toHaveCount(0);
    expect(await layerLabels(page)).toEqual(["Hold fast"]);
  });

  test("Ctrl+B in the editor styles the selection instead of triggering any editor shortcut", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Grace and peace");
    await openEditor(page);
    await select(page, 0, 5);
    await page.keyboard.press("Control+b");
    await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Control+b");
    await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "false");
    await editor(page).press("Escape");
  });
});

test.describe("editing behaviour", () => {
  test("typing keeps normal text-field behaviour: select all, backspace, space, ?, Enter and no canvas shortcuts", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Grace");
    await openEditor(page);
    await editor(page).press("Control+a"); // selects the text, not the canvas
    await page.keyboard.type("A ? B");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Delete");
    await expect(page.getByRole("dialog")).toHaveCount(0); // "?" was a character
    await page.keyboard.press("Enter");
    await page.keyboard.type("two");
    await page.keyboard.press("Control+Enter");
    await expect(editor(page)).toBeHidden();
    expect(await layerLabels(page)).toEqual(["A ? two"]); // "B" removed by Backspace; line break shown as a space in the label
    const h = await num(page, "Height");
    expect(h).toBeGreaterThan(60); // two lines now
  });

  test("a trailing line break is kept, and pasted text arrives as plain text", async ({ page }) => {
    await newDesign(page);
    await addText(page, "One");
    await openEditor(page);
    await editor(page).press("Control+End");
    await page.keyboard.press("Enter");
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData("text/html", "<b style='color:red'>Bold&nbsp;paste</b>");
      dt.setData("text/plain", "Two\nThree");
      document.querySelector('[aria-label="Edit text"]')!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await editor(page).press("Escape");
    expect(await layerLabels(page)).toEqual(["One Two Three"]);
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toHaveCount(0); // no formatting came along
  });

  test("a style is kept on the characters typed inside it", async ({ page }) => {
    await newDesign(page);
    await addText(page, "ab");
    await openEditor(page);
    await select(page, 0, 2);
    await bar(page).getByRole("button", { name: "Bold" }).click();
    await editor(page).press("Control+End");
    await page.keyboard.type("cd"); // typed after a bold run: continues it
    await editor(page).press("Escape");
    await openEditor(page);
    await select(page, 2, 4);
    await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await editor(page).press("Escape");
  });
});

test.describe("overflow and accuracy", () => {
  test("a text box running off the page is flagged, and the warning clears when it fits", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Grace and peace be multiplied to you");
    await expect(page.getByTestId("text-overflow")).toHaveCount(0);
    await setField(page, "Y", 1070);
    await expect(page.getByTestId("text-overflow")).toContainText("past the bottom");
    await setField(page, "Y", 200);
    await expect(page.getByTestId("text-overflow")).toHaveCount(0);
  });

  test("rich rendering matches plain rendering when nothing visibly differs", async ({ page }) => {
    await newDesign(page);
    await addText(page, "Grace and peace be multiplied to you through the knowledge of God");
    const plain = await exportPixels(page);

    // Give the whole text an explicit colour equal to the base colour: it takes the rich path but looks identical.
    await openEditor(page);
    await bar(page).getByRole("button", { name: "Underline" }).click(); // underline on…
    await bar(page).getByRole("button", { name: "Underline" }).click(); // …and off: runs remain only if differing
    await editor(page).press("Escape");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toHaveCount(0);
    const afterToggle = await exportPixels(page);
    expect(afterToggle.dark).toBe(plain.dark); // exactly the plain renderer again

    await openEditor(page);
    await select(page, 0, 0);
    await page.getByLabel("Selected text colour").fill("#181818");
    await expect(page.getByLabel("Selected text colour")).toHaveValue("#181818"); // let the first change land before the second
    await page.getByLabel("Selected text colour").fill("#171717"); // base colour of body text: looks identical, but is now a styled run
    await editor(page).press("Escape");
    await expect(page.getByRole("button", { name: "Clear partial formatting" })).toBeVisible();
    const rich = await exportPixels(page);
    const ratio = rich.dark / plain.dark;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.1);
  });
});

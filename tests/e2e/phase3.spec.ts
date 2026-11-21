import { expect, test, type Page } from "@playwright/test";

const waitSaved = (page: Page) => expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");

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

const thumbs = (page: Page) => page.getByTestId("page-thumb");
const bg = (page: Page) => page.getByTestId("page-frame").getAttribute("data-bg");

async function openRail(page: Page, name: string) {
  // The rail toggles; some panels are already open on wide viewports.
  const button = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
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

test.describe("multi-page designs", () => {
  test("add, duplicate, reorder, delete, undo and persist pages", async ({ page }) => {
    await newDesign(page);
    await expect(page.getByTestId("page-count")).toHaveText("1 page");
    await expect(page.getByRole("button", { name: "Delete page" })).toBeDisabled();
    await setBackground(page, "#111111");

    // New pages inherit the current colour, then get their own.
    await page.getByRole("button", { name: "Add page" }).click();
    await expect(page.getByTestId("page-count")).toHaveText("2 pages");
    expect(await bg(page)).toBe("#111111");
    await setBackground(page, "#222222");

    await page.getByRole("button", { name: "Add page" }).click();
    await setBackground(page, "#333333");
    await expect(thumbs(page)).toHaveCount(3);

    // Move page 3 to the left: order becomes 1, 3, 2.
    await page.getByRole("button", { name: "Move page left" }).click();
    await thumbs(page).nth(1).click();
    expect(await bg(page)).toBe("#333333");
    await thumbs(page).nth(2).click();
    expect(await bg(page)).toBe("#222222");

    // Duplicate the active page (#222222): the copy lands after it and becomes active.
    await page.getByRole("button", { name: "Duplicate page" }).click();
    await expect(thumbs(page)).toHaveCount(4);
    await expect(thumbs(page).nth(3)).toHaveAttribute("aria-current", "page");
    expect(await bg(page)).toBe("#222222");

    // Delete it again, undo brings it back.
    await page.getByRole("button", { name: "Delete page" }).click();
    await expect(thumbs(page)).toHaveCount(3);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(thumbs(page)).toHaveCount(4);

    // Previews are drawn for each page.
    await expect(page.locator("[data-testid=page-thumb] img")).toHaveCount(4, { timeout: 15_000 });

    await waitSaved(page);
    await page.reload();
    await expect(page.getByTestId("page-frame")).toBeVisible();
    await expect(page.getByTestId("page-count")).toHaveText("4 pages");
    await thumbs(page).nth(1).click();
    expect(await bg(page)).toBe("#333333");
  });

  test("duplicated pages keep their content, independently", async ({ page }) => {
    await newDesign(page);
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await page.getByRole("button", { name: "Duplicate page" }).click();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(1);

    // Deleting the rectangle on the copy leaves page 1 intact.
    await page.getByRole("main", { name: "Canvas" }).click({ position: { x: 5, y: 5 } });
    await page.getByRole("button", { name: /Select layer Rectangle/ }).click();
    await page.keyboard.press("Delete");
    await expect(page.getByTestId("layer-row")).toHaveCount(0);
    await thumbs(page).nth(0).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(1);
  });
});

test.describe("templates", () => {
  test("gallery lists starters, filters and previews a carousel", async ({ page }) => {
    await page.goto("/templates");
    await expect(page.getByTestId("starter-card")).toHaveCount(9);

    await page.getByRole("button", { name: "Carousel", exact: true }).click();
    await expect(page.getByTestId("starter-card")).toHaveCount(1);
    await page.getByRole("button", { name: "All", exact: true }).click();

    await page.getByLabel("Search templates").fill("notebook");
    await expect(page.getByTestId("starter-card")).toHaveCount(1);
    await page.getByLabel("Search templates").fill("zzzz");
    await expect(page.getByText("No templates match")).toBeVisible();
    await page.getByLabel("Search templates").fill("");

    await page.getByRole("button", { name: "Preview Teaching carousel" }).click();
    await expect(page.getByTestId("template-preview").getByRole("img")).toHaveCount(5, { timeout: 15_000 });
  });

  test("using a starter creates an editable, independent design", async ({ page }) => {
    await page.goto("/templates");
    await page.getByRole("button", { name: "Use Notebook question" }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByTestId("canvas-size")).toHaveText("1080 × 1350 px");
    await expect(page.getByLabel("Design name")).toHaveValue("Notebook question");

    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer What does it look like/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Caveat");

    // Editing the design never touches the starter: using it again gives the original text.
    await page.getByLabel("Design name").fill("My edit");
    await page.getByLabel("Design name").press("Enter");
    await waitSaved(page);
    await page.goto("/templates");
    await page.getByRole("button", { name: "Use Notebook question" }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByLabel("Design name")).toHaveValue("Notebook question");
  });

  test("a carousel starter becomes a five-page carousel design", async ({ page }) => {
    await page.goto("/templates");
    await page.getByRole("button", { name: "Use Teaching carousel" }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByTestId("page-count")).toHaveText("5 pages");
    await page.goto("/");
    await expect(page.getByTestId("project-card")).toContainText("Carousel");
  });

  test("save as template, then start a new design from it", async ({ page }) => {
    await newDesign(page);
    await setBackground(page, "#445566");
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await page.getByRole("button", { name: "Save as template" }).click();
    await page.getByLabel("Template name").fill("Teal layout");
    await page.getByRole("button", { name: "Save template" }).click();
    await expect(page.getByText("Saved “Teal layout” as a template.")).toBeVisible();

    // The open design is still a design, and still editable.
    await expect(page.getByLabel("Design name")).toHaveValue("Untitled design");

    await page.goto("/templates");
    const card = page.getByTestId("project-card");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Teal layout");
    await expect(card).toContainText("Template");

    await page.getByRole("button", { name: "Actions for Teal layout" }).click();
    await page.getByRole("menuitem", { name: "Use as new design" }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByLabel("Design name")).toHaveValue("Teal layout");
    expect(await bg(page)).toBe("#445566");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(1);

    // Dashboard filter finds the template and both designs.
    await page.goto("/");
    await page.getByRole("tab", { name: "Templates" }).click();
    await expect(page.getByTestId("project-card")).toHaveCount(1);
  });

  test("editor panel adds same-size templates as pages, undoably", async ({ page }) => {
    await newDesign(page); // 1080 × 1080
    await openRail(page, "Templates");
    const panel = page.getByRole("complementary", { name: "Templates" });
    await expect(panel.getByRole("button", { name: /Add Announcement/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: /Add Bible verse/ })).toBeVisible();
    // Portrait templates don't fit a square canvas.
    await expect(panel.getByRole("button", { name: /Add Notebook question/ })).toHaveCount(0);

    await panel.getByRole("button", { name: /Add Announcement/ }).click();
    await expect(page.getByTestId("page-count")).toHaveText("2 pages");
    await expect(thumbs(page).nth(1)).toHaveAttribute("aria-current", "page");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: "Select layer BIG NEWS THIS SUNDAY" })).toBeVisible();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByTestId("page-count")).toHaveText("1 page");
  });
});

test.describe("brand kit", () => {
  test("colours persist, reject duplicates and apply in the editor", async ({ page }) => {
    await page.goto("/brand");
    await expect(page.getByText("No colours yet.")).toBeVisible();

    await page.getByLabel("New colour hex").fill("#1f3a8a");
    await page.getByLabel("New colour name").fill("Deep blue");
    await page.getByRole("button", { name: "Add colour" }).click();
    await expect(page.getByTestId("brand-color")).toHaveCount(1);
    await expect(page.getByText("Already in your palette.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add colour" })).toBeDisabled();

    await expect(page.getByTestId("brand-save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await expect(page.getByTestId("brand-color")).toHaveCount(1);
    await expect(page.getByLabel("Name of Deep blue")).toHaveValue("Deep blue");

    // In the editor: nothing selected → page background.
    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await openRail(page, "Brand Kits");
    await page.getByRole("button", { name: "Apply Deep blue" }).click();
    await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#1f3a8a");

    // With a shape selected → its fill, via the panel and via the swatch beside the Fill field.
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await openRail(page, "Brand Kits");
    await page.getByRole("button", { name: "Apply Deep blue" }).click();
    await expect(page.getByLabel("Fill hex")).toHaveValue("#1f3a8a");
    await page.getByLabel("Fill hex").fill("#000000");
    await page.getByLabel("Fill hex").press("Enter");
    await page.getByRole("button", { name: "Use brand colour Deep blue for Fill" }).click();
    await expect(page.getByLabel("Fill hex")).toHaveValue("#1f3a8a");
  });

  test("removing a colour removes its swatches", async ({ page }) => {
    await page.goto("/brand");
    await page.getByLabel("New colour hex").fill("#aa0000");
    await page.getByRole("button", { name: "Add colour" }).click();
    await page.getByRole("button", { name: "Remove Colour 1" }).click();
    await expect(page.getByText("No colours yet.")).toBeVisible();
  });

  test("text styles can be edited, added to the canvas and applied to selected text", async ({ page }) => {
    await page.goto("/brand");
    const heading = page.getByTestId("brand-text-style").first();
    await heading.getByLabel("Font for Heading").selectOption("Playfair Display");
    const size = heading.getByLabel("Size of Heading", { exact: true });
    await size.fill("120");
    await size.press("Enter");
    await expect(page.getByTestId("brand-save-status")).toHaveAttribute("data-status", "saved");

    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await openRail(page, "Brand Kits");
    await page.getByRole("button", { name: "Add Heading text" }).click();
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Playfair Display");
    await expect(page.getByLabel("Font size")).toHaveValue("120");

    // Apply a different style to the same text.
    await page.getByRole("button", { name: "Apply Body to selected text" }).click();
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Inter");
    await expect(page.getByLabel("Font size")).toHaveValue("36");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Playfair Display");
  });

  test("logos are uploaded, kept in the kit and placed from the editor", async ({ page }) => {
    await page.goto("/brand");
    await expect(page.getByText("No logos yet.")).toBeVisible();
    const png = await makePng(page, 200, 100, "#ff0000");
    await page.getByTestId("upload-input").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
    await expect(page.getByTestId("brand-logos").getByRole("listitem")).toHaveCount(1);
    await expect(page.getByTestId("brand-save-status")).toHaveAttribute("data-status", "saved");

    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await openRail(page, "Brand Kits");
    await page.getByRole("button", { name: "Add logo logo" }).click();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(1);
  });

  test("an unreadable saved kit is reported, not silently replaced", async ({ page }) => {
    await page.goto("/brand");
    await expect(page.getByLabel("Brand Kit name")).toBeVisible();
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("barnabas-studio");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction("brandKits", "readwrite");
            tx.objectStore("brandKits").put({ id: "default", doc: { broken: true } });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "Couldn’t open the Brand Kit" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  });
});

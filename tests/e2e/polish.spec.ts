import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.setTimeout(90_000);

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
async function toScreen(page: Page, x: number, y: number) {
  const b = (await page.getByTestId("page-frame").boundingBox())!;
  const z = b.width / 1080;
  return { x: b.x + x * z, y: b.y + y * z, z };
}
const focusCanvas = (page: Page) => page.getByRole("main", { name: "Canvas" }).focus();
const stage = (page: Page) => page.locator("[data-guides]").first();
const zoomText = (page: Page) => page.getByTestId("zoom-label");

test.describe("canvas feedback", () => {
  test("hovering an unselected element outlines it, selected ones don't, and leaving clears it", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("Escape");
    const c = await toScreen(page, 540, 540);
    const empty = await toScreen(page, 40, 40);

    await page.mouse.move(empty.x, empty.y);
    await expect(stage(page)).not.toHaveAttribute("data-hover", /.+/);
    await page.mouse.move(c.x, c.y);
    await expect(stage(page)).toHaveAttribute("data-hover", /.+/);
    await expect.poll(() => stage(page).evaluate((el) => (el as HTMLElement).style.cursor)).toBe("move");
    await page.mouse.move(empty.x, empty.y);
    await expect(stage(page)).not.toHaveAttribute("data-hover", /.+/);

    // Selected elements already show handles, so no extra outline.
    await page.mouse.click(c.x, c.y);
    await page.mouse.move(empty.x, empty.y);
    await page.mouse.move(c.x, c.y);
    await expect(stage(page)).not.toHaveAttribute("data-hover", /.+/);
  });

  test("locked elements show a not-allowed cursor", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByRole("button", { name: "Lock", exact: true }).click();
    await focusCanvas(page);
    await page.keyboard.press("Escape");
    const c = await toScreen(page, 540, 540);
    await page.mouse.move(c.x, c.y);
    await expect.poll(() => stage(page).evaluate((el) => (el as HTMLElement).style.cursor)).toBe("not-allowed");
  });

  test("dragging files or panel items over the page shows a drop indicator that goes away on leave and drop", async ({ page }) => {
    await newDesign(page);
    const fire = (type: string) =>
      page.evaluate((type) => {
        const dt = new DataTransfer();
        dt.items.add(new File(["x"], "x.png", { type: "image/png" }));
        document.querySelector("main[aria-label=Canvas] canvas")!.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, type);
    await expect(page.getByTestId("drop-indicator")).toHaveCount(0);
    await fire("dragenter");
    await expect(page.getByTestId("drop-indicator")).toBeVisible();
    await fire("dragleave");
    await expect(page.getByTestId("drop-indicator")).toHaveCount(0);
    await fire("dragenter");
    await expect(page.getByTestId("drop-indicator")).toBeVisible();
    await fire("drop");
    await expect(page.getByTestId("drop-indicator")).toHaveCount(0);
  });

  test("page thumbnails show a placeholder until they are drawn", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Add page" }).click();
    await expect(page.locator("[data-testid=page-thumb] img")).toHaveCount(2, { timeout: 20_000 });
  });
});

test.describe("history and save feedback", () => {
  test("undo and redo are announced quietly, with a one-click way back", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("Control+z");
    const toast = page.getByText("Undone", { exact: true });
    await expect(toast).toBeVisible();
    await page.getByRole("button", { name: "Put back" }).click(); // the toast's one-click way back
    await expect(page.getByText("Redone", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Take back" })).toBeVisible();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(1);
  });

  test("ordinary edits don't trigger undo/redo toasts", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await focusCanvas(page);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(400);
    await expect(page.getByText(/^(Undone|Redone)$/)).toHaveCount(0);
  });

  test("a failed autosave is reported with a way to retry, and clears when saving works again", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    // Make writes to the projects store fail, as if browser storage were full.
    await page.evaluate(() => {
      const w = window as unknown as { __origPut?: typeof IDBObjectStore.prototype.put };
      w.__origPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
        if (this.name === "projects") throw new DOMException("quota", "QuotaExceededError");
        return w.__origPut!.apply(this, args);
      };
    });
    await page.getByLabel("X", { exact: true }).fill("111");
    await page.getByLabel("X", { exact: true }).press("Enter");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "error", { timeout: 10_000 });
    const toast = page.getByText("Couldn’t save your changes");
    await expect(toast).toBeVisible();
    await expect(page.getByText("Your edits are still on screen.")).toBeVisible();

    await page.evaluate(() => {
      const w = window as unknown as { __origPut: typeof IDBObjectStore.prototype.put };
      IDBObjectStore.prototype.put = w.__origPut;
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await expect(page.getByText("Saved again.")).toBeVisible();
    await expect(toast).toHaveCount(0);
    // The data really reached storage.
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer Rectangle/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("111");
  });
});

test.describe("zoom", () => {
  test("Ctrl+1, Ctrl+= and Ctrl+- zoom by preset steps, Ctrl+0 fits, and the percentage is a button to 100%", async ({ page }) => {
    await newDesign(page);
    await focusCanvas(page);
    await page.keyboard.press("Control+1");
    await expect(zoomText(page)).toHaveText("100%");
    await page.keyboard.press("Control+=");
    await expect(zoomText(page)).toHaveText("125%");
    await page.keyboard.press("Control+-");
    await page.keyboard.press("Control+-");
    await expect(zoomText(page)).toHaveText("75%");
    await page.keyboard.press("Control+0");
    await expect(page.getByRole("button", { name: "Fit to screen" })).toHaveAttribute("aria-pressed", "true");
    await zoomText(page).click();
    await expect(zoomText(page)).toHaveText("100%");
  });

  test("snapping and coordinates stay right after zooming with the keyboard", async ({ page }) => {
    await newDesign(page);
    await addRect(page);
    await page.getByLabel("X", { exact: true }).fill("366");
    await page.getByLabel("X", { exact: true }).press("Enter");
    await focusCanvas(page);
    await page.keyboard.press("Control+0");
    await page.keyboard.press("Control+=");
    const start = await toScreen(page, 366 + 162, 540);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 3 * start.z, start.y, { steps: 3 });
    await page.mouse.move(start.x + 11 * start.z, start.y, { steps: 3 });
    expect(await stage(page).getAttribute("data-guides")).toContain("v:540");
    await page.mouse.up();
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("378");
  });
});

test.describe("tooltips and shortcut help", () => {
  test("tooltips appear on hover and on keyboard focus, and name the shortcut", async ({ page }) => {
    await newDesign(page);
    await addRect(page); // gives Undo something to do, so it is an enabled button
    await page.getByRole("button", { name: "Undo" }).hover();
    await expect(page.getByText("Undo (Ctrl+Z)")).toBeVisible();
    await page.mouse.move(5, 300);

    // Tab from the design name until the Fit button has focus; its tooltip must show without a mouse.
    await page.getByLabel("Design name").focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      if ((await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Fit to screen") break;
    }
    await expect(page.getByText("Fit to screen (Ctrl+0)")).toBeVisible();
  });

  test("the shortcuts reference lists the zoom commands", async ({ page }) => {
    await newDesign(page);
    await focusCanvas(page);
    await page.keyboard.press("Shift+?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toContainText("Zoom to 100%");
    await expect(dialog).toContainText("Ctrl+=");
  });
});

test.describe("documents from earlier versions", () => {
  test("a Phase 2 design opens, renders, edits and saves; its deleted image shows a placeholder", async ({ page }) => {
    const doc = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "fixtures", "legacy-phase2-project.json"), "utf8"));
    await page.goto("/");
    await expect(page.getByText("No designs yet")).toBeVisible(); // the database exists once the list has loaded
    await page.evaluate(
      (doc) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("barnabas-studio");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction("projects", "readwrite");
            tx.objectStore("projects").put({ id: doc.id, name: doc.name, kind: doc.kind, updatedAt: doc.updatedAt, createdAt: doc.createdAt, width: doc.width, height: doc.height, pageCount: doc.pages.length, doc });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
      doc,
    );
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.reload();
    await expect(page.getByTestId("project-card").filter({ hasText: "Legacy Phase 2 design" })).toBeVisible();
    await page.getByRole("link", { name: "Open Legacy Phase 2 design" }).click();
    await expect(page.getByTestId("page-frame")).toBeVisible();
    await expect(page.getByLabel("Design name")).toHaveValue("Legacy Phase 2 design");
    await expect(page.getByTestId("page-count")).toHaveText("2 pages");
    await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#f4efe6");

    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(5);
    await expect(page.getByTestId("layer-group-icon")).toHaveCount(0);

    // Select the shadowed heading: its fields come from the old document.
    await page.getByRole("button", { name: /Select layer Grace and peace/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Playfair Display");
    expect(await page.getByLabel("Font size").inputValue()).toBe("96");
    await expect(page.getByTestId("text-overflow")).toHaveCount(0);

    // Edit and persist, then reopen.
    await page.getByLabel("X", { exact: true }).fill("150");
    await page.getByLabel("X", { exact: true }).press("Enter");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer Grace and peace/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("150");

    // The image whose upload no longer exists is kept as a layer (drawn as a placeholder), not dropped.
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: /Select layer Photo/ })).toBeVisible();

    // The second page opens too, and export works for the whole legacy design.
    await page.getByRole("button", { name: "Page 2" }).click();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: /Select layer Second page/ })).toBeVisible();
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.png$/);
    expect(errors).toEqual([]);
  });
});

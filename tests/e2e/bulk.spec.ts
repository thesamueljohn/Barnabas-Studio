import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import fs from "node:fs";

async function openRail(page: Page, name: string) {
  const button = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
}

async function addVariable(page: Page, name: string) {
  await openRail(page, "Bulk Create");
  await page.getByLabel("Variable name").fill(name);
  await page.getByRole("button", { name: `Add {{${name}}} as text` }).click();
}

/** A square design with {{quote}} and {{author}}, then a bulk job opened from it. */
async function startJob(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
  await addVariable(page, "quote");
  await addVariable(page, "author");
  await expect(page.getByTestId("panel-variables").getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Create bulk job from this design" }).click();
  await page.waitForURL(/\/bulk\/.+/);
  await expect(page.getByTestId("variables")).toBeVisible();
}

const LONG = "word ".repeat(150).trim();
const CSV = `quote,author\nGrace and peace,Paul\n${LONG},Long One\nShort,`;

async function importCsv(page: Page, csv = CSV) {
  await page.getByLabel("Paste data").fill(csv);
  await page.getByRole("button", { name: "Import pasted data" }).click();
  await expect(page.getByTestId("data-summary")).toContainText("3 rows");
}

test.describe("bulk generation", () => {
  test("variables, import, mapping, warnings, editing, skipping and ZIP export", async ({ page }) => {
    await startJob(page);
    await expect(page.getByTestId("variables")).toContainText("{{quote}}");
    await expect(page.getByTestId("variables")).toContainText("{{author}}");

    await importCsv(page);
    // Columns auto-mapped by name.
    await expect(page.getByLabel("Column for quote")).toHaveValue("quote");
    await expect(page.getByLabel("Column for author")).toHaveValue("author");

    // Previews are drawn, the long quote and the blank author are flagged.
    const cards = page.getByTestId("variation-card");
    await expect(cards).toHaveCount(3);
    await expect(cards.locator("img")).toHaveCount(3, { timeout: 20_000 });
    await expect(page.getByTestId("preview-summary")).toContainText("need attention");
    await expect(cards.nth(1).locator("[data-testid=badge-serious], [data-testid=badge-hint]").first()).toBeVisible();
    await expect(cards.nth(2).getByTestId("badge-empty")).toBeVisible();
    await expect(cards.nth(0).getByTestId("badge-empty")).toHaveCount(0);

    // Edit variation 3 (fill the blank author).
    await page.getByRole("button", { name: "Open variation 3" }).click();
    await page.getByLabel("Value of author").fill("Edited Author");
    await page.getByLabel("Value of author").blur();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(cards.nth(2)).toContainText("Edited");
    await expect(cards.nth(2).getByTestId("badge-empty")).toHaveCount(0);

    // Skip variation 2 → only 2 export.
    await page.getByRole("button", { name: "Skip variation 2" }).click();
    await expect(page.getByTestId("export-summary")).toContainText("2 of 3");

    // Name files after the author column, then export.
    await page.getByLabel("File name column").selectOption("author");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Export \d+ designs?$/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    const zip = await JSZip.loadAsync(fs.readFileSync((await download.path())!));
    const files = Object.keys(zip.files).filter((f) => !f.endsWith("/")).map((f) => f.split("/").slice(1).join("/")).sort();
    expect(files).toEqual(["001 Paul.png", "003 Edited Author.png"].sort());
    const png = await zip.file(Object.keys(zip.files).find((f) => f.endsWith("001 Paul.png"))!)!.async("nodebuffer");
    expect(png.readUInt32BE(16)).toBe(1080);
    await expect(page.getByTestId("export-result")).toContainText("2 designs");
  });

  test("the job survives a reload, including data, edits and skips", async ({ page }) => {
    await startJob(page);
    await importCsv(page);
    await page.getByRole("button", { name: "Open variation 1" }).click();
    await page.getByLabel("Value of quote").fill("Changed");
    await page.getByLabel("Value of quote").blur();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Skip variation 3" }).click();
    await expect(page.getByTestId("bulk-save-status")).toHaveAttribute("data-status", "saved");

    await page.reload();
    await expect(page.getByTestId("data-summary")).toContainText("3 rows");
    const cards = page.getByTestId("variation-card");
    await expect(cards.nth(0)).toContainText("Edited");
    await expect(cards.nth(0)).toContainText("Changed");
    await expect(cards.nth(2)).toContainText("Skipped");

    // Listed on /bulk, and deletable.
    await page.goto("/bulk");
    await expect(page.getByTestId("bulk-job-row")).toHaveCount(1);
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: /^Delete / }).click();
    await expect(page.getByText("No bulk jobs yet")).toBeVisible();
  });

  test("bad data is explained, JSON works, and unmapped variables are called out", async ({ page }) => {
    await startJob(page);
    await page.getByLabel("Paste data").fill("quote,author");
    await page.getByRole("button", { name: "Import pasted data" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No data rows" })).toBeVisible();

    await page.getByLabel("Paste data").fill('[{"quote":"From JSON","who":"Ann"},{"quote":"Two","who":"Bob"}]');
    await page.getByRole("button", { name: "Import pasted data" }).click();
    await expect(page.getByTestId("data-summary")).toContainText("2 rows");
    // "author" has no column named like it.
    await expect(page.getByLabel("Column for author")).toHaveValue("");
    await expect(page.getByTestId("unmapped-warning")).toContainText("{{author}}");
    await page.getByLabel("Column for author").selectOption("who");
    await expect(page.getByTestId("unmapped-warning")).toHaveCount(0);
    await expect(page.getByTestId("variation-card").first()).toContainText("From JSON");
  });

  test("a design with no variables explains how to add them", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    const id = page.url().split("/").pop()!;
    await page.goto("/bulk");
    await page.getByRole("button", { name: "New bulk job" }).click();
    await page.getByRole("button", { name: "Create bulk job" }).click();
    await page.waitForURL(/\/bulk\/.+/);
    await expect(page.getByTestId("no-variables")).toContainText("{{quote}}");
    await expect(page.getByLabel("Paste data")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Edit the template" })).toHaveAttribute("href", `/design/${id}`);
  });

  test("carousel batches export a folder of pages per row", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await addVariable(page, "title");
    await page.getByRole("button", { name: "Add page" }).click();
    await addVariable(page, "body");
    await page.getByRole("button", { name: "Create bulk job from this design" }).click();
    await page.waitForURL(/\/bulk\/.+/);

    await page.getByLabel("Paste data").fill("title,body\nOne,First\nTwo,Second");
    await page.getByRole("button", { name: "Import pasted data" }).click();
    await expect(page.getByTestId("variation-card").first()).toContainText("2 pages");
    await expect(page.getByTestId("export-summary")).toContainText("2 pages each (4 images)");

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Export \d+ designs?$/ }).click()]);
    const zip = await JSZip.loadAsync(fs.readFileSync((await download.path())!));
    const files = Object.keys(zip.files).filter((f) => !f.endsWith("/")).map((f) => f.split("/").slice(1).join("/")).sort();
    expect(files).toEqual(["001/page-01.png", "001/page-02.png", "002/page-01.png", "002/page-02.png"]);
  });

  test("a deleted template is reported", async ({ page }) => {
    await startJob(page);
    const jobUrl = page.url();
    await page.goto("/");
    await page.getByRole("button", { name: /Actions for Untitled design/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByTestId("project-card")).toHaveCount(0);
    await page.goto(jobUrl);
    await expect(page.getByRole("alert").filter({ hasText: "The template design is gone" })).toBeVisible();
  });
});

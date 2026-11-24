import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** WCAG 2.x A/AA automated checks. Automated rules catch only part of accessibility; see README. */
async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(summary, `${label} violations`).toEqual([]);
}

test("dashboard, templates and brand pages", async ({ page }) => {
  test.setTimeout(120_000); // the first pages compile on demand against a dev server
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Barnabas Studio" })).toBeVisible();
  await audit(page, "dashboard");
  await page.goto("/templates");
  await expect(page.getByTestId("starter-card").first().locator("img")).toBeVisible({ timeout: 20_000 });
  await audit(page, "templates");
  await page.goto("/brand");
  await expect(page.getByLabel("Brand Kit name")).toBeVisible();
  await audit(page, "brand");
  await page.goto("/bulk");
  await expect(page.getByText("No bulk jobs yet")).toBeVisible();
  await audit(page, "bulk list");
});

test("editor, dialogs and bulk job", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/templates");
  await page.getByRole("button", { name: "Use Teaching carousel" }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
  await expect(page.locator("[data-testid=page-thumb] img")).toHaveCount(5, { timeout: 20_000 });
  await audit(page, "editor");
  await page.getByRole("tab", { name: "Layers" }).click();
  await audit(page, "editor layers");

  for (const rail of ["Templates", "Elements", "Text", "Uploads", "Backgrounds", "Brand Kits", "Bulk Create"]) {
    const b = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: rail });
    if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
    await audit(page, `editor panel ${rail}`);
  }

  await page.getByRole("button", { name: "Save as template" }).click();
  await audit(page, "save template dialog");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Export" }).click();
  await audit(page, "export dialog");

  // Bulk job with data, previews and the edit dialog open.
  await page.keyboard.press("Escape");
  await page.getByLabel("Variable name").fill("quote");
  await page.getByRole("button", { name: /Add \{\{quote\}\} as text/ }).click();
  await page.getByRole("button", { name: "Create bulk job from this design" }).click();
  await page.waitForURL(/\/bulk\/.+/);
  await page.getByLabel("Paste data").fill("quote\nOne\nTwo");
  await page.getByRole("button", { name: "Import pasted data" }).click();
  await expect(page.getByTestId("variation-card").nth(1).locator("img")).toBeVisible({ timeout: 20_000 });
  await audit(page, "bulk job");
  await page.getByRole("button", { name: "Open variation 1" }).click();
  await expect(page.getByTestId("variation-preview").locator("img").first()).toBeVisible({ timeout: 20_000 });
  await audit(page, "variation dialog");
});

test("settings pages: desktop app and storage (with the Advanced Google section open)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/settings/app");
  await expect(page.getByTestId("install-card")).toBeVisible();
  await audit(page, "settings desktop app");
  await page.goto("/settings/storage");
  await expect(page.getByTestId("drive-card")).toBeVisible();
  const advanced = page.getByTestId("drive-advanced");
  if ((await advanced.getAttribute("open")) === null) await advanced.locator("summary").click();
  await audit(page, "settings storage");
});

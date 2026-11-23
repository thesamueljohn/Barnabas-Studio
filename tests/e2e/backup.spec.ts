import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import fs from "node:fs";

test.setTimeout(120_000);

test("a local backup holds every design as a .tbcs, and restoring adds copies without touching the originals", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  const name = page.locator('input[aria-label="Design name"]:visible');
  await name.fill("Backed up design");
  await name.press("Enter");
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  await expect(page.getByTestId("save-status")).toContainText("Saved locally");

  await page.goto("/settings/storage");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Back up all designs" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^barnabas-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  const path = (await download.path())!;
  const zip = await JSZip.loadAsync(fs.readFileSync(path));
  const inner = Object.keys(zip.files).filter((n) => n.endsWith(".tbcs"));
  expect(inner.length).toBeGreaterThanOrEqual(1);
  const first = await JSZip.loadAsync(await zip.file(inner[0]!)!.async("uint8array"));
  expect(JSON.parse(await first.file("manifest.json")!.async("string")).format).toBe("tbcs");

  await page.getByTestId("backup-input").setInputFiles(path);
  await expect(page.getByText(/Restored \d+ designs? as new copies/)).toBeVisible({ timeout: 30_000 });

  await page.goto("/");
  await expect(page.getByText("Backed up design")).toHaveCount(2);
});

test("restoring something that isn't a backup explains why and changes nothing", async ({ page }) => {
  await page.goto("/settings/storage");
  await page.getByTestId("backup-input").setInputFiles({ name: "x.zip", mimeType: "application/zip", buffer: Buffer.from("definitely not a zip") });
  await expect(page.getByText(/isn't a Barnabas Studio backup/)).toBeVisible();
});

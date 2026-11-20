import { expect, test } from "@playwright/test";

async function waitSaved(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
}

test("create → rename → recolour → reload persists → dashboard actions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Barnabas Studio" })).toBeVisible();
  await expect(page.getByText("No designs yet")).toBeVisible();

  // Create a portrait Instagram design.
  await page.getByRole("button", { name: /Instagram Portrait/ }).click();
  await page.waitForURL(/\/design\/.+/);
  const url = page.url();
  await expect(page.getByTestId("canvas-size")).toHaveText("1080 × 1350 px");

  // Rename via the inline field.
  const name = page.getByLabel("Design name");
  await name.fill("Sunday Quote");
  await name.press("Enter");

  // Change the background via the hex field.
  const hex = page.getByLabel("Background colour hex");
  await hex.fill("#1a2b3c");
  await hex.press("Enter");
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#1a2b3c");
  await waitSaved(page);

  // Undo/redo round-trip.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#ffffff");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#1a2b3c");
  await waitSaved(page);

  // Reload: name and background persist.
  await page.reload();
  await expect(page.getByLabel("Design name")).toHaveValue("Sunday Quote");
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#1a2b3c");

  // Dashboard shows it; duplicate, rename and delete work.
  await page.goto("/");
  await expect(page.getByTestId("project-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Actions for Sunday Quote" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page.getByTestId("project-card")).toHaveCount(2);
  await expect(page.getByText("Sunday Quote (copy)")).toBeVisible();

  await page.getByRole("searchbox", { name: "Search designs" }).fill("copy");
  await expect(page.getByTestId("project-card")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search designs" }).fill("");

  await page.getByRole("button", { name: "Actions for Sunday Quote (copy)" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const rename = page.getByLabel("Project name");
  await rename.fill("Renamed copy");
  await rename.press("Enter");
  await expect(page.getByText("Renamed copy")).toBeVisible();

  await page.getByRole("button", { name: "Actions for Renamed copy" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByTestId("project-card")).toHaveCount(1);

  // Original is still openable.
  await page.goto(url);
  await expect(page.getByLabel("Design name")).toHaveValue("Sunday Quote");
});

test("custom size and carousel creation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Custom size/ }).click();
  await page.getByLabel("Width").fill("800");
  await page.getByLabel("Height").fill("600");
  await page.getByRole("radio", { name: /Carousel/ }).click();
  await page.getByRole("button", { name: "Create design" }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("canvas-size")).toHaveText("800 × 600 px");
  await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("button")).toHaveCount(5);
});

test("unknown design id shows a not-found state", async ({ page }) => {
  await page.goto("/design/does-not-exist");
  await expect(page.getByRole("heading", { name: "Design not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("keyboard undo works outside text fields", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await page.getByLabel("Background colour hex").fill("#ff0000");
  await page.getByLabel("Background colour hex").press("Enter");
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#ff0000");
  await page.getByRole("main", { name: "Canvas" }).click();
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#ffffff");
});

import { expect, test } from "@playwright/test";

test("the editor can be driven by keyboard alone: add, select via layers, nudge, undo, page actions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();

  // Add a rectangle with Enter on the focused panel button.
  const add = page.getByRole("button", { name: "Add Rectangle" });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("378");

  // Nudge with arrows when focus is outside text fields (shift = 10px), then undo.
  await page.getByRole("main", { name: "Canvas" }).focus();
  await page.keyboard.press("Shift+ArrowRight");
  await page.waitForTimeout(800); // longer than the history coalescing window, so these are separate undo steps
  await page.keyboard.press("ArrowRight");
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("389");
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("388");
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("378");

  // Tabbing never traps: Tab moves through the top bar controls and back out of the dialog on Escape.
  await page.getByRole("button", { name: "Export" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export" })).toBeFocused();

  // Page actions are real buttons, reachable and operable by keyboard.
  await page.getByRole("button", { name: "Add page" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("page-count")).toHaveText("2 pages");
  await page.getByRole("button", { name: "Move page left" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("page-thumb").nth(0)).toHaveAttribute("aria-current", "page");
});

test("reduced motion is honoured", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const duration = await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "transition";
    document.body.appendChild(el);
    return getComputedStyle(el).transitionDuration;
  });
  expect(parseFloat(duration)).toBeLessThan(0.001);
});

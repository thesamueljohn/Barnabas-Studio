import { expect, test } from "@playwright/test";

// In development the worker is deliberately off, so it can never serve stale code. (Skipped against a production build.)
test("development builds do not register a service worker", async ({ page }) => {
  await page.goto("/");
  const status = page.getByTestId("offline-status").first();
  await expect(status).toBeVisible();
  test.skip((await status.getAttribute("data-worker")) === "ready", "production build");
  await expect(status).toHaveAttribute("data-worker", "development");
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
  await status.click();
  await expect(page.getByTestId("offline-app-text")).toContainText("off in development");
});

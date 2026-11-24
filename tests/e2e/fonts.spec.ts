import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.setTimeout(120_000);

// Google is never contacted in tests: both hosts are answered locally with a real (bundled) woff2 file.
const WOFF2 = fs.readFileSync(path.join(process.cwd(), "src/lib/fonts/files/inter/inter-latin-wght-normal.woff2"));
const CORS = { "access-control-allow-origin": "*" };
const cssFor = (family: string) =>
  [400, 700].map((w) => `/* latin */\n@font-face {\n  font-family: '${family}';\n  font-style: normal;\n  font-weight: ${w};\n  font-display: swap;\n  src: url(https://fonts.gstatic.com/s/test/${w}.woff2) format('woff2');\n  unicode-range: U+0000-00FF;\n}\n`).join("");

async function mockGoogle(page: Page, opts: { failCss?: boolean } = {}) {
  const seen: string[] = [];
  await page.route("https://fonts.googleapis.com/**", (route) => {
    seen.push(route.request().url());
    if (opts.failCss) return route.abort("failed");
    const family = decodeURIComponent(new URL(route.request().url()).searchParams.get("family") ?? "Roboto").split(":")[0]!;
    return route.fulfill({ status: 200, contentType: "text/css", headers: CORS, body: cssFor(family) });
  });
  await page.route("https://fonts.gstatic.com/**", (route) => {
    seen.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "font/woff2", headers: CORS, body: WOFF2 });
  });
  return seen;
}

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}

async function openLibrary(page: Page) {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search commands" }).fill("font library");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("font-library")).toBeVisible();
}

const row = (page: Page, family: string) => page.getByTestId("font-library").locator(`[data-testid="font-row"][data-family="${family}"]`);

test.describe("Google Fonts library", () => {
  test("browsing makes no network requests; installing explains what is contacted, then persists", async ({ page }) => {
    const seen = await mockGoogle(page);
    await newDesign(page);
    await openLibrary(page);
    await expect(page.getByTestId("font-privacy-note")).toContainText("fonts.googleapis.com");
    await expect(page.getByTestId("font-privacy-note")).toContainText("IP address");
    await page.getByLabel("Search fonts").fill("roboto");
    await expect(row(page, "Roboto")).toBeVisible();
    await expect(row(page, "Open Sans")).toHaveCount(0);
    expect(seen).toEqual([]); // nothing sent until the user installs

    await page.getByRole("button", { name: "Install Roboto", exact: true }).click();
    await expect(row(page, "Roboto")).toContainText("Installed");
    expect(seen.some((u) => u.startsWith("https://fonts.googleapis.com/css2?family=Roboto"))).toBe(true);
    await page.keyboard.press("Escape");

    // It shows up in the font picker and can be applied to text.
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    await page.getByLabel("Font", { exact: true }).selectOption("Roboto");
    await expect(page.getByLabel("Font", { exact: true })).toHaveValue("Roboto");
    const registered = await page.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "Roboto").map((f) => `${f.weight}`).sort());
    expect(registered).toEqual(["400", "700"]);

    // Still there after a reload, restored from this device with no further Google requests.
    // (The dev server has no service worker, so a true offline reload is covered by the production offline e2e.)
    await page.waitForTimeout(1200);
    const requestsBefore = seen.length;
    await page.reload();
    await expect(page.getByTestId("page-frame")).toBeVisible();
    await expect(page.getByTestId("missing-fonts")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "Roboto").length)).toBe(2);
    expect(seen.length).toBe(requestsBefore);
  });

  test("a failed or offline install is reported and nothing half-installed remains", async ({ page, context }) => {
    await mockGoogle(page, { failCss: true });
    await page.goto("/settings/fonts");
    await page.getByRole("button", { name: "Browse Google Fonts" }).click();
    await page.getByRole("button", { name: "Install Lato" }).click();
    await expect(page.getByText(/Couldn't reach Google Fonts/)).toBeVisible();
    await expect(row(page, "Lato")).not.toContainText("Installed");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("no-fonts")).toBeVisible();

    await page.getByRole("button", { name: "Browse Google Fonts" }).click();
    await context.setOffline(true);
    await expect(page.getByTestId("font-offline")).toBeVisible();
    await expect(page.getByRole("button", { name: "Install Lato" })).toBeDisabled();
    await context.setOffline(false);
  });

  test("Settings → Fonts lists installed families and removes them", async ({ page }) => {
    await mockGoogle(page);
    await page.goto("/settings/fonts");
    await page.getByRole("button", { name: "Browse Google Fonts" }).click();
    await page.getByLabel("Search fonts").fill("lato");
    await page.getByRole("button", { name: "Install Lato" }).click();
    await expect(row(page, "Lato")).toContainText("Installed");
    await page.keyboard.press("Escape");
    const item = page.getByTestId("installed-fonts").locator('[data-family="Lato"]');
    await expect(item).toContainText("Google Fonts");
    await expect(item.getByRole("link", { name: "Licence" })).toHaveAttribute("href", "https://fonts.google.com/specimen/Lato");
    await item.getByRole("button", { name: "Remove Lato" }).click();
    await expect(page.getByTestId("no-fonts")).toBeVisible();
  });

  test("a design using a font that isn't installed shows a warning and can install it", async ({ page }) => {
    await mockGoogle(page);
    await newDesign(page);
    await openLibrary(page);
    await page.getByLabel("Search fonts").fill("roboto");
    await page.getByRole("button", { name: "Install Roboto", exact: true }).click();
    await expect(row(page, "Roboto")).toContainText("Installed");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    await page.getByLabel("Font", { exact: true }).selectOption("Roboto");
    await page.waitForTimeout(1200);
    const editorUrl = page.url();

    // Simulate opening the design on a device without the font.
    await page.goto("/settings/fonts");
    await page.getByRole("button", { name: "Remove Roboto" }).click();
    await expect(page.getByTestId("no-fonts")).toBeVisible();
    await page.goto(editorUrl);
    const banner = page.getByTestId("missing-fonts");
    await expect(banner).toContainText("Roboto");
    await banner.getByRole("button", { name: "Install Roboto", exact: true }).click();
    await expect(banner).toHaveCount(0);
  });

  test("an unknown font gets guidance to upload it, and the warning can be dismissed", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    // Rewrite the saved document so the text uses a font nobody has.
    await page.waitForTimeout(1200);
    const url = page.url();
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open("barnabas-studio");
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const tx = db.transaction("projects", "readwrite");
      const store = tx.objectStore("projects");
      const all = await new Promise<{ doc: { pages: { elements: { type: string; fontFamily?: string }[] }[] } }[]>((res) => {
        const q = store.getAll();
        q.onsuccess = () => res(q.result);
      });
      for (const row of all) {
        for (const p of row.doc.pages) for (const e of p.elements) if (e.type === "text") e.fontFamily = "Totally Unknown Sans";
        store.put(row);
      }
      await new Promise((res) => (tx.oncomplete = res));
    });
    await page.goto(url);
    const banner = page.getByTestId("missing-fonts");
    await expect(banner).toContainText("Totally Unknown Sans");
    await expect(banner).toContainText("upload a font named");
    await banner.getByRole("button", { name: "Dismiss font warning" }).click();
    await expect(banner).toHaveCount(0);
  });

  test("installed fonts travel with SVG exports (embedded), and the export dialog has no missing-font warning for them", async ({ page }) => {
    await mockGoogle(page);
    await newDesign(page);
    await openLibrary(page);
    await page.getByLabel("Search fonts").fill("roboto");
    await page.getByRole("button", { name: "Install Roboto", exact: true }).click();
    await expect(row(page, "Roboto")).toContainText("Installed");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    await page.getByLabel("Font", { exact: true }).selectOption("Roboto");
    await page.getByRole("button", { name: "Export" }).click();
    await expect(page.getByTestId("export-missing-fonts")).toHaveCount(0);
    await page.getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: "SVG" }).click();
    await expect(page.getByTestId("svg-notes")).toHaveCount(0); // nothing left to warn about: the font is embedded
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download SVG/ }).click()]);
    const svg = fs.readFileSync((await d.path())!, "utf8");
    expect(svg).toContain("@font-face{font-family:'Roboto'");
    expect(svg).toContain("url(data:font/woff2;base64,");
    expect(svg).toMatch(/<text [^>]*>Add a heading<\/text>/);
  });
});

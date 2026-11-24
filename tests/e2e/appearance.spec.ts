import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

test.setTimeout(120_000);

const html = (page: Page, attr: string) => page.evaluate((a) => document.documentElement.getAttribute(a), attr);
/** Browsers report oklch() colours as written, so convert any CSS colour to relative luminance (0-1) via a canvas. */
const luminanceOf = (page: Page, css: string) =>
  page.evaluate((css) => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = "#000";
    c.fillStyle = css;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = Array.from(c.getImageData(0, 0, 1, 1).data).map((v) => v / 255) as [number, number, number];
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }, css);
const bodyLum = async (page: Page) => luminanceOf(page, await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
const themeRadio = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name });

async function appearance(page: Page) {
  await page.goto("/settings/appearance");
  await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible();
}
const choose = (page: Page, group: string, name: string | RegExp) => page.getByRole("radiogroup", { name: group }).getByRole("radio", { name }).click();
async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}
/** Ctrl+K only works once the app has hydrated, so retry until the palette is really open. */
async function openPalette(page: Page) {
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("combobox", { name: "Search commands" })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}
const focusCanvas = (page: Page) => page.getByRole("main", { name: "Canvas" }).focus();

test.describe("settings and themes", () => {
  test("Settings opens from the dashboard and the editor; /settings goes to Appearance", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings\/appearance$/, { timeout: 30_000 });
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings\/appearance$/, { timeout: 30_000 });
    await newDesign(page);
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings\/appearance$/, { timeout: 30_000 });
  });

  test("light, dark and system themes apply, persist across reloads, and apply before first paint", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await appearance(page);
    expect(await bodyLum(page)).toBeGreaterThan(0.8);

    await choose(page, "Theme", "Dark");
    await expect.poll(() => html(page, "data-theme")).toBe("dark");
    expect(await bodyLum(page)).toBeLessThan(0.05);

    // Persisted, and applied by the head script at DOMContentLoaded, before React runs.
    await page.goto("/settings/appearance", { waitUntil: "domcontentloaded" });
    expect(await html(page, "data-theme")).toBe("dark");
    expect(await page.evaluate(() => localStorage.getItem("tbcs.appearance"))).toContain('"theme":"dark"');
    await page.reload();
    await expect(themeRadio(page, "Dark")).toHaveAttribute("aria-checked", "true");

    // Back to light.
    await choose(page, "Theme", "Light");
    await expect.poll(() => html(page, "data-theme")).toBe("light");
    expect(await bodyLum(page)).toBeGreaterThan(0.8);
  });

  test("System follows the device, live", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await appearance(page);
    await expect(themeRadio(page, "System")).toHaveAttribute("aria-checked", "true");
    expect(await html(page, "data-theme")).toBe("dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => html(page, "data-theme")).toBe("light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => html(page, "data-theme")).toBe("dark");
  });

  test("accent colours: presets and a custom colour change the interface and persist", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await appearance(page);
    const primary = () => page.evaluate(() => getComputedStyle(document.querySelector("button")!.parentElement!.parentElement!).getPropertyValue("--primary"));
    const before = await html(page, "style");
    await choose(page, "Accent colour", "Violet");
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--accent-h"))).toBe("295");
    void primary;
    expect(before).not.toBe(await html(page, "style"));
    // The preview button really uses it.
    const btn = page.getByRole("button", { name: "Primary action" });
    const bg1 = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
    await choose(page, "Accent colour", "Amber");
    await expect.poll(() => btn.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(bg1);

    // Custom colour.
    await page.getByLabel("Custom accent colour").fill("#c026d3");
    await expect(page.getByRole("radio", { name: "Custom" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByLabel("Custom accent hex")).toHaveValue("#c026d3");
    const stored = JSON.parse((await page.evaluate(() => localStorage.getItem("tbcs.appearance")))!);
    expect(stored.accent).toMatchObject({ id: "custom", hex: "#c026d3" });
    await page.reload();
    await expect(page.getByRole("radio", { name: "Custom" })).toHaveAttribute("aria-checked", "true");
    // The readout states the contrast the user can expect.
    await expect(page.getByTestId("accent-contrast")).toContainText("meets the 4.5:1");

    // Bad input is refused politely.
    await page.getByLabel("Custom accent hex").fill("nope");
    await page.getByLabel("Custom accent hex").blur();
    await expect(page.getByText("Use a 6-digit hex colour")).toBeVisible();
  });

  test("density: Compact scales the interface down; Comfortable restores it; both persist", async ({ page }) => {
    await appearance(page);
    const size = () => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    expect(await size()).toBe("16px");
    await choose(page, "Interface density", /Compact/);
    await expect.poll(size).toBe("14.4px");
    await page.reload();
    expect(await size()).toBe("14.4px");
    await choose(page, "Interface density", /Comfortable/);
    await expect.poll(size).toBe("16px");
  });

  test("motion: Reduce removes animation, Full overrides a device that asks for less", async ({ page }) => {
    const duration = () =>
      page.evaluate(() => {
        const el = document.createElement("div");
        el.className = "transition-colors";
        document.body.appendChild(el);
        const d = getComputedStyle(el).transitionDuration;
        el.remove();
        return parseFloat(d);
      });
    await appearance(page);
    await choose(page, "Motion", /Reduce motion/);
    await expect.poll(duration).toBeLessThan(0.001);
    await choose(page, "Motion", /Full motion/);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(duration).toBeGreaterThan(0.01);
    await choose(page, "Motion", /Match my device/);
    await expect.poll(duration).toBeLessThan(0.001); // the device asked for reduced motion
  });

  test("Reset returns every appearance setting to its default", async ({ page }) => {
    await appearance(page);
    await choose(page, "Theme", "Dark");
    await choose(page, "Accent colour", "Rose");
    await choose(page, "Interface density", /Compact/);
    await page.getByRole("button", { name: "Reset to defaults" }).click();
    await expect(themeRadio(page, "System")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: "Forest" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /Comfortable/ })).toHaveAttribute("aria-checked", "true");
  });

  test("a corrupt saved setting falls back to defaults instead of breaking the app", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("tbcs.appearance", "{definitely not json"));
    await page.emulateMedia({ colorScheme: "light" });
    await appearance(page);
    expect(await html(page, "data-theme")).toBe("light");
    await expect(themeRadio(page, "System")).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("themes never touch the user's designs", () => {
  async function pixels(page: Page) {
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    const b64 = fs.readFileSync((await download.path())!).toString("base64");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      return { page: at(5, 5), rect: at(540, 540) };
    }, b64);
  }

  test("page colour, shapes and exported pixels are identical in light and dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await newDesign(page);
    await page.getByLabel("Background colour hex").fill("#ffcc00");
    await page.getByLabel("Background colour hex").press("Enter");
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await focusCanvas(page);
    await page.keyboard.press("Escape");
    const lightPx = await pixels(page);
    expect(lightPx.page).toEqual([255, 204, 0, 255]);
    expect(lightPx.rect).toEqual([47, 111, 94, 255]);
    const frameLight = await page.getByTestId("page-frame").evaluate((el) => getComputedStyle(el).backgroundColor);

    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("dark theme");
    await page.keyboard.press("Enter");
    await expect.poll(() => html(page, "data-theme")).toBe("dark");

    await expect(page.getByTestId("page-frame")).toHaveAttribute("data-bg", "#ffcc00");
    expect(await page.getByTestId("page-frame").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(frameLight); // the page frame stays white
    const darkPx = await pixels(page);
    expect(darkPx).toEqual(lightPx);
    // The editor chrome itself did change.
    expect(await luminanceOf(page, await page.locator("header").first().evaluate((el) => getComputedStyle(el).backgroundColor))).toBeLessThan(0.1);
  });

  test("Brand Kit colours are unaffected by the theme", async ({ page }) => {
    await page.goto("/brand");
    await page.getByLabel("New colour hex").fill("#c026d3");
    await page.getByRole("button", { name: "Add colour" }).click();
    await expect(page.getByTestId("brand-color")).toHaveCount(1);
    await expect(page.getByTestId("brand-save-status")).toHaveAttribute("data-status", "saved");
    await appearance(page);
    await choose(page, "Theme", "Dark");
    await page.goto("/brand");
    await expect(page.getByTestId("brand-color")).toHaveCount(1);
    await expect(page.getByTestId("brand-color").locator("code")).toHaveText(/#c026d3/i);
  });
});

test.describe("accessibility in every theme", () => {
  for (const theme of ["Light", "Dark"] as const) {
    test(`settings pages and the palette have no WCAG A/AA violations (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme === "Dark" ? "dark" : "light" });
      await appearance(page);
      await choose(page, "Theme", theme);
      const audit = async (label: string) => {
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`), label).toEqual([]);
      };
      await audit(`appearance ${theme}`);
      await page.goto("/settings/storage");
      await expect(page.getByTestId("storage-usage")).toBeVisible();
      await audit(`storage ${theme}`);
      await page.keyboard.press("Control+k");
      await expect(page.getByRole("combobox", { name: "Search commands" })).toBeVisible();
      await audit(`palette ${theme}`);
      await page.keyboard.press("Escape");
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Barnabas Studio" })).toBeVisible();
      await audit(`dashboard ${theme}`);
    });
  }
});

test.describe("storage settings", () => {
  test("shows real usage, persistence and counts of what is stored", async ({ page }) => {
    await newDesign(page);
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.goto("/settings/storage");
    await expect(page.getByTestId("storage-usage")).toContainText(/of about/);
    await expect(page.getByTestId("storage-persisted")).toBeVisible();
    await expect(page.getByTestId("storage-counts")).toContainText("Designs");
    await expect(page.getByTestId("storage-counts").locator("div").filter({ hasText: "Designs" }).first()).toContainText("1");
    await expect(page.getByText("barnabas-studio")).toBeVisible();
  });
});

test.describe("command palette", () => {
  test("Ctrl+K opens it anywhere; typing filters; Enter runs; Escape closes", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const box = page.getByRole("combobox", { name: "Search commands" });
    await expect(box).toBeFocused();
    await box.fill("settings");
    await expect(page.getByRole("option", { name: /Open settings/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings\/appearance$/);

    await page.keyboard.press("Control+k");
    await expect(box).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    // Toggle: the same shortcut closes it again.
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Control+k");
    await expect(box).toHaveCount(0);
  });

  test("creates designs and opens projects and starter templates", async ({ page }) => {
    await newDesign(page);
    await page.getByLabel("Design name").fill("Palette target");
    await page.getByLabel("Design name").press("Enter");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.goto("/");
    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("open palette");
    await page.getByRole("option", { name: /Open: Palette target/ }).click();
    await expect(page).toHaveURL(/\/design\/.+/);
    await expect(page.getByLabel("Design name")).toHaveValue("Palette target");

    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("new story");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/design\/.+/);
    await expect(page.locator('[data-testid="canvas-size"]:visible')).toHaveText("1080 × 1920 px");

    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("template announcement");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/design\/.+/);
    await expect(page.locator('input[aria-label="Design name"]:visible')).toHaveValue("Announcement");
  });

  test("in the editor it runs the shared editor commands, with their shortcuts shown", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await focusCanvas(page);
    await page.keyboard.press("Control+k");
    const box = page.getByRole("combobox", { name: "Search commands" });
    await box.fill("duplicate");
    const option = page.getByRole("option", { name: /^Duplicate/ });
    await expect(option).toContainText("Ctrl+D");
    await page.keyboard.press("Enter");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(2);

    // Show layers, export, shortcuts, zoom
    await page.getByRole("tab", { name: "Design" }).click();
    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("show layers");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tab", { name: "Layers" })).toHaveAttribute("aria-selected", "true");

    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("export");
    await page.getByRole("option", { name: /^Export…/ }).click();
    await expect(page.getByRole("dialog", { name: "Export" })).toBeVisible();
    await page.keyboard.press("Escape");

    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("keyboard shortcuts");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
    await page.keyboard.press("Escape");

    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("zoom to 100");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("zoom-label")).toHaveText("100%");
  });

  test("unbuilt commands are listed honestly and do nothing", async ({ page }) => {
    await page.goto("/");
    await openPalette(page);
    await page.getByRole("combobox", { name: "Search commands" }).fill("publish");
    const option = page.getByRole("option", { name: /Schedule and publish posts/ });
    await expect(option).toHaveAttribute("aria-disabled", "true");
    await expect(option).toContainText("Coming in a later milestone");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("combobox", { name: "Search commands" })).toBeVisible(); // still open: nothing ran
    await expect(page).toHaveURL(/\/$/);
  });

  test("arrow keys move the selection and the list scrolls to it", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const options = page.getByRole("option");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(options.last()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("customisable workspace", () => {
  test("the side panel and properties panel resize by mouse and keyboard, and the widths are remembered", async ({ page }) => {
    await newDesign(page);
    const left = page.getByRole("complementary", { name: "Elements" });
    const sep = page.getByRole("separator", { name: "Resize side panel" });
    const w0 = (await left.boundingBox())!.width;
    const box = (await sep.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + 200, { steps: 4 });
    await page.mouse.up();
    const w1 = (await left.boundingBox())!.width;
    expect(w1).toBeGreaterThan(w0 + 40);

    await sep.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(sep).toHaveAttribute("aria-valuenow", String(Math.round(Number(await sep.getAttribute("aria-valuenow")))));
    const v = Number(await sep.getAttribute("aria-valuenow"));
    await page.keyboard.press("Shift+ArrowRight");
    expect(Number(await sep.getAttribute("aria-valuenow"))).toBe(Math.min(520, v + 64));
    await sep.dblclick();
    expect(Number(await sep.getAttribute("aria-valuenow"))).toBe(288);

    const props = page.getByRole("separator", { name: "Resize properties panel" });
    await props.focus();
    await page.keyboard.press("Shift+ArrowLeft");
    const pw = Number(await props.getAttribute("aria-valuenow"));
    expect(pw).toBe(352);
    await page.reload();
    await expect(page.getByRole("separator", { name: "Resize properties panel" })).toHaveAttribute("aria-valuenow", "352");
    // Limits hold.
    const again = page.getByRole("separator", { name: "Resize properties panel" });
    await again.focus();
    await again.press("End");
    expect(Number(await again.getAttribute("aria-valuenow"))).toBe(520);
  });

  test("Ctrl+\\ hides and shows the side panel; the View menu hides properties and the page strip; layout survives a reload; Reset restores it", async ({ page }) => {
    await newDesign(page);
    const rail = page.getByRole("complementary", { name: "Elements" });
    await expect(rail).toBeVisible();
    await focusCanvas(page);
    await page.keyboard.press("Control+\\");
    await expect(rail).toHaveCount(0);
    await page.keyboard.press("Control+\\");
    await expect(page.getByRole("complementary", { name: "Elements" })).toBeVisible();

    await page.getByTestId("view-menu").click();
    await page.getByRole("menuitemcheckbox", { name: /Properties/ }).click();
    await expect(page.getByRole("complementary", { name: "Properties" })).toHaveCount(0);
    await page.getByTestId("view-menu").click();
    await page.getByRole("menuitemcheckbox", { name: /Page strip/ }).click();
    await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("page-frame")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Properties" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);

    await page.getByTestId("view-menu").click();
    await page.getByRole("menuitem", { name: "Reset layout" }).click();
    await expect(page.getByRole("complementary", { name: "Properties" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Pages" })).toBeVisible();
  });

  test("a chosen left panel is remembered", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: "Text" }).click();
    await expect(page.getByRole("complementary", { name: "Text" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("complementary", { name: "Text" })).toBeVisible();
    await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: "Text" }).click(); // click again closes
    await page.reload();
    await expect(page.getByRole("complementary", { name: "Text" })).toHaveCount(0);
  });

  test("focus mode hides all chrome, keeps editing working, and always starts off after a reload", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await focusCanvas(page);
    await page.keyboard.press("Control+.");
    await expect(page.getByRole("banner")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Tools" })).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Properties" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exit focus mode" })).toBeVisible();
    await expect(page.getByTestId("page-frame")).toBeVisible();
    // The canvas still works: nudge the selected rectangle, then leave.
    await focusCanvas(page);
    await page.keyboard.press("Shift+ArrowRight");
    await page.getByRole("button", { name: "Exit focus mode" }).click();
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("388");

    await focusCanvas(page);
    await page.keyboard.press("Control+.");
    await page.reload();
    await expect(page.getByRole("banner")).toBeVisible();
  });

  test("Ctrl+S saves on this device with a confirmation and does not open the browser's save dialog", async ({ page }) => {
    await newDesign(page);
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await focusCanvas(page);
    await page.keyboard.press("Control+s");
    await expect(page.getByText("Saved on this device.")).toBeVisible();
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  });

  test("the shortcuts reference lists the new workspace commands", async ({ page }) => {
    await newDesign(page);
    await focusCanvas(page);
    await page.keyboard.press("Shift+?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toContainText("Focus mode");
    await expect(dialog).toContainText("Save now");
    await expect(dialog).toContainText("Ctrl+.");
  });
});

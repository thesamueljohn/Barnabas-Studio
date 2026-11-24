import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

test.setTimeout(120_000);

test.describe("installable app", () => {
  test("the manifest has what browsers need to install it, and every icon and shortcut resolves", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m).toMatchObject({ id: "/", name: "Barnabas Studio", start_url: "/", scope: "/", display: "standalone" });
    const icons = m.icons as { src: string; sizes: string; type: string; purpose?: string }[];
    expect(icons.some((i) => i.sizes === "192x192" && i.type === "image/png")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.type === "image/png" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of icons) {
      const r = await request.get(icon.src);
      expect(r.ok(), icon.src).toBe(true);
      if (icon.type === "image/png") {
        const body = await r.body();
        expect([...body.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
        const [w] = icon.sizes.split("x").map(Number);
        expect(body.readUInt32BE(16)).toBe(w); // PNG width really matches what the manifest claims
      }
    }
    for (const s of m.shortcuts as { url: string }[]) expect((await request.get(s.url)).ok(), s.url).toBe(true);
    expect(m.file_handlers[0].accept["application/x-barnabas-project"]).toContain(".tbcs");
    expect(m.launch_handler.client_mode).toBe("focus-existing");
  });

  test("Settings → Desktop app offers Install only when the browser does, and uses the browser's own prompt", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __prompts: number }).__prompts = 0;
    });
    await page.goto("/settings/app");
    await expect(page.getByTestId("install-card")).toBeVisible();
    // Headless Chromium doesn't offer installation by itself, so the card must be honest about that and show no fake button.
    await expect(page.getByTestId("install-card")).toHaveAttribute("data-install", "unavailable", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Install Barnabas Studio" })).toHaveCount(0);

    // The browser then signals that installation is possible.
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
      e.prompt = async () => void ((window as unknown as { __prompts: number }).__prompts += 1);
      e.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(e);
    });
    await expect(page.getByTestId("install-card")).toHaveAttribute("data-install", "available");
    await page.getByRole("button", { name: "Install Barnabas Studio" }).click();
    await expect(page.getByTestId("install-card")).toHaveAttribute("data-install", "installed");
    expect(await page.evaluate(() => (window as unknown as { __prompts: number }).__prompts)).toBe(1);
  });

  test("the command palette lists 'Install' only while installation is possible", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(1500);
    const open = async () => {
      await page.keyboard.press("Control+k");
      await expect(page.getByTestId("command-palette")).toBeVisible();
    };
    await open();
    await page.getByTestId("command-palette").getByRole("combobox").fill("install app");
    await expect(page.getByTestId("command-palette").getByText("Install Barnabas Studio as an app")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
      e.prompt = async () => undefined;
      e.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(e);
    });
    await open();
    await page.getByTestId("command-palette").getByRole("combobox").fill("install app");
    await expect(page.getByTestId("command-palette").getByText("Install Barnabas Studio as an app")).toBeVisible();
  });
});

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}

test("a .tbcs file handed over by the OS (launch queue) opens as a new design", async ({ page }) => {
  await page.addInitScript(() => {
    // Chromium's own launchQueue is a read-only property, so the stand-in has to be defined over it.
    Object.defineProperty(window, "launchQueue", { configurable: true, value: { setConsumer: (cb: unknown) => ((window as unknown as { __consumer: unknown }).__consumer = cb) } });
  });
  await newDesign(page);
  const name = page.locator('input[aria-label="Design name"]:visible');
  await name.fill("From the OS");
  await name.press("Enter");
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  await page.waitForTimeout(1200);
  await page.getByTestId("file-menu").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /Download a \.tbcs copy/ }).click()]);
  const bytes = fs.readFileSync((await download.path())!);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open .tbcs file" })).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { __consumer?: unknown }).__consumer);
  await page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    // The OS passes real file handles; an origin-private one is the closest stand-in that Chromium lets a test make.
    const handle = await (await navigator.storage.getDirectory()).getFileHandle("From the OS.tbcs", { create: true });
    const w = await handle.createWritable();
    await w.write(bin);
    await w.close();
    const cb = (window as unknown as { __consumer: (p: unknown) => Promise<void> }).__consumer;
    await cb({ files: [handle] });
  }, bytes.toString("base64"));
  await page.waitForURL(/\/design\/.+/);
  await expect(page.locator('input[aria-label="Design name"]:visible')).toHaveValue("From the OS");
});

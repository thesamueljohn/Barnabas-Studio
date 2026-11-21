import { expect, test, type Page } from "@playwright/test";
import { spawn, execSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * The real thing: a production build is served by a server this test starts, the app is used online once, then
 * the server is KILLED (connection refused, not a simulation) and the app is reopened, edited and exported.
 * Needs `pnpm build` first (it generates public/sw.js); skipped otherwise.
 */
const root = path.join(__dirname, "..", "..");
const PORT = 3400;
const BASE = `http://localhost:${PORT}`;
const built = fs.existsSync(path.join(root, ".next", "BUILD_ID")) && fs.existsSync(path.join(root, "public", "sw.js"));

test.use({ baseURL: BASE });
test.describe.configure({ mode: "serial" });
test.skip(!built, "Run `pnpm build` first: the offline test needs a production build and its service worker.");

let server: ChildProcess | null = null;

async function waitUp(url: string, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server did not start");
}
function killServer() {
  if (!server?.pid) return;
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: "ignore" });
    else server.kill("SIGKILL");
  } catch {
    /* already gone */
  }
  server = null;
}
const serverIsDown = async () => {
  try {
    await fetch(BASE, { signal: AbortSignal.timeout(2000) });
    return false;
  } catch {
    return true;
  }
};

test.beforeAll(async () => {
  if (!built) return;
  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  server = spawn(process.execPath, [nextBin, "start", "--port", String(PORT)], { cwd: root, stdio: "ignore" });
  await waitUp(BASE);
});
test.afterAll(() => killServer());

async function openRail(page: Page, name: string) {
  const b = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
}
async function subjectPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 400;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#cfe3f5";
    ctx.fillRect(0, 0, 400, 400);
    ctx.fillStyle = "#222222";
    ctx.beginPath();
    ctx.arc(200, 200, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d62828";
    ctx.beginPath();
    ctx.arc(200, 200, 112, 0, Math.PI * 2);
    ctx.fill();
    return c.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(b64, "base64");
}
async function addPictureAndRemoveBackground(page: Page, name: string) {
  await openRail(page, "Uploads");
  await page.getByTestId("upload-input").setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: await subjectPng(page) });
  await page.getByRole("button", { name: `Use ${name}`, exact: true }).click();
  await page.getByRole("button", { name: /^Remove background/ }).click();
  await expect(page.getByRole("dialog").getByText("Background removed")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Keep cut-out" }).click();
}
// Next keeps the previous route mounted but hidden, so only look at the visible one.
const offlineStatus = (page: Page) => page.locator('[data-testid="offline-status"]:visible');
const saved = (page: Page) => expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
const workerState = (page: Page) => offlineStatus(page);

test("install online once, then the app opens, edits, exports and removes backgrounds with the server gone", async ({ page, context }) => {
  test.setTimeout(480_000);

  await test.step("online: the app installs itself", async () => {
    await page.goto("/");
    await expect(workerState(page)).toHaveAttribute("data-worker", "ready", { timeout: 60_000 });
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(1);
    const caches = await page.evaluate(async () => (await window.caches.keys()).filter((k) => k.startsWith("barnabas-shell-")));
    expect(caches).toHaveLength(1);
    // The precache holds this build's scripts and the self-hosted fonts.
    const cached = await page.evaluate(async () => {
      const cache = await window.caches.open((await window.caches.keys()).find((k) => k.startsWith("barnabas-shell-"))!);
      return (await cache.keys()).map((r) => new URL(r.url).pathname);
    });
    expect(cached.some((p) => p.endsWith(".woff2"))).toBe(true);
    expect(cached.some((p) => p.endsWith(".js"))).toBe(true);
    expect(cached).toEqual(expect.arrayContaining(["/", "/templates", "/brand", "/bulk", "/design/_shell"]));
  });

  let designUrl = "";
  await test.step("online: make a design, with a styled word and a cut-out picture (this also stores the model)", async () => {
    await page.reload(); // now controlled by the worker
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    designUrl = page.url();
    await page.getByLabel("Design name").fill("Offline test");
    await page.getByLabel("Design name").press("Enter");
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByRole("button", { name: /Add a heading/ }).click();
    await addPictureAndRemoveBackground(page, "online");
    await saved(page);
    await expect(offlineStatus(page)).toHaveAttribute("data-online", "true");
  });

  await test.step("the server is killed and the network is cut", async () => {
    killServer();
    await expect.poll(serverIsDown, { timeout: 15_000 }).toBe(true);
    await context.setOffline(true);
  });

  await test.step("reopen the saved design from the cached app", async () => {
    await page.goto(designUrl);
    await expect(page.getByTestId("page-frame")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Design name")).toHaveValue("Offline test");
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByTestId("layer-row")).toHaveCount(2); // heading + picture
    await expect(offlineStatus(page)).toHaveAttribute("data-online", "false");
    expect(await page.evaluate(() => document.fonts.size)).toBeGreaterThan(0);
  });

  await test.step("edit offline: autosave to this device", async () => {
    await openRail(page, "Elements");
    await page.getByRole("button", { name: "Add Rectangle" }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await page.getByLabel("Fill hex").fill("#ff0000");
    await page.getByLabel("Fill hex").press("Enter");
    await saved(page);
  });

  await test.step("export offline", async () => {
    await page.getByRole("main", { name: "Canvas" }).focus();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    const buf = fs.readFileSync((await download.path())!);
    expect(buf.readUInt32BE(16)).toBe(1080);
    const red = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > 240 && d[i + 1]! < 20 && d[i + 2]! < 20) n++;
      return n;
    }, buf.toString("base64"));
    expect(red).toBeGreaterThan(1000); // the rectangle added offline is in the file
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  await test.step("remove a background offline, with the model read from this device", async () => {
    await addPictureAndRemoveBackground(page, "offline");
    await saved(page);
  });

  await test.step("navigate around offline: dashboard, the saved design, templates and bulk", async () => {
    await page.getByRole("link", { name: "Back to dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Barnabas Studio" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("project-card").filter({ hasText: "Offline test" })).toBeVisible();
    await page.getByRole("link", { name: "Open Offline test" }).click();
    await expect(page.getByLabel("Design name")).toHaveValue("Offline test", { timeout: 30_000 });
    await page.goto("/templates");
    await expect(page.getByTestId("starter-card").first()).toBeVisible({ timeout: 30_000 });
    await page.goto("/bulk");
    await expect(page.getByRole("heading", { name: "Bulk create" })).toBeVisible();
    await page.goto("/brand");
    await expect(page.getByLabel("Brand Kit name")).toBeVisible();
  });

  await test.step("create a new design and use a starter template, both offline", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByTestId("page-frame")).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("Design name").fill("Made offline");
    await page.getByLabel("Design name").press("Enter");
    await saved(page);
    await page.reload();
    await expect(page.getByLabel("Design name")).toHaveValue("Made offline", { timeout: 30_000 });

    await page.goto("/templates");
    await page.getByRole("button", { name: "Use Announcement" }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByTestId("page-frame")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: /Select layer BIG NEWS/ })).toBeVisible();
  });

  await test.step("an unknown project id reports 'not found' instead of a blank page", async () => {
    await page.goto("/design/does-not-exist");
    await expect(page.getByRole("heading", { name: "Design not found" })).toBeVisible({ timeout: 30_000 });
  });
});

test("the saved app copy can be cleared, and comes back on the next online visit", async ({ page }) => {
  test.setTimeout(120_000);
  killServer();
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "--port", String(PORT)], { cwd: root, stdio: "ignore" });
  await waitUp(BASE);

  await page.goto("/");
  await expect(offlineStatus(page)).toHaveAttribute("data-worker", "ready", { timeout: 60_000 });
  await offlineStatus(page).click();
  await expect(page.getByTestId("offline-app-text")).toContainText("Ready");
  await page.getByRole("button", { name: "Clear saved app copy" }).click();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
  expect(await page.evaluate(async () => (await window.caches.keys()).filter((k) => k.startsWith("barnabas-shell-")).length)).toBe(0);
  // Projects are untouched by clearing the app copy (they live in IndexedDB).
  await page.reload();
  await expect(offlineStatus(page)).toHaveAttribute("data-worker", "ready", { timeout: 60_000 });
});

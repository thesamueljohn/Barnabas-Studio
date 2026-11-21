import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

test.setTimeout(150_000);

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}
async function openRail(page: Page, name: string) {
  const b = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
}

/** A clear subject on a plain background: a red disc with a dark ring on pale blue, plus some texture noise. */
async function subjectPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 480;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#cfe3f5";
    ctx.fillRect(0, 0, 480, 480);
    ctx.fillStyle = "#222222";
    ctx.beginPath();
    ctx.arc(240, 240, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d62828";
    ctx.beginPath();
    ctx.arc(240, 240, 132, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f7b32b";
    ctx.beginPath();
    ctx.arc(205, 215, 30, 0, Math.PI * 2);
    ctx.arc(275, 215, 30, 0, Math.PI * 2);
    ctx.fill();
    return c.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(b64, "base64");
}

async function addPicture(page: Page, name = "subject.png") {
  await openRail(page, "Uploads");
  await page.getByTestId("upload-input").setInputFiles({ name, mimeType: "image/png", buffer: await subjectPng(page) });
  await page.getByRole("button", { name: `Use ${name.replace(".png", "")}` }).click();
  await expect(page.getByRole("button", { name: /Remove background/ })).toBeVisible();
}

/** Alpha at (x, y) fractions of an <img>'s natural size. */
const alphaAt = (page: Page, selector: string, points: [number, number][]) =>
  page.evaluate(
    async ([selector, points]) => {
      const el = document.querySelector(selector as string) as HTMLImageElement;
      await el.decode();
      const c = document.createElement("canvas");
      c.width = el.naturalWidth;
      c.height = el.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(el, 0, 0);
      return (points as [number, number][]).map(([fx, fy]) => ctx.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data[3]!);
    },
    [selector, points] as const,
  );

async function removeBackground(page: Page) {
  await page.getByRole("button", { name: /^Remove background/ }).click();
  await expect(page.getByRole("dialog").getByText("Background removed")).toBeVisible({ timeout: 90_000 });
}

test.describe("offline background removal", () => {
  test("removes the background on-device, applies it as one undo step, exports transparency, and restores the original", async ({ page }) => {
    await newDesign(page);
    await addPicture(page);

    // Nothing may leave the device: record every request the removal makes.
    const hosts = new Set<string>();
    page.on("request", (r) => hosts.add(new URL(r.url()).origin));
    await page.getByRole("button", { name: /^Remove background/ }).click();
    await expect(page.getByTestId("bg-progress")).toContainText("First use");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Background removed")).toBeVisible({ timeout: 90_000 });
    expect([...hosts].every((h) => h === new URL(page.url()).origin || h.startsWith("blob:") || h.startsWith("data:"))).toBe(true);

    // The cut-out is transparent around the subject and opaque inside it.
    const [corner, edge, centre] = await alphaAt(page, 'img[alt="After: background removed"]', [[0.02, 0.02], [0.98, 0.5], [0.5, 0.5]]);
    expect(corner).toBeLessThan(40);
    expect(edge).toBeLessThan(80);
    expect(centre).toBeGreaterThan(200);
    // The original is still shown opaque in the "before" half.
    const [beforeCorner] = await alphaAt(page, 'img[alt="Before: original"]', [[0.02, 0.02]]);
    expect(beforeCorner).toBe(255);

    await dialog.getByRole("button", { name: "Keep cut-out" }).click();
    await expect(page.getByRole("button", { name: "Remove background again" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Restore original image$/ })).toBeVisible();

    // Export as a transparent PNG: the page corner shows through, the subject is there.
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("switch", { name: "Transparent background" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PNG/ }).click()]);
    const buf = fs.readFileSync((await download.path())!);
    const px = await page.evaluate(
      async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        const a = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]!;
        // The picture is centred; its corners are well inside the page. Sample the page centre and a bit off the subject.
        return { page: a(5, 5), centre: a(img.width / 2, img.height / 2) };
      },
      buf.toString("base64"),
    );
    expect(px.page).toBe(0);
    expect(px.centre).toBe(255);

    // Undo is one step; redo brings it back.
    await page.getByRole("main", { name: "Canvas" }).focus();
    await page.keyboard.press("Control+z");
    await expect(page.getByRole("button", { name: /^Remove background$/ })).toBeVisible();
    await page.keyboard.press("Control+Shift+z");
    await expect(page.getByRole("button", { name: "Remove background again" })).toBeVisible();

    // Restore original swaps the opaque picture back and removes the marker.
    await page.getByRole("button", { name: /^Restore original image$/ }).click();
    await expect(page.getByRole("button", { name: /^Remove background$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Restore original image$/ })).toHaveCount(0);
  });

  test("the original upload is never modified, and the result persists across a reload", async ({ page }) => {
    await newDesign(page);
    await addPicture(page);
    await removeBackground(page);
    await page.getByRole("button", { name: "Keep cut-out" }).click();

    await openRail(page, "Uploads");
    await expect(page.getByRole("button", { name: "Use subject (no background)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Use subject$/ })).toBeVisible(); // the original is still there

    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByRole("button", { name: /Select layer subject/ }).click();
    await page.getByRole("tab", { name: "Design" }).click();
    await expect(page.getByRole("button", { name: "Remove background again" })).toBeVisible();
    // Compare works from the saved document.
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(page.getByTestId("bg-compare")).toBeVisible();
    await expect(page.getByRole("slider", { name: "Compare before and after" })).toBeVisible();
  });

  test("works with the network gone once the model has been installed", async ({ page, context }) => {
    await page.addInitScript(() => ((window as unknown as { __BARNABAS_E2E__: boolean }).__BARNABAS_E2E__ = true));
    await newDesign(page);
    await addPicture(page);
    await removeBackground(page); // first run installs the model and engine into the browser cache
    await page.getByRole("button", { name: "Keep cut-out" }).click();
    expect(await page.evaluate(async () => (await caches.keys()).some((k) => k.startsWith("barnabas-bgremoval")))).toBe(true);

    // Drop the running worker so the next run must rebuild everything from the cache.
    await page.evaluate(() => (window as unknown as { __barnabasBg: { dispose: () => void } }).__barnabasBg.dispose());

    let workersStarted = 0;
    const failedRuntimeRequests: string[] = [];
    page.on("worker", () => workersStarted++);
    page.on("requestfailed", (r) => /\/(models|vendor)\//.test(r.url()) && failedRuntimeRequests.push(r.url()));
    await page.route(/\/(models|vendor)\//, (route) => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await addPicture(page, "second.png");
    await page.getByRole("button", { name: /^Remove background$/ }).click();
    await expect(page.getByRole("dialog").getByText("Background removed")).toBeVisible({ timeout: 90_000 });
    // A brand-new worker was built, and it never needed the network: model, engine and runtime all came from the local cache.
    expect(workersStarted).toBeGreaterThanOrEqual(1);
    expect(failedRuntimeRequests).toEqual([]);
    await context.setOffline(false);
  });

  test("Cancel stops the work and leaves the picture untouched; a retry then succeeds", async ({ page }) => {
    await newDesign(page);
    await addPicture(page);
    await page.getByRole("button", { name: /^Remove background/ }).click();
    await expect(page.getByTestId("bg-progress")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Remove background$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove background again" })).toHaveCount(0);

    await removeBackground(page);
    await page.getByRole("button", { name: "Keep cut-out" }).click();
    await expect(page.getByRole("button", { name: "Remove background again" })).toBeVisible();
  });
});

test.describe("failure handling", () => {
  test("a failed download is explained, changes nothing, and retry works once the network is back", async ({ page }) => {
    await newDesign(page);
    await addPicture(page);
    await page.route("**/models/u2netp-1.onnx", (route) => route.abort("connectionfailed"));
    await page.getByRole("button", { name: /^Remove background/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("alert")).toContainText("Couldn't download", { timeout: 30_000 });
    await expect(dialog.getByRole("alert")).toContainText("Nothing was changed");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /^Remove background$/ })).toBeVisible();

    await page.unroute("**/models/u2netp-1.onnx");
    await page.getByRole("button", { name: /^Remove background/ }).click();
    await expect(page.getByRole("dialog").getByText("Background removed")).toBeVisible({ timeout: 90_000 });
  });

  test("a corrupted model file is rejected by its checksum, never used", async ({ page }) => {
    await newDesign(page);
    await addPicture(page);
    await page.route("**/models/u2netp-1.onnx", (route) => route.fulfill({ status: 200, contentType: "application/octet-stream", body: Buffer.from("not a model") }));
    await page.getByRole("button", { name: /^Remove background/ }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("checksum", { timeout: 30_000 });
    expect(await page.evaluate(async () => { const c = await caches.open("barnabas-bgremoval-v1"); return (await c.keys()).some((r) => r.url.includes("u2netp")); })).toBe(false);
  });

  test("without Web Workers the feature explains itself and the editor keeps working", async ({ page }) => {
    await page.addInitScript(() => {
      // @ts-expect-error simulate an environment without workers
      delete window.Worker;
    });
    await newDesign(page);
    await addPicture(page);
    await expect(page.getByText(/Background removal isn’t available here/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Remove background/ })).toBeDisabled();
    // Normal editing is unaffected.
    await page.getByLabel("X", { exact: true }).fill("100");
    await page.getByLabel("X", { exact: true }).press("Enter");
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("100");
  });
});

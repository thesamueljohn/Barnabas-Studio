import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import fs from "node:fs";

test.setTimeout(120_000);

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}
const nameInput = (page: Page) => page.locator('input[aria-label="Design name"]:visible');
async function rename(page: Page, name: string) {
  await nameInput(page).fill(name);
  await nameInput(page).press("Enter");
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
}
async function addHeading(page: Page) {
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("button", { name: /Add a heading/ }).click();
}
async function addPicture(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 60;
    c.height = 40;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#cc3366";
    ctx.fillRect(0, 0, 60, 40);
    return c.toDataURL("image/png").split(",")[1]!;
  });
  await page.getByRole("button", { name: "Uploads" }).click();
  await page.getByTestId("upload-input").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await page.getByRole("button", { name: "Use pic" }).click();
}
async function menu(page: Page, item: string | RegExp) {
  await page.getByTestId("file-menu").click();
  await page.getByRole("menuitem", { name: item }).click();
}
const readZip = async (bytes: Buffer | Uint8Array) => JSZip.loadAsync(bytes);

/** Make the file pickers unavailable so the app uses its download / <input type=file> fallbacks. */
const noPickers = (page: Page) =>
  page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
  });

test.describe("native .tbcs files", () => {
  test("download a copy, then open it: a new design with its picture, nothing overwritten", async ({ page }) => {
    await noPickers(page);
    await newDesign(page);
    await rename(page, "Roundtrip design");
    await addHeading(page);
    await addPicture(page);
    await expect(page.getByRole("button", { name: "Replace image" })).toBeVisible();
    await page.waitForTimeout(1200);

    const [download] = await Promise.all([page.waitForEvent("download"), menu(page, /Download a \.tbcs copy/)]);
    expect(download.suggestedFilename()).toBe("Roundtrip design.tbcs");
    const bytes = fs.readFileSync((await download.path())!);
    const zip = await readZip(bytes);
    const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
    expect(manifest).toMatchObject({ format: "tbcs", formatVersion: 1, project: { name: "Roundtrip design" } });
    expect(manifest.assets).toHaveLength(1);
    expect(manifest.assets[0].kind).toBe("image");
    expect(Object.keys(zip.files).sort()).toEqual(["assets/", "document.json", `assets/${manifest.assets[0].id}.png`, "manifest.json"].sort());
    const tbcsPath = test.info().outputPath("roundtrip.tbcs");
    fs.writeFileSync(tbcsPath, bytes);

    // Open it from the dashboard.
    await page.goto("/");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open .tbcs file" }).click()]);
    await chooser.setFiles(tbcsPath);
    await page.waitForURL(/\/design\/.+/);
    await expect(nameInput(page)).toHaveValue("Roundtrip design");
    await expect(page.getByTestId("page-frame")).toBeVisible();
    await page.getByRole("tab", { name: "Layers" }).click();
    await expect(page.getByRole("button", { name: /Select layer pic/ })).toBeVisible();

    // The original is still there next to the copy.
    await page.goto("/");
    await expect(page.getByText("Roundtrip design")).toHaveCount(2);
  });

  test("opening something that isn't a project explains why and changes nothing", async ({ page }) => {
    await noPickers(page);
    await page.goto("/");
    const before = await page.getByTestId("project-card").count();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open .tbcs file" }).click()]);
    await chooser.setFiles({ name: "notes.tbcs", mimeType: "application/zip", buffer: Buffer.from("this is not a zip file at all, just text") });
    await expect(page.getByText(/isn't a Barnabas Studio project file/)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("project-card")).toHaveCount(before);

    // A well-formed archive from a newer app version.
    const z = new JSZip();
    z.file("manifest.json", JSON.stringify({ format: "tbcs", formatVersion: 99 }));
    z.file("document.json", "{}");
    const [chooser2] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open .tbcs file" }).click()]);
    await chooser2.setFiles({ name: "future.tbcs", mimeType: "application/zip", buffer: Buffer.from(await z.generateAsync({ type: "uint8array" })) });
    await expect(page.getByText(/saved by a newer version/)).toBeVisible();

    // A file with a path-traversal entry.
    const evil = new JSZip();
    evil.file("../evil.txt", "x");
    const [chooser3] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open .tbcs file" }).click()]);
    await chooser3.setFiles({ name: "evil.tbcs", mimeType: "application/zip", buffer: Buffer.from(await evil.generateAsync({ type: "uint8array" })) });
    await expect(page.getByText(/unexpected (files|folders)/)).toBeVisible();
    await expect(page.getByTestId("project-card")).toHaveCount(before);
  });

  test("dropping a .tbcs file onto the page opens it", async ({ page }) => {
    await noPickers(page);
    await newDesign(page);
    await rename(page, "Dropped design");
    await page.waitForTimeout(1200);
    const [download] = await Promise.all([page.waitForEvent("download"), menu(page, /Download a \.tbcs copy/)]);
    const bytes = fs.readFileSync((await download.path())!);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Open .tbcs file" })).toBeVisible();
    await page.waitForTimeout(1500); // let the page hydrate so its drop handler is attached
    await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin], "dropped.tbcs", { type: "application/zip" }));
      for (const type of ["dragenter", "dragover", "drop"]) window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, bytes.toString("base64"));
    await page.waitForURL(/\/design\/.+/);
    await expect(nameInput(page)).toHaveValue("Dropped design");
  });

  test("Save As links the design to a file; Ctrl+S rewrites it and the status stays truthful", async ({ page }) => {
    // Chromium's picker is a native dialog, so stand in for it with a real (origin-private) file handle.
    await page.addInitScript(() => {
      (window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = async (o: { suggestedName: string }) => {
        const dir = await navigator.storage.getDirectory();
        return dir.getFileHandle(o.suggestedName, { create: true });
      };
    });
    await newDesign(page);
    await rename(page, "Linked design");
    await expect(page.getByTestId("file-status")).toHaveCount(0); // nothing linked yet

    await page.keyboard.press("Control+s");
    await expect(page.getByText(/Saved on this device\. Use Save As/)).toBeVisible(); // honest: no file yet

    await page.keyboard.press("Control+Shift+s");
    await expect(page.getByText(/Saved to Linked design\.tbcs\./)).toBeVisible();
    const status = page.getByTestId("file-status");
    await expect(status).toContainText("Linked design.tbcs");
    await expect(status).toHaveAttribute("data-dirty", "false");
    const read = () => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle("Linked design.tbcs")).getFile()).arrayBuffer().then((b) => Array.from(new Uint8Array(b))));
    const docText = async () => (await readZip(Buffer.from(await read()))).file("document.json")!.async("string");
    expect(await docText()).not.toContain('"type":"text"');

    await addHeading(page);
    await expect(status).toHaveAttribute("data-dirty", "true");
    await expect(status).toContainText("changes not in file");
    expect(await docText()).not.toContain('"type":"text"'); // the file is only written on request

    await page.keyboard.press("Control+s");
    await expect(page.getByText(/Saved to Linked design\.tbcs and on this device/)).toBeVisible();
    await expect(status).toHaveAttribute("data-dirty", "false");
    expect(await docText()).toContain('"type":"text"');

    // The link survives a reload.
    await page.reload();
    await expect(page.getByTestId("file-status")).toContainText("Linked design.tbcs");
    // …and, from another design, it is listed under recently saved files and reopens the linked design.
    await newDesign(page);
    await page.getByTestId("file-menu").click();
    await page.getByRole("menuitem", { name: /Linked design\.tbcs/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(nameInput(page)).toHaveValue("Linked design");
  });

  test("the File menu and palette expose the file commands with their shortcuts", async ({ page }) => {
    await noPickers(page);
    await newDesign(page);
    await page.getByTestId("file-menu").click();
    await expect(page.getByRole("menuitem", { name: /Save as \.tbcs file/ })).toContainText("Ctrl+Shift+S");
    await expect(page.getByRole("menuitem", { name: /Open \.tbcs file/ })).toContainText("Ctrl+O");
    await expect(page.getByText(/Recently saved files/)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("tbcs");
    await expect(page.getByRole("option", { name: /Download a \.tbcs copy/ })).toBeVisible();
    await expect(page.getByRole("option", { name: /Open \.tbcs file/ })).toBeVisible();
  });
});

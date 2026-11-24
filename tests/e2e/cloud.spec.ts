import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";
import JSZip from "jszip";

test.setTimeout(150_000);

const CLIENT_ID = "test-123.apps.googleusercontent.com";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

interface DriveFile {
  id: string;
  name: string;
  version: number;
  body: Buffer;
  folder?: boolean;
  trashed?: boolean;
}

/** An in-memory stand-in for Google's OAuth and Drive endpoints. Nothing here reaches the real Google. */
function createFakeGoogle() {
  const files = new Map<string, DriveFile>();
  const seen = { authUrls: [] as URL[], tokenBodies: [] as URLSearchParams[], revoked: 0, apiCalls: 0 };
  let n = 0;
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
  const view = (f: DriveFile) => ({ id: f.id, name: f.name, version: String(f.version), modifiedTime: "2026-01-01T00:00:00Z", size: String(f.body.length), trashed: !!f.trashed });

  const install = async (ctx: BrowserContext) => {
    await ctx.route("https://accounts.google.com/o/oauth2/v2/auth*", async (route) => {
      const url = new URL(route.request().url());
      seen.authUrls.push(url);
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("code", "AUTHCODE");
      back.searchParams.set("state", url.searchParams.get("state")!);
      await route.fulfill({ status: 302, headers: { location: back.toString() } });
    });
    await ctx.route("https://oauth2.googleapis.com/**", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
      if (route.request().url().includes("/revoke")) {
        seen.revoked++;
        return route.fulfill({ status: 200, headers: CORS, body: "" });
      }
      seen.tokenBodies.push(new URLSearchParams(route.request().postData() ?? ""));
      return json(route, { access_token: "ACCESS", refresh_token: "REFRESH", expires_in: 3600, scope: "https://www.googleapis.com/auth/drive.file" });
    });
    await ctx.route("https://www.googleapis.com/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
      seen.apiCalls++;
      if (req.headers().authorization !== "Bearer ACCESS") return json(route, { error: { message: "Invalid Credentials" } }, 401);
      const url = new URL(req.url());
      const path = url.pathname;
      if (path.endsWith("/about")) return json(route, { user: { emailAddress: "me@example.com" } });
      if (req.method() === "POST" && path === "/drive/v3/files") {
        const meta = JSON.parse(req.postData()!);
        const id = `id${++n}`;
        files.set(id, { id, name: meta.name, version: 1, body: Buffer.alloc(0), folder: true });
        return json(route, { id });
      }
      if (path.startsWith("/upload/drive/v3/files")) {
        const raw = req.postDataBuffer()!;
        const boundary = /boundary=(.+)$/.exec(req.headers()["content-type"]!)![1]!;
        const marker = Buffer.from(`--${boundary}`);
        const first = raw.indexOf(marker);
        const second = raw.indexOf(marker, first + marker.length);
        const metaPart = raw.subarray(first + marker.length, second).toString("utf8");
        const meta = JSON.parse(metaPart.split("\r\n\r\n")[1]!.trim());
        const start = raw.indexOf("\r\n\r\n", second) + 4;
        const end = raw.lastIndexOf(Buffer.from(`\r\n--${boundary}--`));
        const body = raw.subarray(start, end);
        const existing = path.split("/")[5];
        if (existing) {
          const f = files.get(existing);
          if (!f) return json(route, { error: { message: "not found" } }, 404);
          Object.assign(f, { name: meta.name, body, version: f.version + 1 });
          return json(route, view(f));
        }
        const id = `id${++n}`;
        files.set(id, { id, name: meta.name, version: 1, body });
        return json(route, view(files.get(id)!));
      }
      if (path === "/drive/v3/files") {
        const q = url.searchParams.get("q") ?? "";
        if (q.startsWith("mimeType='application/vnd.google-apps.folder'")) return json(route, { files: [...files.values()].filter((f) => f.folder).map((f) => ({ id: f.id })) });
        return json(route, { files: [...files.values()].filter((f) => !f.folder && !f.trashed).map(view) });
      }
      const f = files.get(path.split("/")[4]!);
      if (!f) return json(route, { error: { message: "File not found" } }, 404);
      if (req.method() === "DELETE") return (files.delete(f.id), route.fulfill({ status: 204, headers: CORS }));
      if (url.searchParams.get("alt") === "media") return route.fulfill({ status: 200, headers: CORS, contentType: "application/zip", body: f.body });
      return json(route, view(f));
    });
  };
  const uploads = () => [...files.values()].filter((f) => !f.folder);
  /** Another device edits the cloud copy: change the design's name inside it and bump the version. */
  const editCloud = async (name: string) => {
    const f = uploads()[0]!;
    const zip = await JSZip.loadAsync(f.body);
    const doc = JSON.parse(await zip.file("document.json")!.async("string"));
    zip.file("document.json", JSON.stringify({ ...doc, name }));
    f.body = Buffer.from(await zip.generateAsync({ type: "uint8array" }));
    f.version += 1;
  };
  return { install, files, seen, uploads, editCloud };
}

async function configure(page: Page, defaultLocation: "local" | "drive-backup" | "manual-cloud" = "manual-cloud") {
  await page.addInitScript(
    ([id, loc]) => {
      if (!localStorage.getItem("tbcs.storage")) localStorage.setItem("tbcs.storage", JSON.stringify({ googleClientId: id, defaultLocation: loc, googleTokenUrl: "https://oauth2.googleapis.com/token" }));
    },
    [CLIENT_ID, defaultLocation] as const,
  );
}

async function connect(page: Page) {
  await page.goto("/settings/storage");
  await page.getByRole("button", { name: "Connect Google Drive" }).click();
  await page.waitForURL(/\/settings\/storage/);
  await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "connected", { timeout: 30_000 });
}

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
async function syncFromMenu(page: Page) {
  await page.getByTestId("file-menu").click();
  await page.getByRole("menuitem", { name: /Sync with Google Drive/ }).click();
}
const cloudStatus = (page: Page) => page.locator('[data-testid="cloud-status"]:visible');

test.describe("Google Drive connection", () => {
  test("is honest when nothing is set up: no connection, no requests, a disabled Connect button", async ({ page, context }) => {
    const g = createFakeGoogle();
    await g.install(context);
    await page.goto("/settings/storage");
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "unconfigured");
    await expect(page.getByRole("button", { name: "Connect Google Drive" })).toBeDisabled();
    await expect(page.getByRole("radio", { name: /This device only/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("redirect-uri")).toContainText("/auth/google/callback");

    await page.getByLabel("Google OAuth client ID").fill("nonsense");
    await expect(page.getByText(/doesn’t look like a Google client ID/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
    await page.getByLabel("Google OAuth client ID").fill(CLIENT_ID);
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "disconnected");
    await expect(page.getByRole("button", { name: "Connect Google Drive" })).toBeEnabled();
    expect(g.seen.apiCalls + g.seen.authUrls.length + g.seen.tokenBodies.length).toBe(0);
  });

  test("connects with PKCE and the narrow scope, shows the account, and disconnects", async ({ page, context }) => {
    const g = createFakeGoogle();
    await g.install(context);
    await configure(page);
    await connect(page);
    await expect(page.getByTestId("drive-status")).toContainText("me@example.com");

    const auth = g.seen.authUrls[0]!.searchParams;
    expect(auth.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(auth.get("code_challenge_method")).toBe("S256");
    expect(auth.get("response_type")).toBe("code");
    expect(auth.has("client_secret")).toBe(false);
    const token = g.seen.tokenBodies[0]!;
    expect(token.get("grant_type")).toBe("authorization_code");
    expect(token.get("code_verifier")!.length).toBeGreaterThan(40);
    expect(token.has("client_secret")).toBe(false);

    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "disconnected");
    expect(g.seen.revoked).toBe(1);
    await page.reload();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "disconnected");
  });

  test("a forged, replayed or declined sign-in response is rejected and connects nothing", async ({ page, context }) => {
    const g = createFakeGoogle();
    await g.install(context);
    await configure(page);
    await page.goto("/auth/google/callback?code=evil&state=forged");
    await expect(page.getByTestId("oauth-error")).toContainText("didn't match");
    expect(g.seen.tokenBodies).toHaveLength(0);
    await page.goto("/auth/google/callback?error=access_denied&state=x");
    await expect(page.getByTestId("oauth-error")).toContainText("declined");
    await page.goto("/settings/storage");
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "disconnected");
  });
});

test.describe("syncing designs", () => {
  test("a design uploads as a valid .tbcs, shows Synced, then pushes later edits", async ({ page, context }) => {
    const g = createFakeGoogle();
    await g.install(context);
    await configure(page);
    await connect(page);
    await newDesign(page);
    await rename(page, "Cloud design");
    await expect(cloudStatus(page)).toHaveCount(0); // manual mode: nothing implied

    await syncFromMenu(page);
    await expect(page.getByText("Synced with Google Drive.")).toBeVisible();
    await expect(cloudStatus(page)).toContainText("Synced");
    expect(g.uploads()).toHaveLength(1);
    const zip = await JSZip.loadAsync(g.uploads()[0]!.body);
    expect(JSON.parse(await zip.file("manifest.json")!.async("string"))).toMatchObject({ format: "tbcs", project: { name: "Cloud design" } });
    expect(g.uploads()[0]!.name).toBe("Cloud design.tbcs");

    await rename(page, "Cloud design v2");
    await expect(cloudStatus(page)).toContainText("Changes not in cloud");
    await syncFromMenu(page);
    await expect(cloudStatus(page)).toContainText("Synced");
    expect(g.uploads()).toHaveLength(1); // updated in place, not duplicated
    expect(g.uploads()[0]!.version).toBe(2);
    expect(g.uploads()[0]!.name).toBe("Cloud design v2.tbcs");
  });

  test("offline edits stay saved on the device, show as pending, and back up automatically when back online", async ({ page, context }) => {
    const g = createFakeGoogle();
    await g.install(context);
    await configure(page, "drive-backup");
    await connect(page);
    await newDesign(page);
    await rename(page, "Offline design");
    await expect(page.getByTestId("save-status")).toContainText("Saved locally");

    await context.setOffline(true);
    await rename(page, "Offline design edited");
    await expect(page.getByTestId("save-status")).toContainText("Saved locally"); // local saving never needs the network
    await expect(cloudStatus(page)).toContainText("Cloud sync pending");
    expect(g.uploads()).toHaveLength(0);

    await page.waitForTimeout(21_000); // automatic backup is queued ~20 s after you stop editing
    await context.setOffline(false);
    await expect(cloudStatus(page)).toContainText("Synced", { timeout: 40_000 });
    await expect.poll(() => g.uploads().length).toBe(1);
    await expect.poll(async () => JSON.parse(await (await JSZip.loadAsync(g.uploads()[0]!.body)).file("document.json")!.async("string")).name).toBe("Offline design edited");

    await page.goto("/settings/storage");
    await expect(page.getByTestId("sync-count-pending")).toHaveText("0");
    await expect(page.locator('[data-testid="sync-row"][data-state="synced"]')).toHaveCount(1);
  });
});

test.describe("conflicts", () => {
  async function conflicted(page: Page, context: BrowserContext) {
    const g = createFakeGoogle();
    await g.install(context);
    await configure(page);
    await connect(page);
    await newDesign(page);
    await rename(page, "Shared design");
    await syncFromMenu(page);
    await expect(cloudStatus(page)).toContainText("Synced");
    await g.editCloud("Cloud edit");
    await rename(page, "Local edit");
    await syncFromMenu(page);
    await expect(page.getByTestId("conflict-dialog")).toBeVisible();
    await expect(cloudStatus(page)).toContainText("Conflict detected");
    // Nothing was overwritten by detecting the conflict.
    expect(JSON.parse(await (await JSZip.loadAsync(g.uploads()[0]!.body)).file("document.json")!.async("string")).name).toBe("Cloud edit");
    return g;
  }

  test("both changed: nothing is overwritten, and 'Keep this device's version' replaces the cloud copy", async ({ page, context }) => {
    const g = await conflicted(page, context);
    await page.getByRole("button", { name: /Keep this device’s version/ }).click();
    await expect(page.getByText(/Resolved/)).toBeVisible();
    await expect(cloudStatus(page)).toContainText("Synced");
    expect(JSON.parse(await (await JSZip.loadAsync(g.uploads()[0]!.body)).file("document.json")!.async("string")).name).toBe("Local edit");
  });

  test("'Save both' keeps the cloud version as its own design and gives this one a new cloud file", async ({ page, context }) => {
    const g = await conflicted(page, context);
    await page.getByRole("button", { name: /Save both/ }).click();
    await expect(page.getByText(/Resolved/)).toBeVisible();
    expect(g.uploads()).toHaveLength(2);
    await page.goto("/");
    await expect(page.getByText("Local edit (cloud copy)")).toBeVisible();
    await expect(page.getByText("Local edit", { exact: true })).toBeVisible();
  });

  test("'Use the cloud version' replaces this design and keeps a copy of the local one", async ({ page, context }) => {
    await conflicted(page, context);
    await page.getByRole("button", { name: /Use the Google Drive version/ }).click();
    await page.waitForLoadState("load");
    await expect(nameInput(page)).toHaveValue("Cloud edit", { timeout: 30_000 });
    await page.goto("/");
    await expect(page.getByText("Local edit (before cloud restore)")).toBeVisible();
  });
});

test.describe("local-first guarantees", () => {
  test("a failing cloud never blocks or loses local saving", async ({ page, context }) => {
    const g = createFakeGoogle();
    await g.install(context);
    await configure(page);
    await connect(page);
    await newDesign(page);
    await rename(page, "Resilient");
    // The cloud starts rejecting everything.
    await context.route("https://www.googleapis.com/**", (route) => route.fulfill({ status: 503, headers: CORS, contentType: "application/json", body: JSON.stringify({ error: { message: "down" } }) }));
    await syncFromMenu(page);
    await expect(page.getByText(/Couldn't reach Google Drive yet/)).toBeVisible();
    await rename(page, "Resilient, still editing");
    await expect(page.getByTestId("save-status")).toContainText("Saved locally");
    await page.reload();
    await expect(nameInput(page)).toHaveValue("Resilient, still editing");
  });
});

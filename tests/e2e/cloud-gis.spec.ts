import { expect, test } from "@playwright/test";

test.setTimeout(120_000);

const CLIENT_ID = "shared-123.apps.googleusercontent.com";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

/** Google's sign-in script and Drive API are replaced by fakes: nothing here reaches the real Google. */
async function fakeGoogle(page: import("@playwright/test").Page, context: import("@playwright/test").BrowserContext) {
  const seen = { scripts: 0, tokenCalls: 0, hints: [] as string[], scopes: [] as string[], apiAuth: [] as string[] };
  await context.route("https://accounts.google.com/gsi/client", (route) => {
    seen.scripts++;
    return route.fulfill({
      status: 200,
      contentType: "text/javascript",
      headers: CORS,
      body: `window.google={accounts:{oauth2:{initTokenClient:function(c){return{requestAccessToken:function(o){
        (window.__gis=window.__gis||[]).push({scope:c.scope,hint:(o&&o.login_hint)||"",client:c.client_id});
        setTimeout(function(){c.callback({access_token:"GIS-TOKEN",expires_in:3599,scope:c.scope})},20);}}}}}};`,
    });
  });
  await context.route("https://oauth2.googleapis.com/**", (route) => {
    seen.tokenCalls++;
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: "{}" });
  });
  await context.route("https://www.googleapis.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    seen.apiAuth.push(req.headers().authorization ?? "");
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ user: { emailAddress: "shared@example.com" }, files: [] }) });
  });
  return seen;
}

test.describe("Google Drive with the shared client ID (no per-user setup)", () => {
  test("Connect needs no typing: pop-up sign-in, narrow scope, no token server, no secret", async ({ page, context }) => {
    const seen = await fakeGoogle(page, context);
    // Only the build-time shared ID is present, as in production; the user enters nothing.
    await page.addInitScript((id) => localStorage.setItem("tbcs.storage", JSON.stringify({ googleClientId: id, defaultLocation: "manual-cloud", googleTokenUrl: "" })), CLIENT_ID);
    await page.goto("/settings/storage");
    expect(seen.scripts).toBe(0); // Google's script is not loaded until the user clicks
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "disconnected");
    await page.getByRole("button", { name: "Connect Google Drive" }).click();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "connected", { timeout: 30_000 });
    await expect(page.getByTestId("drive-status")).toContainText("shared@example.com");
    expect(seen.scripts).toBe(1);
    expect(seen.tokenCalls).toBe(0);
    const gis = await page.evaluate(() => (window as unknown as { __gis: { scope: string; client: string }[] }).__gis);
    expect(gis).toHaveLength(1);
    expect(gis[0]).toMatchObject({ scope: "https://www.googleapis.com/auth/drive.file", client: CLIENT_ID });
    expect(seen.apiAuth.every((a) => a === "Bearer GIS-TOKEN")).toBe(true);
    await page.reload();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "connected");
  });

  test("when the hour is up it says so plainly and Reconnect works with the account hint", async ({ page, context }) => {
    const seen = await fakeGoogle(page, context);
    await page.addInitScript((id) => localStorage.setItem("tbcs.storage", JSON.stringify({ googleClientId: id, defaultLocation: "manual-cloud", googleTokenUrl: "" })), CLIENT_ID);
    await page.goto("/settings/storage");
    await page.getByRole("button", { name: "Connect Google Drive" }).click();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "connected", { timeout: 30_000 });

    // Age the saved token by an hour, as if time had passed.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("barnabas-studio");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction("providerAuth", "readwrite");
            const store = tx.objectStore("providerAuth");
            const get = store.get("google-drive");
            get.onsuccess = () => {
              const row = get.result as { providerId: string; data: { expiresAt: number } };
              row.data.expiresAt = Date.now() - 1000;
              store.put(row);
            };
            tx.oncomplete = () => (db.close(), resolve());
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.reload();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "expired");
    await expect(page.getByTestId("drive-status")).toContainText("about an hour");
    await page.getByRole("button", { name: "Reconnect Google Drive" }).click();
    await expect(page.getByTestId("drive-status")).toHaveAttribute("data-status", "connected", { timeout: 30_000 });
    const gis = await page.evaluate(() => (window as unknown as { __gis: { hint: string }[] }).__gis);
    expect(gis.at(-1)?.hint).toBe("shared@example.com");
    expect(seen.tokenCalls).toBe(0);
  });
});

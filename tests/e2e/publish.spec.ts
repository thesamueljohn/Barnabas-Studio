import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

test.setTimeout(150_000);

interface Mock {
  configured: boolean;
  signedIn: boolean;
  postStatus: number;
  requests: { path: string; method: string; body?: string }[];
}

/** Stands in for our /api/publish routes (the real ones are unit-tested against a fake Postiz). */
async function mockDesk(page: Page, init: Partial<Mock> = {}) {
  const m: Mock = { configured: true, signedIn: false, postStatus: 200, requests: [], ...init };
  await page.route("**/api/publish/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/api/publish/", "");
    m.requests.push({ path, method: req.method(), body: req.postData() ?? undefined });
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (path === "session") {
      if (req.method() === "POST") {
        if (JSON.parse(req.postData() ?? "{}").passcode !== "grace") return json({ error: "That passcode isn't right.", code: "auth" }, 401);
        m.signedIn = true;
      }
      if (req.method() === "DELETE") m.signedIn = false;
      return json({ configured: m.configured, signedIn: m.configured && m.signedIn });
    }
    if (!m.signedIn) return json({ error: "Enter the team passcode.", code: "auth" }, 401);
    if (path === "channels") return json({ channels: [{ id: "ig1", name: "TBC Instagram", platform: "instagram", profile: "tbc" }, { id: "li1", name: "TBC LinkedIn", platform: "linkedin-page" }] });
    if (path === "upload") return json({ image: { id: `m${m.requests.length}`, path: `https://uploads.example.org/${m.requests.length}.png` } });
    if (path === "posts") return m.postStatus === 200 ? json({ posts: [{ channelId: "ig1", postId: "p1" }] }) : json({ error: "Postiz didn't accept the post: Instagram needs an image.", code: "invalid" }, m.postStatus);
    return json({ error: "not found" }, 404);
  });
  return m;
}

async function newDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Instagram Post/ }).click();
  await page.waitForURL(/\/design\/.+/);
  await expect(page.getByTestId("page-frame")).toBeVisible();
}
async function openDesk(page: Page) {
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("button", { name: /Send to Publishing Desk/ }).click();
  await expect(page.getByTestId("publish-dialog")).toBeVisible();
}
const audit = async (page: Page, label: string) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`), label).toEqual([]);
};

test.describe("Publishing Desk", () => {
  test("says plainly when the server isn't set up, and offers nothing to click", async ({ page }) => {
    await mockDesk(page, { configured: false });
    await newDesign(page);
    await openDesk(page);
    await expect(page.getByTestId("publish-not-configured")).toBeVisible();
    await expect(page.getByTestId("publish-send")).toHaveCount(0);
  });

  test("unlock, choose channels, review, then send a draft; the record shows on /publish", async ({ page }) => {
    const m = await mockDesk(page);
    await newDesign(page);
    await openDesk(page);

    // Wrong passcode first.
    await page.getByLabel("Team passcode").fill("nope");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByRole("alert")).toContainText("isn't right");
    await page.getByLabel("Team passcode").fill("grace");
    await page.getByRole("button", { name: "Unlock" }).click();

    await expect(page.getByText("TBC Instagram")).toBeVisible();
    await audit(page, "publish dialog");
    const send = page.getByTestId("publish-send");
    await expect(send).toBeDisabled(); // no channel chosen yet
    await page.getByLabel(/TBC Instagram/).check();
    await page.getByLabel("Caption").fill("Hello from TBC");
    await expect(page.getByTestId("publish-summary")).toContainText("1 image to TBC Instagram as a draft in Postiz (not published)");

    // Nothing has been uploaded or posted before Send.
    expect(m.requests.filter((r) => r.path === "upload" || r.path === "posts")).toHaveLength(0);
    await send.click();
    await expect(page.getByTestId("publish-dialog")).toBeHidden({ timeout: 30_000 });

    expect(m.requests.filter((r) => r.path === "upload")).toHaveLength(1);
    const posted = m.requests.find((r) => r.path === "posts")!;
    const body = JSON.parse(posted.body!);
    expect(body).toMatchObject({ mode: "draft", channelIds: ["ig1"], caption: "Hello from TBC" });
    expect(body.images).toHaveLength(1);

    await page.goto("/publish");
    await expect(page.getByTestId("publish-record")).toHaveAttribute("data-status", "sent");
    await expect(page.getByTestId("publish-record")).toContainText("Draft in Postiz");
    await audit(page, "publish page");
  });

  test("a rejected post says nothing was posted and is kept as a failed record", async ({ page }) => {
    await mockDesk(page, { signedIn: true, postStatus: 422 });
    await newDesign(page);
    await openDesk(page);
    await page.getByLabel(/TBC Instagram/).check();
    await page.getByTestId("publish-send").click();
    await expect(page.getByTestId("publish-error")).toContainText("Nothing was posted");
    await expect(page.getByTestId("publish-dialog")).toBeVisible();
    await page.goto("/publish");
    await expect(page.getByTestId("publish-record")).toHaveAttribute("data-status", "failed");
  });

  test("scheduling needs a future time", async ({ page }) => {
    await mockDesk(page, { signedIn: true });
    await newDesign(page);
    await openDesk(page);
    await page.getByLabel(/TBC Instagram/).check();
    await page.getByRole("radio", { name: "Schedule" }).click();
    await page.getByLabel("Date and time").fill("2020-01-01T10:00");
    await expect(page.getByText("Pick a time in the future.")).toBeVisible();
    await expect(page.getByTestId("publish-send")).toBeDisabled();
    await page.getByLabel("Date and time").fill("2099-01-01T10:00");
    await expect(page.getByTestId("publish-send")).toBeEnabled();
  });
});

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
    if (path.startsWith("calendar")) {
      const d = new Date();
      d.setHours(15, 0, 0, 0);
      return json({ posts: [{ id: "c1", content: "Hello calendar", publishDate: d.toISOString(), state: "QUEUE", channel: { id: "ig1", name: "TBC Instagram", platform: "instagram" } }, { id: "c2", content: "", publishDate: d.toISOString(), state: "ERROR", error: "Token expired", channel: { id: "li1", name: "TBC LinkedIn", platform: "linkedin-page" } }] });
    }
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
    expect(body).toMatchObject({ mode: "draft", channels: [{ id: "ig1", platform: "instagram" }], caption: "Hello from TBC" });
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

test.describe("calendar and bulk", () => {
  test("the calendar asks Postiz only when told to, then shows posts by state", async ({ page }) => {
    const m = await mockDesk(page, { signedIn: true });
    await page.goto("/publish");
    await expect(page.getByTestId("publish-calendar")).toBeVisible();
    expect(m.requests.filter((r) => r.path.startsWith("calendar"))).toHaveLength(0);
    await page.getByRole("button", { name: "Load this month from Postiz" }).click();
    await expect(page.getByTestId("calendar-post")).toHaveCount(2);
    await expect(page.getByTestId("calendar-post").first()).toHaveAttribute("data-state", "QUEUE");
    await expect(page.getByTestId("calendar-post").nth(1)).toHaveAttribute("title", "Token expired");
    expect(m.requests.filter((r) => r.path.startsWith("calendar"))).toHaveLength(1);
    // Moving to another month shows an empty grid until loaded again.
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByTestId("calendar-post")).toHaveCount(0);
    await audit(page, "calendar");
  });

  async function bulkJob(page: Page, csv: string) {
    await page.goto("/");
    await page.getByRole("button", { name: /Instagram Post/ }).click();
    await page.waitForURL(/\/design\/.+/);
    await expect(page.getByTestId("page-frame")).toBeVisible();
    await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: "Bulk Create" }).click();
    await page.getByLabel("Variable name").fill("quote");
    await page.getByRole("button", { name: "Add {{quote}} as text" }).click();
    await page.getByRole("button", { name: "Create bulk job from this design" }).click();
    await page.waitForURL(/\/bulk\/.+/);
    await page.getByLabel("Paste data").fill(csv);
    await page.getByRole("button", { name: "Import pasted data" }).click();
    await expect(page.getByTestId("variation-card").locator("img").first()).toBeVisible({ timeout: 20_000 });
  }

  test("bulk: one post per variation, caption from a column, spaced schedule", async ({ page }) => {
    const m = await mockDesk(page, { signedIn: true });
    await bulkJob(page, ["quote,caption", "One,Cap one", "Two,Cap two"].join("\n"));
    await page.getByRole("button", { name: /Send to Publishing Desk/ }).click();
    await expect(page.getByLabel("Caption column")).toHaveValue("caption");
    await page.getByLabel(/TBC Instagram/).check();
    await page.getByLabel("Added to every caption").fill("#tbc");
    await expect(page.getByTestId("bulk-publish-summary")).toContainText("2 posts (1 image each) to TBC Instagram, saved as drafts (not published). This uses 4 of");
    expect(m.requests.filter((r) => r.path === "upload" || r.path === "posts")).toHaveLength(0);
    await audit(page, "bulk publish step");
    await page.getByTestId("bulk-publish-send").click();
    await expect(page.getByTestId("bulk-publish-report")).toContainText("2 of 2 saved as drafts", { timeout: 60_000 });
    const posts = m.requests.filter((r) => r.path === "posts").map((r) => JSON.parse(r.body!));
    expect(posts.map((p) => p.caption)).toEqual(["Cap one", "Cap two"].map((c) => [c, "#tbc"].join("\n\n")));
    expect(posts.every((p) => p.mode === "draft")).toBe(true);
    expect(m.requests.filter((r) => r.path === "upload")).toHaveLength(2);
    await page.goto("/publish");
    await expect(page.getByTestId("publish-record")).toHaveCount(2);
  });

  test("bulk: refuses a send that would exceed Postiz's hourly limit", async ({ page }) => {
    const m = await mockDesk(page, { signedIn: true });
    const rows = Array.from({ length: 15 }, (_, i) => `Q${i},C${i}`);
    await bulkJob(page, ["quote,caption", ...rows].join("\n"));
    await page.getByRole("button", { name: /Send to Publishing Desk/ }).click();
    await page.getByLabel(/TBC Instagram/).check();
    await expect(page.getByTestId("bulk-publish-budget")).toContainText("fits 14 variations");
    await expect(page.getByTestId("bulk-publish-send")).toBeDisabled();
    expect(m.requests.filter((r) => r.path === "posts")).toHaveLength(0);
  });
});

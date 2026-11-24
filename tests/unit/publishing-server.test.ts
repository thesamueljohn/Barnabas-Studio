import { beforeEach, describe, expect, it } from "vitest";
import { createPosts, listCalendar, listChannels, signIn, sessionStatus, uploadImage } from "@/lib/publishing/server/handlers";
import { resetAttempts, signSession, verifySession } from "@/lib/publishing/server/session";
import { readConfig, requestsPerHour, settingsFor } from "@/lib/publishing/server/postiz";

const KEY = "super-secret-postiz-key";
const env = { POSTIZ_API_URL: "https://postiz.example.org/api/public/v1/", POSTIZ_API_KEY: KEY, PUBLISH_TEAM_PASSCODE: "grace" };
const ORIGIN = "https://studio.example.org";

interface Call {
  url: string;
  init: RequestInit;
}
function fakePostiz(overrides: Record<string, (c: Call) => Response> = {}) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const c = { url, init };
    calls.push(c);
    const path = url.replace(env.POSTIZ_API_URL.replace(/\/$/, ""), "");
    if (overrides[path]) return overrides[path]!(c);
    if (path === "/integrations")
      return Response.json([
        { id: "ig1", name: "TBC Instagram", identifier: "instagram", profile: "tbc" },
        { id: "li1", name: "TBC LinkedIn", identifier: "linkedin-page" },
        { id: "yt1", name: "TBC YouTube", identifier: "youtube" },
        { id: "x1", name: "Off", identifier: "x", disabled: true },
      ]);
    if (path === "/upload") return Response.json({ id: "m1", path: "https://uploads.example.org/m1.png" });
    if (path === "/posts") return Response.json([{ postId: "p1", integration: "ig1" }]);
    return new Response("nope", { status: 404 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

async function cookie(now = Date.now()) {
  return `tbc_publish=${encodeURIComponent(await signSession("grace", KEY, now))}`;
}
const req = (path: string, init: RequestInit & { cookie?: string } = {}) => new Request(`${ORIGIN}/api/publish/${path}`, { ...init, headers: { ...(init.headers as object), ...(init.cookie ? { cookie: init.cookie } : {}) } });
const postBody = { mode: "draft", channels: [{ id: "ig1", platform: "instagram" }], caption: "Hello", images: [{ id: "m1", path: "https://uploads.example.org/m1.png" }] };

beforeEach(() => resetAttempts());

describe("config", () => {
  it("needs all three settings and an https (or localhost) Postiz URL", () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ ...env, POSTIZ_API_URL: "http://postiz.example.org/api" })).toBeNull();
    expect(readConfig({ ...env, POSTIZ_API_URL: "http://localhost:5000/api/public/v1" })).not.toBeNull();
    expect(readConfig(env)?.baseUrl).toBe("https://postiz.example.org/api/public/v1");
  });
  it("takes the hourly Postiz budget from the environment, defaulting to Postiz Cloud's 30", async () => {
    expect(requestsPerHour({})).toBe(30);
    expect(requestsPerHour({ POSTIZ_REQUESTS_PER_HOUR: "600" })).toBe(600);
    expect(requestsPerHour({ POSTIZ_REQUESTS_PER_HOUR: "abc" })).toBe(30);
    expect(requestsPerHour({ POSTIZ_REQUESTS_PER_HOUR: "1" })).toBe(30);
    const res = await sessionStatus(req("session"), { env: { ...env, POSTIZ_REQUESTS_PER_HOUR: "600" } });
    expect((await res.json()).requestsPerHour).toBe(600);
  });
  it("reports 'not set up' instead of failing", async () => {
    const res = await sessionStatus(req("session"), { env: {} });
    expect(await res.json()).toEqual({ configured: false, signedIn: false });
    expect((await listChannels(req("channels"), { env: {} })).status).toBe(503);
  });
});

describe("passcode session", () => {
  it("accepts the right passcode and sets an httpOnly strict cookie", async () => {
    const res = await signIn(req("session", { method: "POST", body: JSON.stringify({ passcode: "grace" }) }), { env });
    expect(res.status).toBe(200);
    const set = res.headers.get("set-cookie")!;
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Strict/);
    expect(set).toMatch(/Secure/);
    expect(set).not.toContain(KEY);
  });
  it("rejects a wrong passcode and throttles repeated guesses", async () => {
    const wrong = () => signIn(req("session", { method: "POST", body: JSON.stringify({ passcode: "nope" }) }), { env });
    expect((await wrong()).status).toBe(401);
    for (let i = 0; i < 10; i++) await wrong();
    expect((await wrong()).status).toBe(429);
  });
  it("rejects a cross-site sign-in", async () => {
    const r = new Request(`${ORIGIN}/api/publish/session`, { method: "POST", headers: { origin: "https://evil.example" }, body: JSON.stringify({ passcode: "grace" }) });
    expect((await signIn(r, { env })).status).toBe(403);
  });
  it("tokens expire and can't be forged", async () => {
    const now = 1_700_000_000_000;
    const t = await signSession("grace", KEY, now);
    expect(await verifySession(t, "grace", KEY, now + 1000)).toBe(true);
    expect(await verifySession(t, "grace", KEY, now + 9 * 3600_000)).toBe(false);
    expect(await verifySession(t, "other", KEY, now + 1000)).toBe(false);
    expect(await verifySession(t.replace(/.$/, "0"), "grace", KEY, now + 1000)).toBe(false);
    expect(await verifySession(undefined, "grace", KEY)).toBe(false);
  });
});

describe("channels", () => {
  it("requires sign-in", async () => {
    const { f, calls } = fakePostiz();
    expect((await listChannels(req("channels"), { env, fetch: f })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it("lists only enabled, supported channels and never leaks the key", async () => {
    const { f, calls } = fakePostiz();
    const res = await listChannels(req("channels", { cookie: await cookie() }), { env, fetch: f });
    const text = await res.text();
    expect(JSON.parse(text).channels.map((c: { id: string }) => c.id)).toEqual(["ig1", "li1"]);
    expect(text).not.toContain(KEY);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(KEY); // raw key, no "Bearer"
  });
  it("maps Postiz rate limiting and bad keys to friendly errors", async () => {
    const limited = fakePostiz({ "/integrations": () => new Response("", { status: 429 }) });
    const a = await listChannels(req("channels", { cookie: await cookie() }), { env, fetch: limited.f });
    expect(a.status).toBe(429);
    const bad = fakePostiz({ "/integrations": () => new Response("", { status: 401 }) });
    const b = await listChannels(req("channels", { cookie: await cookie() }), { env, fetch: bad.f });
    expect((await b.json()).error).toMatch(/API key/);
  });
});

describe("upload", () => {
  const form = (blob: Blob) => {
    const f = new FormData();
    f.append("file", blob, "page.png");
    return f;
  };
  it("forwards one image to Postiz", async () => {
    const { f, calls } = fakePostiz();
    const res = await uploadImage(req("upload", { method: "POST", body: form(new Blob(["x"], { type: "image/png" })), cookie: await cookie() }), { env, fetch: f });
    expect((await res.json()).image).toEqual({ id: "m1", path: "https://uploads.example.org/m1.png" });
    expect(calls).toHaveLength(1);
  });
  it("refuses non-images and oversized files without calling Postiz", async () => {
    const { f, calls } = fakePostiz();
    const c = await cookie();
    const pdf = await uploadImage(req("upload", { method: "POST", body: form(new Blob(["x"], { type: "application/pdf" })), cookie: c }), { env, fetch: f });
    expect(pdf.status).toBe(415);
    const big = await uploadImage(req("upload", { method: "POST", body: form(new Blob([new Uint8Array(5 * 1024 * 1024)], { type: "image/png" })), cookie: c }), { env, fetch: f });
    expect(big.status).toBe(413);
    expect(calls).toHaveLength(0);
  });
});

describe("create posts", () => {
  const send = async (body: unknown, extra: Partial<Parameters<typeof createPosts>[1]> = {}, f = fakePostiz()) => ({
    res: await createPosts(req("posts", { method: "POST", body: JSON.stringify(body), cookie: await cookie() }), { env, fetch: f.f, ...extra }),
    calls: f.calls,
  });
  it("creates a draft with the settings Postiz needs, in a single Postiz request", async () => {
    const { res, calls } = await send(postBody);
    expect(calls).toHaveLength(1); // no channel lookup: the rate limit is only about 30 requests an hour
    expect(res.status).toBe(200);
    const sent = JSON.parse(calls.find((c) => c.url.endsWith("/posts"))!.init.body as string);
    expect(sent.type).toBe("draft");
    expect(sent.posts[0]).toMatchObject({ integration: { id: "ig1" }, settings: { __type: "instagram", post_type: "post" }, value: [{ content: "Hello", image: [{ id: "m1" }] }] });
  });
  it("schedules with an ISO time, and refuses the past or a missing time", async () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    expect((await send({ ...postBody, mode: "schedule", scheduledAt: future })).res.status).toBe(200);
    expect((await send({ ...postBody, mode: "schedule", scheduledAt: new Date(Date.now() - 3600_000).toISOString() })).res.status).toBe(400);
    expect((await send({ ...postBody, mode: "schedule" })).res.status).toBe(400);
  });
  it("never allows an immediate 'now' post", async () => {
    const { res, calls } = await send({ ...postBody, mode: "now" });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
  it("rejects empty posts, unsupported platforms and unsigned requests", async () => {
    expect((await send({ ...postBody, caption: "", images: [] })).res.status).toBe(400);
    expect((await send({ ...postBody, channels: [{ id: "zzz", platform: "myspace" }] })).res.status).toBe(400);
    const anon = await createPosts(req("posts", { method: "POST", body: JSON.stringify(postBody) }), { env, fetch: fakePostiz().f });
    expect(anon.status).toBe(401);
  });
  it("sets a LinkedIn carousel only for several images", () => {
    expect(settingsFor("linkedin-page", 3)).toMatchObject({ post_as_images_carousel: true });
    expect(settingsFor("linkedin-page", 1)).toMatchObject({ post_as_images_carousel: false });
  });
});

describe("calendar", () => {
  const range = "start=2026-12-01T00:00:00Z&end=2026-12-31T00:00:00Z";
  const get = async (q: string, f = fakePostiz()) => ({ res: await listCalendar(req(`calendar?${q}`, { cookie: await cookie() }), { env, fetch: f.f }), calls: f.calls });
  it("lists posts with their state, channel and a clean caption", async () => {
    const f = fakePostiz({
      "/posts?startDate=2026-12-01T00%3A00%3A00.000Z&endDate=2026-12-31T00%3A00%3A00.000Z": () =>
        Response.json({ posts: [{ id: "p1", content: "<p>Hello</p>", publishDate: "2026-12-05T10:00:00.000Z", state: "QUEUE", integration: { id: "ig1", name: "TBC Instagram", providerIdentifier: "instagram" }, releaseURL: "javascript:alert(1)" }, { id: "p2", state: "WEIRD", publishDate: "2026-12-06T10:00:00.000Z" }] }),
    });
    const { res } = await get(range, f);
    const { posts } = await res.json();
    expect(posts).toHaveLength(1); // unknown states are dropped
    expect(posts[0]).toMatchObject({ id: "p1", content: "Hello", state: "QUEUE", channel: { name: "TBC Instagram", platform: "instagram" } });
    expect(posts[0].releaseURL).toBeUndefined(); // only https links pass through
  });
  it("refuses a missing, reversed or huge range without calling Postiz, and needs sign-in", async () => {
    const f = fakePostiz();
    expect((await get("start=x&end=y", f)).res.status).toBe(400);
    expect((await get("start=2026-12-31T00:00:00Z&end=2026-12-01T00:00:00Z", f)).res.status).toBe(400);
    expect((await get("start=2020-01-01T00:00:00Z&end=2026-01-01T00:00:00Z", f)).res.status).toBe(400);
    expect(f.calls).toHaveLength(0);
    expect((await listCalendar(req(`calendar?${range}`), { env, fetch: f.f })).status).toBe(401);
  });
});

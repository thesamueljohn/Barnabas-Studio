import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { idFromPath, resolveRouteId, SHELL_ID } from "@/lib/pwa/route-id";
import { buildServiceWorker } from "../../scripts/build-sw.mjs";

describe("route ids from the address bar", () => {
  it("reads the id for the matching segment only", () => {
    expect(idFromPath("/design/abc123", "design")).toBe("abc123");
    expect(idFromPath("/design/abc123/", "design")).toBe("abc123");
    expect(idFromPath("/bulk/xyz", "bulk")).toBe("xyz");
    expect(idFromPath("/bulk/xyz", "design")).toBeNull();
    expect(idFromPath("/design/a/b", "design")).toBeNull();
    expect(idFromPath("/design/", "design")).toBeNull();
    expect(idFromPath("/", "design")).toBeNull();
  });
  it("decodes ids and survives malformed encoding", () => {
    expect(idFromPath("/design/a%20b", "design")).toBe("a b");
    expect(idFromPath("/design/%E0%A4%A", "design")).toBeNull();
  });
  it("only replaces the offline placeholder", () => {
    expect(resolveRouteId("real", "design", "/design/other")).toBe("real"); // client-side navigation: the route's id wins
    expect(resolveRouteId(SHELL_ID, "design", "/design/abc")).toBe("abc");
    expect(resolveRouteId(SHELL_ID, "design", "/somewhere")).toBe(SHELL_ID);
  });
});

describe("service worker build", () => {
  const template = readFileSync(join(__dirname, "../../scripts/sw.template.js"), "utf8");
  it("stamps the build id and the sorted asset list", () => {
    const src = buildServiceWorker(template, { buildId: "abc_123-X", assets: ["/_next/static/b.js", "/_next/static/a.css"] });
    expect(src).toContain('const VERSION = "abc_123-X"');
    expect(src.indexOf("a.css")).toBeLessThan(src.indexOf("b.js"));
    expect(src).not.toContain("__BUILD_ID__");
    expect(src).not.toContain("__STATIC_ASSETS__");
    expect(() => new vm.Script(src)).not.toThrow(); // valid JavaScript
  });
  it("refuses a build id that could break out of the string", () => {
    expect(() => buildServiceWorker(template, { buildId: '1"; evil()', assets: [] })).toThrow();
  });
});

// ---- run the real worker source against a faked service-worker environment ------------------------------
const BASE = "http://localhost";
const abs = (u: string) => new URL(u, BASE).href;

function makeWorld(buildId = "v1", assets = ["/_next/static/a.js", "/_next/static/b.css"]) {
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const stores = new Map<string, Map<string, Response>>();
  const network = new Map<string, Response | Error>();
  let online = true;
  const requested: string[] = [];

  const keyOf = (r: RequestInfo | URL) => abs(typeof r === "string" ? r : r instanceof URL ? r.href : r.url);
  const makeCache = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      match: async (r: RequestInfo) => store.get(keyOf(r))?.clone(),
      put: async (r: RequestInfo, res: Response) => void store.set(keyOf(r), res),
      addAll: async (reqs: Request[]) => {
        for (const r of reqs) {
          const res = await doFetch(r);
          if (!res.ok) throw new Error(`addAll failed for ${r.url}`);
          store.set(keyOf(r), res);
        }
      },
    };
  };
  const doFetch = async (r: RequestInfo) => {
    const k = keyOf(r);
    requested.push(new URL(k).pathname);
    if (!online) throw new TypeError("Failed to fetch");
    const hit = network.get(new URL(k).pathname);
    if (hit instanceof Error) throw hit;
    return (hit ?? new Response("not found", { status: 404 })).clone();
  };

  class Req extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(typeof input === "string" ? abs(input) : input, init);
    }
  }
  const sandbox = {
    self: {
      location: new URL(BASE),
      addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
      skipWaiting: vi.fn(async () => undefined),
      clients: { claim: vi.fn(async () => undefined) },
    },
    caches: {
      open: async (n: string) => makeCache(n),
      keys: async () => [...stores.keys()],
      delete: async (n: string) => stores.delete(n),
    },
    fetch: doFetch,
    Request: Req,
    Response,
    URL,
    setTimeout,
    clearTimeout,
    Promise,
  };
  const source = buildServiceWorker(readFileSync(join(__dirname, "../../scripts/sw.template.js"), "utf8"), { buildId, assets });
  vm.runInNewContext(source, sandbox);

  const fire = async (type: string, init: Record<string, unknown> = {}) => {
    const waits: Promise<unknown>[] = [];
    let responded: Promise<Response> | undefined;
    const event = { ...init, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (responded = p) };
    for (const fn of listeners[type] ?? []) fn(event);
    await Promise.all(waits);
    return responded ? await responded : undefined;
  };
  const html = (text: string, status = 200) => new Response(text, { status, headers: { "content-type": "text/html" } });
  const serveAll = () => {
    for (const a of assets) network.set(a, new Response(`asset ${a}`));
    for (const p of ["/", "/templates", "/brand", "/bulk", "/settings/appearance", "/settings/fonts", "/settings/storage", "/settings/app", "/publish", "/design/_shell", "/bulk/_shell"]) network.set(p, html(`page ${p}`));
  };
  const nav = (path: string, method = "GET") =>
    fire("fetch", { request: Object.assign(new Req(path, { method }), {}) as unknown as Request });
  return { fire, nav, network, stores, setOnline: (v: boolean) => (online = v), requested, sandbox, serveAll, html, listeners };
}

/** A navigation request: Node's Request has no `mode`, so give it one. */
function navRequest(path: string, mode: RequestMode = "navigate") {
  const r = new Request(abs(path));
  return new Proxy(r, { get: (t, p) => (p === "mode" ? mode : Reflect.get(t, p) as unknown) });
}
const text = async (r: Response | undefined) => (r ? r.text() : undefined);

describe("service worker behaviour", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => void vi.useRealTimers());

  it("install caches every static file and the shell pages, then takes over", async () => {
    const w = makeWorld("v1");
    w.serveAll();
    await w.fire("install");
    const cache = w.stores.get("barnabas-shell-v1")!;
    expect([...cache.keys()].map((k) => new URL(k).pathname).sort()).toEqual(
      ["/", "/_next/static/a.js", "/_next/static/b.css", "/bulk", "/bulk/_shell", "/brand", "/design/_shell", "/settings/appearance", "/settings/fonts", "/settings/storage", "/settings/app", "/publish", "/templates"].sort(),
    );
    expect(w.sandbox.self.skipWaiting).toHaveBeenCalled();
  });
  it("install fails if a static file can't be fetched (never a half-cached build) or if the home page can't", async () => {
    const a = makeWorld();
    a.serveAll();
    a.network.set("/_next/static/b.css", new Response("x", { status: 500 }));
    await expect(a.fire("install")).rejects.toThrow();
    const b = makeWorld();
    b.serveAll();
    b.network.delete("/");
    await expect(b.fire("install")).rejects.toThrow(/home page/);
  });
  it("install still succeeds when only an optional shell page is missing", async () => {
    const w = makeWorld();
    w.serveAll();
    w.network.delete("/bulk/_shell");
    await expect(w.fire("install")).resolves.toBeUndefined();
  });
  it("activate removes caches of other builds, keeping the current one and unrelated caches", async () => {
    const w = makeWorld("v2");
    w.serveAll();
    await w.sandbox.caches.open("barnabas-shell-v1");
    await w.sandbox.caches.open("barnabas-bgremoval-v1"); // the model cache belongs to the app, not this worker
    await w.fire("install");
    await w.fire("activate");
    expect([...w.stores.keys()].sort()).toEqual(["barnabas-bgremoval-v1", "barnabas-shell-v2"]);
    expect(w.sandbox.self.clients.claim).toHaveBeenCalled();
  });

  it("serves static files from the cache with no network, and stores new ones", async () => {
    const w = makeWorld();
    w.serveAll();
    await w.fire("install");
    w.setOnline(false);
    const hit = await w.fire("fetch", { request: new Request(abs("/_next/static/a.js")) });
    expect(await text(hit)).toBe("asset /_next/static/a.js");

    w.setOnline(true);
    w.network.set("/_next/static/c.js", new Response("late chunk"));
    expect(await text(await w.fire("fetch", { request: new Request(abs("/_next/static/c.js")) }))).toBe("late chunk");
    w.setOnline(false);
    expect(await text(await w.fire("fetch", { request: new Request(abs("/_next/static/c.js")) }))).toBe("late chunk");
  });

  it("pages are network-first, and keep the cached shell fresh", async () => {
    const w = makeWorld();
    w.serveAll();
    await w.fire("install");
    w.network.set("/templates", w.html("new templates page"));
    const res = await w.fire("fetch", { request: navRequest("/templates") });
    expect(await text(res)).toBe("new templates page");
    await Promise.resolve();
    w.setOnline(false);
    expect(await text(await w.fire("fetch", { request: navRequest("/templates") }))).toBe("new templates page"); // the refreshed copy
  });

  it("offline, every route opens: exact page, project URLs via the shells, anything else via home", async () => {
    const w = makeWorld();
    w.serveAll();
    await w.fire("install");
    w.setOnline(false);
    const get = async (p: string) => text(await w.fire("fetch", { request: navRequest(p) }));
    expect(await get("/brand")).toBe("page /brand");
    expect(await get("/design/abc123")).toBe("page /design/_shell");
    expect(await get("/bulk/job9")).toBe("page /bulk/_shell");
    expect(await get("/no/such/page")).toBe("page /");
  });

  it("per-project pages are not stored one by one", async () => {
    const w = makeWorld();
    w.serveAll();
    await w.fire("install");
    w.network.set("/design/abc123", w.html("server page for abc123"));
    expect(await text(await w.fire("fetch", { request: navRequest("/design/abc123") }))).toBe("server page for abc123");
    await Promise.resolve();
    expect([...w.stores.get("barnabas-shell-v1")!.keys()].some((k) => k.endsWith("/design/abc123"))).toBe(false);
  });

  it("a hung network falls back to the cache after the timeout instead of waiting forever", async () => {
    const w = makeWorld();
    w.serveAll();
    await w.fire("install");
    w.network.set("/brand", new Error("never mind"));
    w.sandbox.fetch = () => new Promise<Response>(() => undefined); // never settles
    const pending = w.fire("fetch", { request: navRequest("/brand") });
    await vi.advanceTimersByTimeAsync(4100);
    expect(await text(await pending)).toBe("page /brand");
  });

  it("with nothing cached it answers with a plain offline page rather than failing silently", async () => {
    const w = makeWorld();
    w.setOnline(false);
    const res = await w.fire("fetch", { request: navRequest("/") });
    expect(res!.status).toBe(503);
    expect(await res!.text()).toContain("isn't available offline yet");
  });

  it("leaves other traffic alone: non-GET, cross-origin, models, vendor files and non-navigation requests", async () => {
    const w = makeWorld();
    w.serveAll();
    await w.fire("install");
    const untouched = async (req: Request) => (await w.fire("fetch", { request: req })) === undefined;
    expect(await untouched(new Request(abs("/design/x"), { method: "POST", body: "x" }))).toBe(true);
    expect(await untouched(new Request("https://elsewhere.example/_next/static/a.js"))).toBe(true);
    expect(await untouched(new Request(abs("/models/u2netp-1.onnx")))).toBe(true);
    expect(await untouched(new Request(abs("/vendor/ort/ort.wasm.bundle.min.mjs")))).toBe(true);
    expect(await untouched(navRequest("/design/x?_rsc=abc", "cors") as Request)).toBe(true);
  });
});

import { describe, expect, it, vi } from "vitest";
import { GOOGLE_FONTS, findGoogleFont, googleFontsPageUrl } from "@/lib/fonts/google/catalog";
import { buildCssUrl, parseFontFaceCss, selectFaces } from "@/lib/fonts/google/css";
import { GoogleFontError, MAX_FACE_BYTES, installGoogleFont } from "@/lib/fonts/google/install";
import { findMissingFonts } from "@/lib/fonts/missing";
import type { AssetMeta, AssetRepository } from "@/lib/persistence/repository";

// registry pulls in next/font (build-time only); the installer is exercised with injected validate/register.
vi.mock("@/lib/fonts/registry", () => ({ activateFace: vi.fn(), deactivateFace: vi.fn(), loadFace: vi.fn() }));

const woff2 = (n = 16) => {
  const b = new Uint8Array(n);
  b.set([0x77, 0x4f, 0x46, 0x32]);
  return b.buffer;
};

const face = (subset: string, weight: number, style: string, url: string, format = "woff2") =>
  `/* ${subset} */\n@font-face {\n  font-family: 'Foo';\n  font-style: ${style};\n  font-weight: ${weight};\n  font-display: swap;\n  src: url(${url}) format('${format}');\n  unicode-range: U+0000-00FF;\n}\n`;

const G = "https://fonts.gstatic.com/s/foo/v1/";
const CSS = [face("cyrillic", 400, "normal", `${G}c.woff2`), face("latin-ext", 400, "normal", `${G}le.woff2`), face("latin", 400, "normal", `${G}l.woff2`), face("latin", 700, "italic", `${G}li.woff2`)].join("");

function memoryRepo() {
  const rows = new Map<string, AssetMeta>();
  let n = 0;
  const repo: AssetRepository = {
    async add(meta) {
      const m = { ...meta, id: `a${++n}`, createdAt: n } as AssetMeta;
      rows.set(m.id, m);
      return m;
    },
    async get() {
      return null;
    },
    async list() {
      return [...rows.values()];
    },
    async remove(id) {
      rows.delete(id);
    },
  };
  return { repo, rows };
}

function fakeFetch(css: string, files: Record<string, ArrayBuffer | number> = {}) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.startsWith("https://fonts.googleapis.com/")) return new Response(css, { status: 200 });
    const f = files[u];
    if (typeof f === "number") return new Response("no", { status: f });
    return new Response(f ?? woff2(), { status: 200 });
  }) as unknown as typeof fetch;
}

const entry = { family: "Foo", category: "sans", weights: [400, 700], italic: true } as const;
const ok = { validate: async () => undefined, register: async () => undefined };

describe("google fonts catalog", () => {
  it("has unique families, sane weights, and every category used", () => {
    const names = GOOGLE_FONTS.map((f) => f.family.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const f of GOOGLE_FONTS) {
      expect(f.weights.length).toBeGreaterThan(0);
      for (const w of f.weights) expect(w >= 100 && w <= 900 && w % 100 === 0).toBe(true);
    }
    expect(findGoogleFont("open sans")?.family).toBe("Open Sans");
    expect(findGoogleFont("Nope")).toBeUndefined();
    expect(googleFontsPageUrl("Open Sans")).toBe("https://fonts.google.com/specimen/Open+Sans");
  });
});

describe("css building and parsing", () => {
  it("builds CSS2 URLs for static and italic families", () => {
    expect(buildCssUrl({ family: "Open Sans", category: "sans", weights: [700, 400], italic: false })).toBe("https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;700&display=swap");
    expect(buildCssUrl(entry)).toBe("https://fonts.googleapis.com/css2?family=Foo:ital,wght@0,400;0,700;1,400;1,700&display=swap");
  });

  it("parses faces and keeps only latin subsets", () => {
    const all = parseFontFaceCss(CSS);
    expect(all).toHaveLength(4);
    expect(all[3]).toMatchObject({ subset: "latin", weight: 700, italic: true, unicodeRange: "U+0000-00FF" });
    expect(selectFaces(all).map((f) => f.subset)).toEqual(["latin-ext", "latin", "latin"]);
  });

  it("never trusts foreign hosts or non-woff2 sources", () => {
    const bad = face("latin", 400, "normal", "https://evil.example/x.woff2") + face("latin", 500, "normal", `${G}x.ttf`, "truetype") + face("latin", 600, "normal", "http://fonts.gstatic.com/x.woff2");
    expect(parseFontFaceCss(bad)).toEqual([]);
  });
});

describe("installGoogleFont", () => {
  it("stores one asset per face with descriptors, and reports progress", async () => {
    const { repo, rows } = memoryRepo();
    const progress: number[] = [];
    const added = await installGoogleFont(entry, [], { fetch: fakeFetch(CSS), repo, ...ok, onProgress: (d) => progress.push(d) });
    expect(added).toHaveLength(3);
    expect(rows.size).toBe(3);
    expect([...rows.values()].every((r) => r.name === "Foo" && r.kind === "font" && r.fontSource === "google")).toBe(true);
    expect(progress).toEqual([1, 2, 3]);
  });

  it("sends no credentials or referrer to Google", async () => {
    const f = fakeFetch(CSS);
    await installGoogleFont(entry, [], { fetch: f, repo: memoryRepo().repo, ...ok });
    for (const call of (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls) expect(call[1]).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
  });

  it("is all-or-nothing when a download fails, leaving nothing stored", async () => {
    const { repo, rows } = memoryRepo();
    await expect(installGoogleFont(entry, [], { fetch: fakeFetch(CSS, { [`${G}li.woff2`]: 500 }), repo, ...ok })).rejects.toThrow(/interrupted/);
    expect(rows.size).toBe(0);
  });

  it("rolls back stored faces if saving fails part way", async () => {
    const { repo, rows } = memoryRepo();
    const add = repo.add.bind(repo);
    let calls = 0;
    repo.add = async (m, b) => {
      if (++calls === 3) throw new Error("quota");
      return add(m, b);
    };
    await expect(installGoogleFont(entry, [], { fetch: fakeFetch(CSS), repo, ...ok })).rejects.toBeInstanceOf(GoogleFontError);
    expect(rows.size).toBe(0);
  });

  it("rejects files that aren't WOFF2 and oversized files", async () => {
    const html = new TextEncoder().encode("<html>nope</html>").buffer;
    await expect(installGoogleFont(entry, [], { fetch: fakeFetch(CSS, { [`${G}l.woff2`]: html }), repo: memoryRepo().repo, ...ok })).rejects.toThrow(/unexpected file/);
    await expect(installGoogleFont(entry, [], { fetch: fakeFetch(CSS, { [`${G}l.woff2`]: woff2(MAX_FACE_BYTES + 1) }), repo: memoryRepo().repo, ...ok })).rejects.toThrow(/safety limit/);
  });

  it("rejects a file the font parser can't read", async () => {
    const { repo, rows } = memoryRepo();
    await expect(installGoogleFont(entry, [], { fetch: fakeFetch(CSS), repo, validate: async () => Promise.reject(new Error("bad")), register: async () => undefined })).rejects.toThrow(/couldn't be read/);
    expect(rows.size).toBe(0);
  });

  it("reports offline / unreachable and unknown-family errors clearly", async () => {
    const offline = (async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    await expect(installGoogleFont(entry, [], { fetch: offline, repo: memoryRepo().repo, ...ok })).rejects.toThrow(/Couldn't reach Google Fonts/);
    const notFound = (async () => new Response("x", { status: 400 })) as unknown as typeof fetch;
    await expect(installGoogleFont(entry, [], { fetch: notFound, repo: memoryRepo().repo, ...ok })).rejects.toThrow(/HTTP 400/);
    await expect(installGoogleFont(entry, [], { fetch: fakeFetch("/* nothing */"), repo: memoryRepo().repo, ...ok })).rejects.toThrow(/no usable files/);
  });

  it("replaces a previous install only after the new one is stored", async () => {
    const { repo, rows } = memoryRepo();
    const first = await installGoogleFont(entry, [], { fetch: fakeFetch(CSS), repo, ...ok });
    const second = await installGoogleFont(entry, first, { fetch: fakeFetch(CSS), repo, ...ok });
    expect(rows.size).toBe(3);
    expect(second.every((m) => !first.some((f) => f.id === m.id))).toBe(true);
  });
});

describe("findMissingFonts", () => {
  const text = (fontFamily: string) => ({ type: "text", fontFamily }) as never;
  const project = { pages: [{ elements: [text("Inter"), text("Roboto"), text("Mystery Font"), text("Roboto")] }, { elements: [{ type: "shape" } as never] }] } as never;

  it("lists unavailable families once, sorted, flagging installable ones", () => {
    const missing = findMissingFonts(project, (f) => f === "Inter");
    expect(missing).toEqual([
      { family: "Mystery Font", installable: false },
      { family: "Roboto", installable: true },
    ]);
  });

  it("is empty when everything is available", () => {
    expect(findMissingFonts(project, () => true)).toEqual([]);
  });
});

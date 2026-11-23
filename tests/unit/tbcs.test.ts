import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { createProject } from "@/lib/document/factories";
import type { Project } from "@/lib/document/schema";
import type { AssetMeta, AssetRecord, AssetRepository, ProjectRepository } from "@/lib/persistence/repository";
import { collectFontFamilies, collectImageAssetIds, remapAssetIds } from "@/lib/tbcs/collect";
import { LIMITS, TBCS_FORMAT_VERSION, TbcsError } from "@/lib/tbcs/format";
import { importParsedTbcs, type ImportDeps } from "@/lib/tbcs/import";
import { parseTbcs } from "@/lib/tbcs/read";
import { buildTbcs, sha256Hex } from "@/lib/tbcs/write";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 9, 9, 9, 9]);

const base = { x: 0, y: 0, width: 100, height: 100, rotation: 0, opacity: 1, locked: false, hidden: false, name: "n" };
function projectWithAssets(): Project {
  const p = createProject({ name: "My design", width: 1080, height: 1080 });
  p.pages[0]!.background = { kind: "image", assetId: "bg1" };
  p.pages[0]!.elements = [
    { ...base, id: "e1", type: "image", assetId: "img1", bgRemoved: { originalAssetId: "img0" } },
    { ...base, id: "e2", type: "text", text: "Hi", fontFamily: "Roboto", fontSize: 20, fontWeight: 400, italic: false, underline: false, align: "left", lineHeight: 1.2, letterSpacing: 0, color: "#000000" },
    { ...base, id: "e3", type: "text", text: "Hi", fontFamily: "Inter", fontSize: 20, fontWeight: 400, italic: false, underline: false, align: "left", lineHeight: 1.2, letterSpacing: 0, color: "#000000" },
  ] as never;
  return p;
}

function memAssets(records: AssetRecord[] = []) {
  const rows = new Map(records.map((r) => [r.id, r]));
  let n = 0;
  const repo: AssetRepository = {
    async add(meta, blob) {
      const m = { ...meta, id: `new${++n}`, createdAt: 1 } as AssetMeta;
      rows.set(m.id, { ...m, blob });
      return m;
    },
    async get(id) {
      return rows.get(id) ?? null;
    },
    async list(kind) {
      return [...rows.values()].filter((r) => r.kind === kind);
    },
    async remove(id) {
      rows.delete(id);
    },
  };
  return { repo, rows };
}
const rec = (id: string, kind: "image" | "font", mime: string, bytes: Uint8Array, extra: Partial<AssetRecord> = {}): AssetRecord => ({ id, kind, name: id, mime, size: bytes.byteLength, createdAt: 1, blob: new Blob([bytes as BlobPart], { type: mime }), ...extra });

const stored = () => [
  rec("bg1", "image", "image/png", PNG, { width: 10, height: 10 }),
  rec("img1", "image", "image/png", PNG, { width: 10, height: 10 }),
  rec("img0", "image", "image/png", PNG, { width: 10, height: 10 }),
  rec("f1", "font", "font/woff2", WOFF2, { name: "Roboto", fontSource: "google", fontWeight: 400, fontItalic: false, fontSubset: "latin" }),
  rec("f2", "font", "font/woff2", WOFF2, { name: "Unrelated", fontSource: "upload" }),
];

async function write(project = projectWithAssets(), records = stored()) {
  const { repo } = memAssets(records);
  return buildTbcs(project, { getAsset: (id) => repo.get(id), listFonts: () => repo.list("font"), isBundledFamily: (f) => f === "Inter", now: () => 123 });
}

/** Build a hand-made archive for hostile-file tests. */
async function zipOf(files: Record<string, string | Uint8Array>): Promise<Uint8Array> {
  const z = new JSZip();
  for (const [name, data] of Object.entries(files)) z.file(name, data);
  return z.generateAsync({ type: "uint8array" });
}
async function goodFiles() {
  const r = await write();
  const z = await JSZip.loadAsync(await r.blob.arrayBuffer());
  const out: Record<string, string | Uint8Array> = {};
  for (const name of Object.keys(z.files)) if (!z.files[name]!.dir) out[name] = name.endsWith(".json") ? await z.file(name)!.async("string") : await z.file(name)!.async("uint8array");
  return out;
}
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof TbcsError ? e.code : `other:${String(e)}`;
  }
  return "no-error";
};

describe("collect / remap", () => {
  it("finds every image reference and font family", () => {
    const p = projectWithAssets();
    expect(collectImageAssetIds(p).sort()).toEqual(["bg1", "img0", "img1"]);
    expect(collectFontFamilies(p).sort()).toEqual(["Inter", "Roboto"]);
  });
  it("remaps ids without mutating the original", () => {
    const p = projectWithAssets();
    const copy = remapAssetIds(p, new Map([["img1", "X"], ["img0", "Y"], ["bg1", "Z"]]));
    expect(collectImageAssetIds(copy).sort()).toEqual(["X", "Y", "Z"]);
    expect(collectImageAssetIds(p).sort()).toEqual(["bg1", "img0", "img1"]);
  });
});

describe("writing", () => {
  it("bundles used images and non-bundled used fonts only, with checksums", async () => {
    const r = await write();
    expect(r.manifest.formatVersion).toBe(TBCS_FORMAT_VERSION);
    expect(r.manifest.assets.map((a) => a.id).sort()).toEqual(["bg1", "f1", "img0", "img1"]); // "Unrelated" font and bundled Inter are not included
    expect(r.manifest.assets.find((a) => a.id === "f1")?.font).toMatchObject({ source: "google", weight: 400, subset: "latin" });
    expect(r.manifest.assets.every((a) => /^[0-9a-f]{64}$/.test(a.sha256))).toBe(true);
    expect(r.missingAssets).toEqual([]);
    expect(r.missingFonts).toEqual([]);
  });

  it("still writes when an image or font isn't on this device, and says so", async () => {
    const r = await write(projectWithAssets(), stored().filter((x) => x.id !== "img1" && x.id !== "f1"));
    expect(r.missingAssets).toEqual(["img1"]);
    expect(r.missingFonts).toEqual(["Roboto"]);
  });
});

describe("round trip", () => {
  it("reads back exactly what was written", async () => {
    const project = projectWithAssets();
    const r = await write(project);
    const parsed = await parseTbcs(r.blob);
    expect(parsed.project).toEqual(project);
    expect(parsed.assets).toHaveLength(4);
    expect(parsed.assets.find((a) => a.meta.id === "img1")!.bytes).toEqual(PNG);
    expect(parsed.warnings).toEqual([]);
  });

  it("warns when the design refers to images the file doesn't contain", async () => {
    const r = await write(projectWithAssets(), stored().filter((x) => x.id !== "img1"));
    const parsed = await parseTbcs(r.blob);
    expect(parsed.warnings[0]).toMatch(/1 image/);
  });
});

describe("hostile and broken files", () => {
  it("rejects things that aren't archives", async () => {
    expect(await code(parseTbcs(new Uint8Array(100).fill(7)))).toBe("not-a-zip");
    expect(await code(parseTbcs(new Uint8Array(3)))).toBe("not-a-zip");
    expect(await code(parseTbcs(new TextEncoder().encode("<html>nope</html>".repeat(10))))).toBe("not-a-zip");
  });

  it("rejects archives that aren't projects, or have no document", async () => {
    expect(await code(parseTbcs(await zipOf({ "readme.txt": "hi" })))).toBe("unsafe");
    expect(await code(parseTbcs(await zipOf({ "document.json": "{}" })))).toBe("not-tbcs");
    const f = await goodFiles();
    delete f["document.json"];
    expect(await code(parseTbcs(await zipOf(f)))).toBe("not-tbcs");
    expect(await code(parseTbcs(await zipOf({ "manifest.json": JSON.stringify({ format: "other" }), "document.json": "{}" })))).toBe("not-tbcs");
  });

  it("explains files from a newer app version", async () => {
    const f = await goodFiles();
    f["manifest.json"] = JSON.stringify({ ...JSON.parse(f["manifest.json"] as string), formatVersion: 99 });
    const e = await parseTbcs(await zipOf(f)).catch((x: TbcsError) => x);
    expect((e as TbcsError).code).toBe("too-new");
    expect((e as TbcsError).message).toMatch(/newer version/);
  });

  it("explains documents from a newer schema, and damaged documents", async () => {
    const f = await goodFiles();
    const doc = JSON.parse(f["document.json"] as string);
    expect(await code(parseTbcs(await zipOf({ ...f, "document.json": JSON.stringify({ ...doc, schemaVersion: 99 }) })))).toBe("too-new");
    expect(await code(parseTbcs(await zipOf({ ...f, "document.json": JSON.stringify({ ...doc, pages: [] }) })))).toBe("corrupt");
    expect(await code(parseTbcs(await zipOf({ ...f, "document.json": "{not json" })))).toBe("corrupt");
  });

  it("rejects path traversal, absolute paths and stray files", async () => {
    const f = await goodFiles();
    for (const bad of ["../evil.txt", "/etc/passwd", "assets/../../x.png", "assets/sub/x.png", "assets/a b.png", "assets/x.exe", "__MACOSX/._manifest.json", "C:\\x.png"]) {
      expect(await code(parseTbcs(await zipOf({ ...f, [bad]: "x" }))), bad).toBe("unsafe");
    }
  });

  it("rejects tampered or mismatched assets", async () => {
    const f = await goodFiles();
    const manifest = JSON.parse(f["manifest.json"] as string);
    const path = manifest.assets.find((a: { id: string }) => a.id === "img1").path as string;
    expect(await code(parseTbcs(await zipOf({ ...f, [path]: new Uint8Array([...PNG, 5]) })))).toBe("corrupt"); // size changed
    expect(await code(parseTbcs(await zipOf({ ...f, [path]: new Uint8Array(PNG.map((b, i) => (i === 10 ? b ^ 1 : b))) })))).toBe("corrupt"); // same size, bad checksum
    const html = new TextEncoder().encode("<script>alert(1)</script>");
    const m2 = JSON.parse(JSON.stringify(manifest));
    const a = m2.assets.find((x: { id: string }) => x.id === "img1");
    a.size = html.byteLength;
    a.sha256 = await sha256Hex(html);
    expect(await code(parseTbcs(await zipOf({ ...f, [path]: html, "manifest.json": JSON.stringify(m2) })))).toBe("corrupt"); // hash right, but not an image
    const missing = { ...f };
    delete missing[path];
    expect(await code(parseTbcs(await zipOf(missing)))).toBe("corrupt");
  });

  it("rejects manifests that list a file twice or point outside their folder", async () => {
    const f = await goodFiles();
    const m = JSON.parse(f["manifest.json"] as string);
    expect(await code(parseTbcs(await zipOf({ ...f, "manifest.json": JSON.stringify({ ...m, assets: [...m.assets, m.assets[0]] }) })))).toBe("corrupt");
    const swapped = JSON.parse(JSON.stringify(m));
    swapped.assets[0].path = "fonts/other.woff2";
    expect(await code(parseTbcs(await zipOf({ ...f, "manifest.json": JSON.stringify(swapped) })))).toBe("corrupt");
  });

  it("refuses decompression bombs and oversized inputs without inflating them", async () => {
    const f = await goodFiles();
    const manifest = JSON.parse(f["manifest.json"] as string);
    const path = manifest.assets.find((a: { id: string }) => a.id === "img1").path as string;
    // ~70 MB of zeros compresses to a few KB, but declares an entry bigger than allowed.
    const z = new JSZip();
    for (const [n, d] of Object.entries(f)) z.file(n, d);
    z.file(path, new Uint8Array(LIMITS.entryBytes + 1), { compression: "DEFLATE" });
    const bomb = await z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    expect(bomb.byteLength).toBeLessThan(1024 * 1024);
    expect(await code(parseTbcs(bomb))).toBe("unsafe");
    expect(await code(parseTbcs(Object.defineProperty(new Blob([]), "size", { value: LIMITS.fileBytes + 1 })))).toBe("too-large");
  });

  it("refuses archives with too many entries", async () => {
    const f = await goodFiles();
    const z = new JSZip();
    for (const [n, d] of Object.entries(f)) z.file(n, d);
    for (let i = 0; i <= LIMITS.entries; i++) z.file(`assets/pad${i}.png`, PNG);
    expect(await code(parseTbcs(await z.generateAsync({ type: "uint8array" })))).toBe("unsafe");
  });
});

describe("importing", () => {
  function deps(over: Partial<ImportDeps> = {}) {
    const assets = memAssets();
    const created: Project[] = [];
    const projects = { create: vi.fn(async (p: Project) => (created.push(p), p)) } as unknown as ProjectRepository;
    const d: ImportDeps = {
      projects,
      assets: assets.repo,
      existingFonts: [],
      isBundledFamily: (f) => f === "Inter",
      sanitizeSvg: (s) => s,
      svgSize: () => ({ width: 5, height: 5 }),
      decodeRaster: async () => ({ width: 10, height: 10 }),
      prepareFont: async () => undefined,
      now: () => 999,
      ...over,
    };
    return { d, assets, created };
  }

  it("creates a NEW project with new ids and never touches existing data", async () => {
    const original = projectWithAssets();
    const parsed = await parseTbcs((await write(original)).blob);
    const { d, assets, created } = deps();
    const r = await importParsedTbcs(parsed, d);
    expect(r.project.id).not.toBe(original.id);
    expect(created).toHaveLength(1);
    expect(r.project.createdAt).toBe(999);
    expect(r.imagesAdded).toBe(3);
    expect(r.fontsAdded).toEqual(["Roboto"]);
    // every image reference points at a freshly stored asset
    for (const id of collectImageAssetIds(r.project)) expect(assets.rows.get(id)?.kind).toBe("image");
    expect(collectImageAssetIds(r.project).some((id) => ["bg1", "img0", "img1"].includes(id))).toBe(false);
    expect([...assets.rows.values()].find((x) => x.kind === "font")).toMatchObject({ name: "Roboto", fontSource: "google", fontWeight: 400 });
  });

  it("is all-or-nothing: a bad image removes everything already stored", async () => {
    const parsed = await parseTbcs((await write()).blob);
    let n = 0;
    const { d, assets, created } = deps({ decodeRaster: async () => (++n === 2 ? Promise.reject(new Error("bad")) : { width: 1, height: 1 }) });
    await expect(importParsedTbcs(parsed, d)).rejects.toBeInstanceOf(TbcsError);
    expect(assets.rows.size).toBe(0);
    expect(created).toHaveLength(0);
  });

  it("rolls back if saving the project itself fails", async () => {
    const parsed = await parseTbcs((await write()).blob);
    const { d, assets } = deps();
    (d.projects as { create: unknown }).create = async () => {
      throw new Error("quota");
    };
    await expect(importParsedTbcs(parsed, d)).rejects.toThrow("quota");
    expect(assets.rows.size).toBe(0);
  });

  it("rejects absurd image dimensions", async () => {
    const parsed = await parseTbcs((await write()).blob);
    await expect(importParsedTbcs(parsed, deps({ decodeRaster: async () => ({ width: 99999, height: 10 }) }).d)).rejects.toBeInstanceOf(TbcsError);
  });

  it("sanitises SVGs before storing them", async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>');
    const p = projectWithAssets();
    const { repo } = memAssets([...stored().filter((x) => x.id !== "img1"), rec("img1", "image", "image/svg+xml", svg, { width: 5, height: 5 })]);
    const w = await buildTbcs(p, { getAsset: (id) => repo.get(id), listFonts: () => repo.list("font"), isBundledFamily: () => true });
    const sanitize = vi.fn(() => "<svg/>");
    const { d, assets } = deps({ sanitizeSvg: sanitize });
    await importParsedTbcs(await parseTbcs(w.blob), d);
    expect(sanitize).toHaveBeenCalledOnce();
    const stored1 = [...assets.rows.values()].find((r) => r.mime === "image/svg+xml")!;
    expect(await stored1.blob.text()).toBe("<svg/>");
  });

  it("keeps a font you already have and says so; skips bundled families", async () => {
    const parsed = await parseTbcs((await write()).blob);
    const { d, assets } = deps({ existingFonts: [{ id: "x", kind: "font", name: "Roboto", mime: "font/woff2", size: 1, createdAt: 1 }] });
    const r = await importParsedTbcs(parsed, d);
    expect(r.fontsAdded).toEqual([]);
    expect(r.warnings.join(" ")).toMatch(/already have a font named “Roboto”/);
    expect([...assets.rows.values()].filter((x) => x.kind === "font")).toHaveLength(0);
  });

  it("an unreadable font aborts the import cleanly", async () => {
    const parsed = await parseTbcs((await write()).blob);
    const { d, assets, created } = deps({ prepareFont: async () => Promise.reject(new Error("bad font")) });
    await expect(importParsedTbcs(parsed, d)).rejects.toBeInstanceOf(TbcsError);
    expect(assets.rows.size).toBe(0);
    expect(created).toHaveLength(0);
  });
});

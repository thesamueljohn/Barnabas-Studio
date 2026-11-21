import { describe, expect, it } from "vitest";
import { MODEL_INPUT_SIZE, RUNTIME_FILES } from "@/lib/bgremoval/manifest";
import { alphaToRgba, keptFraction, preprocess, toAlpha } from "@/lib/bgremoval/pipeline";
import { WORKER_SOURCE } from "@/lib/bgremoval/worker-source";
import { createProject } from "@/lib/document/factories";
import { projectSchema, type ImageElement } from "@/lib/document/schema";
import { insertElements, swapImageAsset } from "@/lib/editor/commands/elements";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const rgba = (px: number[][]) => Uint8ClampedArray.from(px.flatMap(([r, g, b, a = 255]) => [r!, g!, b!, a]));

describe("preprocess", () => {
  it("produces channel-first, normalised data of the right length", () => {
    const out = preprocess(rgba([[255, 255, 255], [0, 0, 0], [255, 0, 0], [0, 255, 0]]), 2);
    expect(out).toHaveLength(12);
    // white pixel, channel 0: (1 - 0.485) / 0.229
    expect(out[0]).toBeCloseTo((1 - 0.485) / 0.229, 5);
    // black pixel, channel 0 (index 1): (0 - 0.485) / 0.229
    expect(out[1]).toBeCloseTo(-0.485 / 0.229, 5);
    // channel planes are contiguous: green of the 4th pixel is index 4 + 3
    expect(out[4 + 3]).toBeCloseTo((1 - 0.456) / 0.224, 5);
  });
  it("scales by the brightest value, so a dim image is stretched like the reference", () => {
    const dim = preprocess(rgba([[50, 50, 50], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), 2);
    const bright = preprocess(rgba([[255, 255, 255], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), 2);
    expect(Array.from(dim)).toEqual(Array.from(bright));
  });
  it("copes with all-black and transparent input without NaN", () => {
    expect(preprocess(rgba([[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), 2).every(Number.isFinite)).toBe(true);
    const clear = preprocess(rgba([[255, 255, 255, 0], [255, 255, 255, 0], [255, 255, 255, 0], [255, 255, 255, 0]]), 2);
    expect(clear.every(Number.isFinite)).toBe(true);
  });
  it("rejects too little data", () => {
    expect(() => preprocess(new Uint8ClampedArray(8), 2)).toThrow(RangeError);
  });
});

describe("toAlpha", () => {
  it("stretches the map to the full 0..255 range and keeps in-between values", () => {
    expect(Array.from(toAlpha(Float32Array.from([0.2, 0.4, 0.6, 0.8])))).toEqual([0, 85, 170, 255]);
    expect(Array.from(toAlpha(Float32Array.from([-3, 0, 3])))).toEqual([0, 128, 255]);
  });
  it("returns opaque (not NaN or transparent) for a flat or invalid map", () => {
    expect(Array.from(toAlpha(Float32Array.from([0.5, 0.5, 0.5])))).toEqual([255, 255, 255]);
    expect(Array.from(toAlpha(Float32Array.from([NaN, NaN])))).toEqual([255, 255]);
    expect(Array.from(toAlpha(new Float32Array(0)))).toEqual([]);
  });
  it("treats a stray NaN as the lowest value", () => {
    expect(Array.from(toAlpha(Float32Array.from([NaN, 0, 1])))).toEqual([0, 0, 255]);
  });
  it("reports how much was kept", () => {
    expect(keptFraction(Uint8ClampedArray.from([255, 255, 0, 0]))).toBe(0.5);
    expect(keptFraction(new Uint8ClampedArray(0))).toBe(0);
  });
  it("builds mask pixels with colour zero and the mask in alpha", () => {
    expect(Array.from(alphaToRgba(Uint8ClampedArray.from([10, 200])))).toEqual([0, 0, 0, 10, 0, 0, 0, 200]);
  });
});

describe("vendored files", () => {
  const root = join(__dirname, "..", "..");
  const file = (id: string) => RUNTIME_FILES.find((f) => f.id === id)!;
  it("the committed model matches its manifest hash and size", () => {
    const bytes = readFileSync(join(root, "public", file("model").url));
    expect(bytes.length).toBe(file("model").bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(file("model").sha256);
  });
  it("ships its licence and notice next to the model", () => {
    expect(readFileSync(join(root, "public/models/LICENSE-U-2-Net.txt"), "utf8")).toContain("Apache License");
    expect(readFileSync(join(root, "public/models/NOTICE.md"), "utf8")).toContain("309c8469258dda74");
  });
  it("the runtime hashes in the manifest and the vendor script agree", () => {
    const script = readFileSync(join(root, "scripts/vendor-ort.mjs"), "utf8");
    expect(script).toContain(file("ort").sha256);
    expect(script).toContain(file("wasm").sha256);
  });
  it("only same-origin paths are used (nothing fetched from a third party)", () => {
    for (const f of RUNTIME_FILES) expect(f.url.startsWith("/")).toBe(true);
    expect(WORKER_SOURCE).not.toMatch(/https?:\/\//);
    expect(MODEL_INPUT_SIZE).toBe(320);
  });
});

describe("swapping an image's asset", () => {
  const img = { id: "i", type: "image", name: "p", assetId: "orig", x: 0, y: 0, width: 100, height: 50, rotation: 0, opacity: 1, locked: false, hidden: false, frame: "ellipse", crop: { x: 0, y: 0, width: 0.5, height: 1 }, brightness: 0.2 } as ImageElement;
  const setup = (el: ImageElement) => {
    const base = createProject({ width: 100, height: 100 });
    const p = insertElements(base.pages[0]!.id, [el])(base);
    return { p, pid: base.pages[0]!.id };
  };
  it("changes only the asset and records the original, keeping crop, frame and filters", () => {
    const { p, pid } = setup(img);
    const out = swapImageAsset(pid, "i", "cut", { originalAssetId: "orig" })(p);
    expect(out.pages[0]!.elements[0]).toMatchObject({ assetId: "cut", bgRemoved: { originalAssetId: "orig" }, frame: "ellipse", brightness: 0.2, crop: { width: 0.5 } });
    expect(projectSchema.safeParse(out).success).toBe(true);
  });
  it("restores and removes the marker; ignores locked, missing and non-image elements", () => {
    const { p, pid } = setup(img);
    const cut = swapImageAsset(pid, "i", "cut", { originalAssetId: "orig" })(p);
    const back = swapImageAsset(pid, "i", "orig", null)(cut);
    expect(back.pages[0]!.elements[0]).toMatchObject({ assetId: "orig" });
    expect("bgRemoved" in back.pages[0]!.elements[0]!).toBe(false);
    expect(swapImageAsset(pid, "missing", "x", null)(p)).toBe(p);
    const locked = setup({ ...img, locked: true });
    expect(swapImageAsset(locked.pid, "i", "cut", null)(locked.p)).toBe(locked.p);
  });
  it("is one step, and never mutates", () => {
    const { p, pid } = setup(img);
    const snap = structuredClone(p);
    swapImageAsset(pid, "i", "cut", { originalAssetId: "orig" })(p);
    expect(p).toEqual(snap);
  });
});

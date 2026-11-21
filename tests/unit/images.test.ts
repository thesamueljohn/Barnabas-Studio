import { beforeEach, describe, expect, it } from "vitest";
import { applyCrop, clampWindowToImage, fullImageRect } from "@/lib/canvas/crop";
import { computeImageDraw } from "@/lib/canvas/imageFit";
import { createFrameElement, createShapeElement } from "@/lib/document/elements";
import { createProject } from "@/lib/document/factories";
import { projectSchema, type DesignElement, type ImageElement } from "@/lib/document/schema";
import { fillShapeWithImage, insertElements } from "@/lib/editor/commands/elements";
import { buildContextMenu } from "@/lib/editor/menu";
import { placeImage } from "@/lib/editor/images";
import { createFromDescriptor } from "@/lib/editor/insert";
import { createEditorStore } from "@/lib/editor/store";
import { StudioDB } from "@/lib/persistence/dexie/db";
import { DexieProjectRepository } from "@/lib/persistence/dexie/projectRepo";

const canvas = { width: 1000, height: 1000 };

describe("computeImageDraw with a crop", () => {
  const base = { frameWidth: 200, frameHeight: 100, naturalWidth: 1000, naturalHeight: 500 };
  it("is unchanged without a crop", () => {
    const d = computeImageDraw(base);
    expect(d).toMatchObject({ sx: 0, sy: 0, sw: 1000, sh: 500, dx: 0, dy: 0, dw: 200, dh: 100 });
  });
  it("draws only the cropped region, in the original image's pixels", () => {
    const d = computeImageDraw({ ...base, crop: { x: 0.25, y: 0.5, width: 0.5, height: 0.5 } });
    // crop = 500×250 px starting at (250, 250); frame 200×100 has the same 2:1 ratio so cover is exact
    expect(d).toMatchObject({ sx: 250, sy: 250, sw: 500, sh: 250, dx: 0, dy: 0, dw: 200, dh: 100 });
  });
  it("still supports fit modes and zoom inside the crop", () => {
    const crop = { x: 0.1, y: 0.1, width: 0.5, height: 0.8 }; // 500×400 px
    const contain = computeImageDraw({ ...base, crop, fit: "contain" });
    expect(contain.sw).toBe(500);
    expect(contain.sx).toBeCloseTo(100);
    expect(contain.dh).toBeCloseTo(100);
    const zoomed = computeImageDraw({ ...base, crop, zoom: 2 });
    expect(zoomed.sx).toBeGreaterThanOrEqual(100);
    expect(zoomed.sx + zoomed.sw).toBeLessThanOrEqual(600 + 1e-6); // never leaves the crop
    expect(computeImageDraw({ ...base, crop, fit: "stretch" })).toMatchObject({ sx: 100, sy: 50, sw: 500, sh: 400, dw: 200, dh: 100 });
  });
});

describe("crop geometry", () => {
  const natural = { width: 1000, height: 500 };
  it("locates the whole image from how a crop is drawn", () => {
    const draw = computeImageDraw({ frameWidth: 200, frameHeight: 100, naturalWidth: 1000, naturalHeight: 500, crop: { x: 0.25, y: 0.5, width: 0.5, height: 0.5 } });
    const rect = fullImageRect(draw, natural);
    expect(rect.width).toBeCloseTo(400); // scale 0.4
    expect(rect.height).toBeCloseTo(200);
    expect(rect.x).toBeCloseTo(-100); // 250px × 0.4 left of the frame
    expect(rect.y).toBeCloseTo(-100);
  });
  it("a window over the whole image crops nothing, and shrinking it keeps the on-canvas scale", () => {
    const image = { x: 0, y: 0, width: 400, height: 200 };
    const all = applyCrop({ x: 10, y: 20, rotation: 0 }, image, image)!;
    expect(all.crop).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    const half = applyCrop({ x: 10, y: 20, rotation: 0 }, image, { x: 100, y: 50, width: 200, height: 100 })!;
    expect(half.crop).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    expect(half).toMatchObject({ x: 110, y: 70, width: 200, height: 100 });
  });
  it("accounts for the image having been dragged under the window", () => {
    // image moved 50 left/up of the frame; window stays at the frame
    const r = applyCrop({ x: 0, y: 0, rotation: 0 }, { x: -50, y: -25, width: 400, height: 200 }, { x: 0, y: 0, width: 200, height: 100 })!;
    expect(r.crop).toEqual({ x: 0.125, y: 0.125, width: 0.5, height: 0.5 });
  });
  it("clamps a window that hangs over the picture's edge, and refuses one that misses it", () => {
    const image = { x: 0, y: 0, width: 100, height: 100 };
    expect(clampWindowToImage({ x: -20, y: 10, width: 60, height: 50 }, image)).toEqual({ x: 0, y: 10, width: 40, height: 50 });
    expect(clampWindowToImage({ x: 200, y: 0, width: 50, height: 50 }, image)).toBeNull();
    expect(clampWindowToImage({ x: 95, y: 0, width: 50, height: 50 }, image)).toBeNull(); // sliver under the minimum
  });
  it("rotates the window's offset into document space (Konva rotates about the top-left)", () => {
    const r = applyCrop({ x: 100, y: 100, rotation: 90 }, { x: 0, y: 0, width: 200, height: 100 }, { x: 50, y: 0, width: 100, height: 100 })!;
    // local (50, 0) rotated 90° → (0, 50)
    expect(r.x).toBeCloseTo(100);
    expect(r.y).toBeCloseTo(150);
  });
  it("round-trips: drawing the applied crop shows the same pixels the window showed", () => {
    const img = { x: -30, y: -10, width: 600, height: 300 };
    const win = { x: 20, y: 10, width: 150, height: 75 };
    const applied = applyCrop({ x: 0, y: 0, rotation: 0 }, img, win)!;
    const draw = computeImageDraw({ frameWidth: applied.width, frameHeight: applied.height, naturalWidth: 1200, naturalHeight: 600, crop: applied.crop });
    // scale is 0.5 px/unit: source x = (win.x - img.x)/0.5 = 100, width = 150/0.5 = 300
    expect(draw.sx).toBeCloseTo(100);
    expect(draw.sw).toBeCloseTo(300);
    expect(draw.sy).toBeCloseTo(40);
    expect(draw.sh).toBeCloseTo(150);
  });
});

describe("photo frames", () => {
  it("creates valid placeholder shapes of each kind", () => {
    const circle = createFrameElement("circle", canvas);
    expect(circle).toMatchObject({ type: "shape", shape: "ellipse", frame: true, lockAspect: true });
    expect(circle.width).toBe(circle.height);
    expect(createFrameElement("ellipse", canvas).width).toBeGreaterThan(createFrameElement("ellipse", canvas).height);
    expect(createFrameElement("rounded", canvas).cornerRadius).toBeGreaterThan(0);
    expect(createFrameElement("rect", canvas).cornerRadius).toBe(0);
    const p = insertElements("x", [])(createProject({ width: 1000, height: 1000 }));
    const page = { ...p.pages[0]!, elements: (["rect", "rounded", "circle", "ellipse"] as const).map((k) => createFrameElement(k, canvas)) };
    expect(projectSchema.safeParse({ ...p, pages: [page] }).success).toBe(true);
    expect(createFromDescriptor({ type: "frame", preset: "circle" }, canvas)).toMatchObject({ frame: true });
  });
});

describe("filling a frame with an image", () => {
  let repo: DexieProjectRepository;
  beforeEach(() => {
    repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
  });
  async function setup(els: DesignElement[]) {
    const project = await repo.create(createProject({ width: 1000, height: 1000 }));
    const store = createEditorStore(project, repo, 0);
    store.getState().dispatch(insertElements(project.pages[0]!.id, els));
    return store;
  }
  const page = (s: ReturnType<typeof createEditorStore>) => s.getState().project.pages[0]!.elements;

  it("replaces the shape in place, keeping id, geometry, z-slot and group", async () => {
    const below = createShapeElement("rect", canvas);
    const frame = { ...createFrameElement("circle", canvas), x: 100, y: 200, rotation: 15, opacity: 0.8, groupId: "G", layerName: "Avatar" } as DesignElement;
    const above = createShapeElement("rect", canvas);
    const s = await setup([below, frame, above]);
    const pid = s.getState().activePageId;
    s.getState().dispatch(fillShapeWithImage(pid, frame.id, { assetId: "asset1", name: "me" }));
    const out = page(s);
    expect(out.map((e) => e.id)).toEqual([below.id, frame.id, above.id]);
    expect(out[1]).toMatchObject({ type: "image", assetId: "asset1", name: "me", x: 100, y: 200, rotation: 15, opacity: 0.8, groupId: "G", layerName: "Avatar", frame: "ellipse", fit: "cover" });
    expect(out[1]).not.toHaveProperty("fill");
    expect(projectSchema.safeParse(s.getState().project).success).toBe(true);
    s.getState().undo();
    expect(page(s)[1]).toMatchObject({ type: "shape", frame: true });
  });
  it("keeps rounded corners of a rectangle frame, and leaves locked shapes and non-shapes alone", async () => {
    const rounded = createFrameElement("rounded", canvas);
    const locked = { ...createFrameElement("rect", canvas), locked: true } as DesignElement;
    const s = await setup([rounded, locked]);
    const pid = s.getState().activePageId;
    s.getState().dispatch(fillShapeWithImage(pid, rounded.id, { assetId: "a", name: "n" }));
    expect(page(s)[0]).toMatchObject({ type: "image", frame: "rect", cornerRadius: rounded.cornerRadius });
    const before = s.getState().project;
    s.getState().dispatch(fillShapeWithImage(pid, locked.id, { assetId: "a", name: "n" }));
    s.getState().dispatch(fillShapeWithImage(pid, rounded.id, { assetId: "b", name: "n" })); // already an image
    s.getState().dispatch(fillShapeWithImage(pid, "missing", { assetId: "a", name: "n" }));
    expect(s.getState().project).toBe(before);
  });
  it("placeImage fills the shape under the pointer or the single selected shape, otherwise adds a layer", async () => {
    const frame = { ...createFrameElement("rect", canvas), x: 100, y: 100, width: 200, height: 200 } as DesignElement;
    const s = await setup([frame]);
    expect(placeImage(s, { id: "a1", name: "pic" }, { x: 150, y: 150 })).toBe("filled");
    expect(page(s)[0]!.type).toBe("image");
    expect(placeImage(s, { id: "a2", name: "pic2", width: 100, height: 100 }, { x: 900, y: 900 })).toBe("added");
    expect(page(s)).toHaveLength(2);

    const f2 = createFrameElement("rect", canvas);
    const s2 = await setup([f2]);
    s2.getState().select([f2.id]);
    expect(placeImage(s2, { id: "a3", name: "pic3" })).toBe("filled");
    expect(page(s2)[0]).toMatchObject({ type: "image", assetId: "a3" });
    s2.getState().select([]);
    expect(placeImage(s2, { id: "a4", name: "pic4", width: 50, height: 50 })).toBe("added");
  });
});

describe("crop mode state and menu", () => {
  it("leaves crop mode when the selection changes, on undo, or when the page changes", async () => {
    const repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
    const project = await repo.create(createProject({ width: 1000, height: 1000 }));
    const s = createEditorStore(project, repo, 0);
    s.getState().setCropping("img");
    s.getState().select(["img"]);
    expect(s.getState().croppingId).toBe("img");
    s.getState().select(["other"]);
    expect(s.getState().croppingId).toBeNull();
    s.getState().setCropping("img");
    s.getState().setActivePage(project.pages[0]!.id);
    expect(s.getState().croppingId).toBeNull();
  });
  it("offers Crop only for a single, unlocked image", () => {
    const img = { id: "i", type: "image", name: "p", assetId: "a", x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, locked: false, hidden: false } as ImageElement;
    const mk = (els: DesignElement[], selected: string[]) => {
      let p = createProject({ width: 100, height: 100 });
      p = insertElements(p.pages[0]!.id, els)(p);
      return buildContextMenu({ project: p, activePageId: p.pages[0]!.id, selectedIds: selected, clipboard: [], styleClipboard: null });
    };
    const has = (e: ReturnType<typeof mk>) => e.some((x) => x.type === "item" && x.id === "crop");
    expect(has(mk([img], ["i"]))).toBe(true);
    expect(has(mk([{ ...img, locked: true }], ["i"]))).toBe(false);
    expect(has(mk([createShapeElement("rect", canvas)], []))).toBe(false);
  });
});

describe("persistence of crops and frames", () => {
  it("round-trips through the repository (validated on read), and old image elements still load", async () => {
    const repo = new DexieProjectRepository(new StudioDB(`test-${Math.random()}`));
    const base = { type: "image", assetId: "a", x: 0, y: 0, width: 100, height: 50, rotation: 0, opacity: 1, locked: false, hidden: false } as const;
    const cropped = { ...base, id: "c", name: "cropped", frame: "ellipse", crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 }, lockAspect: true } as ImageElement;
    const legacy = { ...base, id: "l", name: "legacy", fit: "cover", zoom: 1.5 } as ImageElement;
    let p = createProject({ width: 500, height: 500 });
    p = insertElements(p.pages[0]!.id, [cropped, legacy])(p);
    await repo.create(p);
    const loaded = await repo.get(p.id);
    expect(loaded!.pages[0]!.elements).toEqual([cropped, legacy]);
  });
  it("rejects an impossible crop", () => {
    const p = createProject({ width: 100, height: 100 });
    const bad = { type: "image", id: "x", name: "n", assetId: "a", x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, locked: false, hidden: false, crop: { x: 0, y: 0, width: 0, height: 1 } };
    expect(projectSchema.safeParse({ ...p, pages: [{ ...p.pages[0]!, elements: [bad] }] }).success).toBe(false);
  });
});

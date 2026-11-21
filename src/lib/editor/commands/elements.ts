import { rotatedBounds, unionBox, type Box } from "@/lib/canvas/geometry";
import type { DesignElement, Page, Project } from "@/lib/document/schema";
import type { Command } from "./project";

const mapPage =
  (pageId: string, fn: (page: Page) => Page): Command =>
  (project) => {
    let changed = false;
    const pages = project.pages.map((p) => {
      if (p.id !== pageId) return p;
      const next = fn(p);
      if (next !== p) changed = true;
      return next;
    });
    return changed ? { ...project, pages } : project;
  };

/** Apply `fn` to one page's element list; returns the same project when `fn` returns the same array. */
export function mapPageElements(project: Project, pageId: string, fn: (elements: DesignElement[]) => DesignElement[]): Project {
  return mapPage(pageId, (page) => {
    const elements = fn(page.elements);
    return elements === page.elements ? page : { ...page, elements };
  })(project);
}

/**
 * Insert each copy directly beneath its original in the z-order (used by Alt+drag, where the
 * originals move away and the copies stay behind). `pairs` are [originalId, copy].
 */
export const insertCopiesBelow = (pageId: string, pairs: readonly (readonly [string, DesignElement])[]): Command => (project) =>
  mapPageElements(project, pageId, (els) => {
    const below = new Map(pairs.map(([id, copy]) => [id, copy]));
    if (below.size === 0) return els;
    return els.flatMap((e) => (below.has(e.id) ? [below.get(e.id)!, e] : [e]));
  });

/**
 * Replace a shape (typically a photo frame) with an image that fills it. The element keeps its id (so the
 * selection survives), position, size, rotation, group, layer slot and corner rounding; an ellipse shape
 * becomes an elliptical mask. The uploaded asset is only referenced.
 */
export const fillShapeWithImage =
  (pageId: string, shapeId: string, asset: { assetId: string; name: string }): Command =>
  (project) =>
    mapPageElements(project, pageId, (els) => {
      const i = els.findIndex((e) => e.id === shapeId);
      const shape = els[i];
      if (!shape || shape.type !== "shape" || shape.locked) return els;
      const image: DesignElement = {
        id: shape.id,
        type: "image",
        name: asset.name,
        assetId: asset.assetId,
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height,
        rotation: shape.rotation,
        opacity: shape.opacity,
        locked: shape.locked,
        hidden: shape.hidden,
        ...(shape.groupId ? { groupId: shape.groupId } : {}),
        ...(shape.layerName ? { layerName: shape.layerName } : {}),
        fit: "cover",
        frame: shape.shape === "ellipse" ? "ellipse" : "rect",
        ...(shape.cornerRadius > 0 && shape.shape === "rect" ? { cornerRadius: shape.cornerRadius } : {}),
      };
      return els.map((e, k) => (k === i ? image : e));
    });

/**
 * Point an image at a different asset (background removal, restore, replace). Frame, crop, filters and
 * position are untouched, which only works because processed copies keep the original's pixel size.
 */
export const swapImageAsset =
  (pageId: string, id: string, assetId: string, bgRemoved: { originalAssetId: string } | null): Command =>
  (project) =>
    mapPageElements(project, pageId, (els) => {
      const i = els.findIndex((e) => e.id === id);
      const el = els[i];
      if (!el || el.type !== "image" || el.locked) return els;
      const next = { ...el, assetId };
      if (bgRemoved) next.bgRemoved = bgRemoved;
      else delete next.bgRemoved;
      return els.map((e, k) => (k === i ? next : e));
    });

export const getPage = (project: Project, pageId: string): Page | undefined =>
  project.pages.find((p) => p.id === pageId);

export const insertElements = (pageId: string, elements: readonly DesignElement[]): Command =>
  mapPage(pageId, (page) => (elements.length ? { ...page, elements: [...page.elements, ...elements] } : page));

export const removeElements = (pageId: string, ids: readonly string[]): Command =>
  mapPage(pageId, (page) => {
    const set = new Set(ids);
    const elements = page.elements.filter((e) => !set.has(e.id));
    return elements.length === page.elements.length ? page : { ...page, elements };
  });

/** Patch can be a partial or a function of the current element (for relative changes). */
export type ElementPatch = Partial<DesignElement> | ((el: DesignElement) => Partial<DesignElement>);

export const updateElements = (pageId: string, ids: readonly string[], patch: ElementPatch): Command =>
  mapPage(pageId, (page) => {
    const set = new Set(ids);
    let changed = false;
    const elements = page.elements.map((el) => {
      if (!set.has(el.id)) return el;
      const p = typeof patch === "function" ? patch(el) : patch;
      const entries = Object.entries(p) as [keyof DesignElement, unknown][];
      if (entries.every(([k, v]) => Object.is(el[k], v))) return el; // keep identity → no re-render
      changed = true;
      return { ...el, ...p } as DesignElement;
    });
    return changed ? { ...page, elements } : page;
  });

/** Apply a different patch per element id in one history step (used after multi-element transforms). */
export const updateElementsEach = (pageId: string, patches: ReadonlyMap<string, Partial<DesignElement>>): Command =>
  mapPage(pageId, (page) => {
    let changed = false;
    const elements = page.elements.map((el) => {
      const p = patches.get(el.id);
      if (!p) return el;
      changed = true;
      return { ...el, ...p } as DesignElement;
    });
    return changed ? { ...page, elements } : page;
  });

export type LayerMove = "forward" | "backward" | "front" | "back";

/** Reorder the selected elements within the z-order (array index 0 = bottom). Relative order is preserved. */
export const moveLayers = (pageId: string, ids: readonly string[], move: LayerMove): Command =>
  mapPage(pageId, (page) => {
    const set = new Set(ids);
    const els = [...page.elements];
    if (move === "front" || move === "back") {
      const picked = els.filter((e) => set.has(e.id));
      const rest = els.filter((e) => !set.has(e.id));
      const next = move === "front" ? [...rest, ...picked] : [...picked, ...rest];
      return next.every((e, i) => e === page.elements[i]) ? page : { ...page, elements: next };
    }
    if (move === "forward") {
      for (let i = els.length - 2; i >= 0; i--) {
        if (set.has(els[i]!.id) && !set.has(els[i + 1]!.id)) [els[i], els[i + 1]] = [els[i + 1]!, els[i]!];
      }
    } else {
      for (let i = 1; i < els.length; i++) {
        if (set.has(els[i]!.id) && !set.has(els[i - 1]!.id)) [els[i], els[i - 1]] = [els[i - 1]!, els[i]!];
      }
    }
    return els.every((e, i) => e === page.elements[i]) ? page : { ...page, elements: els };
  });

/** Move one element to a specific index (used by drag-to-reorder in the layers list). */
export const moveLayerToIndex = (pageId: string, id: string, index: number): Command =>
  mapPage(pageId, (page) => {
    const from = page.elements.findIndex((e) => e.id === id);
    if (from < 0) return page;
    const to = Math.max(0, Math.min(page.elements.length - 1, index));
    if (from === to) return page;
    const els = [...page.elements];
    const [item] = els.splice(from, 1);
    els.splice(to, 0, item!);
    return { ...page, elements: els };
  });

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Space three or more unlocked elements evenly along an axis ("h" = left to right, "v" = top to bottom).
 * The outermost elements stay put; gaps between rotated bounds are made equal.
 */
export const distributeElements =
  (pageId: string, ids: readonly string[], axis: "h" | "v"): Command =>
  (project) => {
    const page = getPage(project, pageId);
    if (!page) return project;
    const items = page.elements
      .filter((e) => ids.includes(e.id) && !e.locked && !e.hidden)
      .map((el) => ({ el, b: rotatedBounds(el) }));
    if (items.length < 3) return project;
    const pos = (b: Box) => (axis === "h" ? b.x : b.y);
    const size = (b: Box) => (axis === "h" ? b.width : b.height);
    items.sort((a, c) => pos(a.b) - pos(c.b));
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const span = pos(last.b) + size(last.b) - pos(first.b);
    const gap = (span - items.reduce((sum, i) => sum + size(i.b), 0)) / (items.length - 1);
    const patches = new Map<string, Partial<DesignElement>>();
    let cursor = pos(first.b) + size(first.b) + gap;
    for (const i of items.slice(1, -1)) {
      const delta = cursor - pos(i.b);
      if (Math.abs(delta) > 0.005) patches.set(i.el.id, axis === "h" ? { x: round2(i.el.x + delta) } : { y: round2(i.el.y + delta) });
      cursor += size(i.b) + gap;
    }
    return patches.size ? updateElementsEach(pageId, patches)(project) : project;
  };

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** Align elements to the page, or to their shared bounding box. Uses rotated bounds. */
export const alignElements =
  (
    pageId: string,
    ids: readonly string[],
    mode: AlignMode,
    canvas: { width: number; height: number },
    relativeTo: "page" | "selection" = "page",
  ): Command =>
  (project) => {
    const page = getPage(project, pageId);
    if (!page) return project;
    // Locked elements are never moved by alignment.
    const targets = page.elements.filter((e) => ids.includes(e.id) && !e.locked);
    if (targets.length === 0) return project;
    const frame: Box =
      relativeTo === "selection" && targets.length > 1
        ? unionBox(targets.map(rotatedBounds))!
        : { x: 0, y: 0, width: canvas.width, height: canvas.height };

    const patches = new Map<string, Partial<DesignElement>>();
    for (const el of targets) {
      const b = rotatedBounds(el);
      let dx = 0;
      let dy = 0;
      if (mode === "left") dx = frame.x - b.x;
      if (mode === "center") dx = frame.x + frame.width / 2 - (b.x + b.width / 2);
      if (mode === "right") dx = frame.x + frame.width - (b.x + b.width);
      if (mode === "top") dy = frame.y - b.y;
      if (mode === "middle") dy = frame.y + frame.height / 2 - (b.y + b.height / 2);
      if (mode === "bottom") dy = frame.y + frame.height - (b.y + b.height);
      if (dx || dy) patches.set(el.id, { x: round2(el.x + dx), y: round2(el.y + dy) });
    }
    return patches.size ? updateElementsEach(pageId, patches)(project) : project;
  };


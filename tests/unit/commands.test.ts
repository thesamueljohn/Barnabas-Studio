import { describe, expect, it } from "vitest";
import { createProject } from "@/lib/document/factories";
import { cloneElements, createImageElement, createShapeElement, createTextElement } from "@/lib/document/elements";
import { projectSchema } from "@/lib/document/schema";
import {
  alignElements,
  insertElements,
  moveLayerToIndex,
  moveLayers,
  removeElements,
  updateElements,
} from "@/lib/editor/commands/elements";

const canvas = { width: 1000, height: 1000 };
function setup() {
  const project = createProject({ width: 1000, height: 1000 });
  const pageId = project.pages[0]!.id;
  const a = createShapeElement("rect", canvas);
  const b = createShapeElement("circle", canvas);
  const c = createTextElement("body", canvas);
  const p = insertElements(pageId, [a, b, c])(project);
  return { project: p, pageId, a, b, c };
}
const ids = (p: ReturnType<typeof setup>["project"]) => p.pages[0]!.elements.map((e) => e.id);

describe("element factories", () => {
  it("produce schema-valid documents", () => {
    const { project } = setup();
    const withImg = insertElements(project.pages[0]!.id, [createImageElement("asset1", { width: 4000, height: 3000 }, canvas)])(project);
    expect(projectSchema.safeParse(withImg).success).toBe(true);
  });

  it("centres new elements and scales text to the canvas", () => {
    const t = createTextElement("heading", { width: 2160, height: 2160 });
    expect(t.fontSize).toBe(192);
    expect(t.x + t.width / 2).toBeCloseTo(1080, 0);
  });

  it("clones with fresh ids and offset", () => {
    const { a } = setup();
    const [copy] = cloneElements([a], 20, 20);
    expect(copy!.id).not.toBe(a.id);
    expect(copy!.x).toBe(a.x + 20);
  });
});

describe("element commands", () => {
  it("removes by id and keeps identity when nothing changes", () => {
    const { project, pageId, a } = setup();
    expect(ids(removeElements(pageId, [a.id])(project))).not.toContain(a.id);
    expect(removeElements(pageId, ["nope"])(project)).toBe(project);
  });

  it("updates only targeted elements and preserves identity of the rest", () => {
    const { project, pageId, a, b } = setup();
    const next = updateElements(pageId, [a.id], { x: 5 })(project);
    expect(next.pages[0]!.elements[0]!.x).toBe(5);
    expect(next.pages[0]!.elements[1]).toBe(project.pages[0]!.elements[1]); // untouched → same reference
    expect(updateElements(pageId, [b.id], { x: b.x })(project)).toBe(project); // no-op
  });

  it("supports relative patches", () => {
    const { project, pageId, a } = setup();
    const next = updateElements(pageId, [a.id], (el) => ({ x: el.x + 10 }))(project);
    expect(next.pages[0]!.elements[0]!.x).toBe(a.x + 10);
  });

  it("reorders layers forward/backward/front/back preserving relative order", () => {
    const { project, pageId, a, b, c } = setup();
    expect(ids(moveLayers(pageId, [a.id], "forward")(project))).toEqual([b.id, a.id, c.id]);
    expect(ids(moveLayers(pageId, [c.id], "backward")(project))).toEqual([a.id, c.id, b.id]);
    expect(ids(moveLayers(pageId, [a.id], "front")(project))).toEqual([b.id, c.id, a.id]);
    expect(ids(moveLayers(pageId, [c.id, b.id], "back")(project))).toEqual([b.id, c.id, a.id]);
    expect(moveLayers(pageId, [c.id], "forward")(project)).toBe(project); // already on top
    expect(ids(moveLayerToIndex(pageId, a.id, 2)(project))).toEqual([b.id, c.id, a.id]);
  });

  it("aligns to the page using rotated bounds", () => {
    const { project, pageId, a } = setup();
    const rotated = updateElements(pageId, [a.id], { x: 100, y: 100, width: 200, height: 40, rotation: 90 })(project);
    const aligned = alignElements(pageId, [a.id], "left", canvas)(rotated);
    // 90° rotation about top-left extends 40px to the LEFT of x, so x must become 40 for the AABB to touch 0.
    expect(aligned.pages[0]!.elements[0]!.x).toBeCloseTo(40);
  });

  it("aligns to the selection bounds", () => {
    const { project, pageId, a, b } = setup();
    const moved = updateElements(pageId, [a.id], { x: 0, width: 100 })(updateElements(pageId, [b.id], { x: 500, width: 100 })(project));
    const next = alignElements(pageId, [a.id, b.id], "right", canvas, "selection")(moved);
    const [ea, eb] = [next.pages[0]!.elements[0]!, next.pages[0]!.elements[1]!];
    expect(ea.x + ea.width).toBeCloseTo(eb.x + eb.width);
  });
});

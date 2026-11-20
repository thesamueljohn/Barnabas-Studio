import { describe, expect, it } from "vitest";
import { rotatedBounds } from "@/lib/canvas/geometry";
import { snapMove, snapResize, type SnapSettings } from "@/lib/canvas/snapping";

const canvas = { width: 1080, height: 1080 };
const on: SnapSettings = { enabled: true, threshold: 8, margin: 0 };

describe("snapMove", () => {
  it("snaps horizontal centre and shows a vertical guide at the canvas centre", () => {
    const box = { x: 440, y: 100, width: 200, height: 100 }; // centre x = 540 → already centred
    const r = snapMove({ ...box, x: 436 }, [], canvas, on); // centre 536, 4 off
    expect(r.dx).toBeCloseTo(4);
    const g = r.guides.find((g) => g.orientation === "v");
    expect(g).toMatchObject({ position: 540, kind: "center" });
  });

  it("snaps vertical centre with a horizontal guide", () => {
    const r = snapMove({ x: 10, y: 495, width: 100, height: 100 }, [], canvas, on); // centre y = 545 → -5
    expect(r.dy).toBeCloseTo(-5);
    expect(r.guides.find((g) => g.orientation === "h")).toMatchObject({ position: 540, kind: "center" });
  });

  it("does nothing outside the threshold or when disabled", () => {
    const far = { x: 400, y: 100, width: 200, height: 100 }; // centre 500: 40 off
    expect(snapMove(far, [], canvas, on)).toMatchObject({ dx: 0, guides: [] });
    expect(snapMove({ ...far, x: 436 }, [], canvas, { ...on, enabled: false })).toMatchObject({ dx: 0, dy: 0, guides: [] });
  });

  it("snaps to canvas edges", () => {
    const r = snapMove({ x: 5, y: 300, width: 100, height: 100 }, [], canvas, on);
    expect(r.dx).toBeCloseTo(-5);
    expect(r.guides.some((g) => g.orientation === "v" && g.position === 0)).toBe(true);
  });

  it("snaps to safe margins", () => {
    const r = snapMove({ x: 60, y: 300, width: 100, height: 100 }, [], canvas, { ...on, margin: 54 });
    expect(r.dx).toBeCloseTo(-6);
    expect(r.guides.find((g) => g.position === 54)?.kind).toBe("margin");
  });

  it("snaps edges and centres to other elements", () => {
    const other = { x: 300, y: 300, width: 200, height: 100 };
    // moving left edge 304 → other's left edge 300; also top-aligns near 300
    const r = snapMove({ x: 304, y: 150, width: 50, height: 50 }, [other], canvas, on);
    expect(r.dx).toBeCloseTo(-4);
    // centre-to-centre: moving centre x = 396 → other centre 400
    const c = snapMove({ x: 371, y: 600, width: 50, height: 50 }, [other], canvas, on);
    expect(c.dx).toBeCloseTo(4);
  });

  it("is zoom-independent when the caller scales the threshold", () => {
    const box = { x: 420, y: 100, width: 200, height: 100 }; // centre 520, 20 off
    const screenThreshold = 8;
    expect(snapMove(box, [], canvas, { ...on, threshold: screenThreshold / 0.25 }).dx).toBeCloseTo(20); // zoomed out: 32 units
    expect(snapMove(box, [], canvas, { ...on, threshold: screenThreshold / 4 }).dx).toBe(0); // zoomed in: 2 units
  });

  it("uses rotated bounds so a rotated element centres by its visible box", () => {
    // 200×40 rotated 90° about its top-left: visible AABB spans x 516..556 (centre 536), not 556..756.
    const el = { x: 556, y: 200, width: 200, height: 40, rotation: 90 };
    const aabb = rotatedBounds(el);
    expect(aabb.x).toBeCloseTo(516);
    const r = snapMove(aabb, [], canvas, on);
    expect(aabb.x + aabb.width / 2 + r.dx).toBeCloseTo(540);
    // The unrotated box (centre 656) would not have snapped at all.
    expect(snapMove({ x: 556, y: 200, width: 200, height: 40 }, [], canvas, on).dx).toBe(0);
  });

  it("snaps to equal spacing between two elements", () => {
    const a = { x: 100, y: 100, width: 100, height: 100 }; // right = 200
    const b = { x: 500, y: 100, width: 100, height: 100 }; // left = 500
    // moving width 100 → centred start = 200 + (300-100)/2 = 300
    const r = snapMove({ x: 304, y: 100, width: 100, height: 100 }, [a, b], { width: 2000, height: 2000 }, on);
    expect(304 + r.dx).toBeCloseTo(300);
    expect(r.spacing).toHaveLength(2);
    expect(r.spacing[0]).toMatchObject({ orientation: "h", from: 200, to: 300 });
  });
});

describe("snapResize", () => {
  it("snaps the dragged right edge to the canvas centre while keeping the left edge fixed", () => {
    const r = snapResize({ x: 100, y: 100, width: 436, height: 50 }, { right: true }, [], canvas, on);
    expect(r.box.x).toBe(100);
    expect(r.box.x + r.box.width).toBeCloseTo(540);
    expect(r.guides[0]).toMatchObject({ orientation: "v", position: 540 });
  });

  it("snaps a dragged left edge and adjusts width", () => {
    const r = snapResize({ x: 6, y: 100, width: 200, height: 50 }, { left: true }, [], canvas, on);
    expect(r.box).toMatchObject({ x: 0, width: 206 });
  });

  it("refuses snaps that would collapse the box", () => {
    const r = snapResize({ x: 100, y: 100, width: 3, height: 50 }, { right: true }, [{ x: 100, y: 0, width: 0.5, height: 10 }], canvas, on, 2);
    expect(r.box.width).toBe(3);
  });
});

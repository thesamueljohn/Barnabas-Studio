import { describe, expect, it } from "vitest";
import { boxesIntersect, rotatedBounds, unionBox } from "@/lib/canvas/geometry";

describe("rotatedBounds", () => {
  it("returns the same box for rotation 0", () => {
    expect(rotatedBounds({ x: 10, y: 20, width: 100, height: 50, rotation: 0 })).toEqual({
      x: 10, y: 20, width: 100, height: 50,
    });
  });

  it("rotates about the top-left origin like Konva (90° clockwise)", () => {
    const b = rotatedBounds({ x: 100, y: 100, width: 40, height: 10, rotation: 90 });
    expect(b.x).toBeCloseTo(90);
    expect(b.y).toBeCloseTo(100);
    expect(b.width).toBeCloseTo(10);
    expect(b.height).toBeCloseTo(40);
  });

  it("grows the bounds for a 45° square", () => {
    const b = rotatedBounds({ x: 0, y: 0, width: 100, height: 100, rotation: 45 });
    expect(b.width).toBeCloseTo(141.421, 2);
    expect(b.height).toBeCloseTo(141.421, 2);
  });
});

describe("box helpers", () => {
  it("unions and intersects", () => {
    const u = unionBox([{ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 5, width: 10, height: 10 }]);
    expect(u).toEqual({ x: 0, y: 0, width: 30, height: 15 });
    expect(unionBox([])).toBeNull();
    expect(boxesIntersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 9, y: 9, width: 5, height: 5 })).toBe(true);
    expect(boxesIntersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 5, height: 5 })).toBe(false);
  });
});

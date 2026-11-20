import { describe, expect, it } from "vitest";
import { computeImageDraw } from "@/lib/canvas/imageFit";

describe("computeImageDraw", () => {
  it("cover crops the overflow equally when centred", () => {
    const d = computeImageDraw({ frameWidth: 100, frameHeight: 100, naturalWidth: 200, naturalHeight: 100 });
    expect(d).toMatchObject({ dx: 0, dy: 0, dw: 100, dh: 100, sh: 100, sw: 100, sy: 0 });
    expect(d.sx).toBeCloseTo(50);
  });

  it("contain letterboxes", () => {
    const d = computeImageDraw({ frameWidth: 100, frameHeight: 100, naturalWidth: 200, naturalHeight: 100, fit: "contain" });
    expect(d).toMatchObject({ dw: 100, dh: 50, dx: 0, dy: 25, sw: 200, sh: 100 });
  });

  it("stretch fills the frame", () => {
    const d = computeImageDraw({ frameWidth: 100, frameHeight: 50, naturalWidth: 10, naturalHeight: 10, fit: "stretch" });
    expect(d).toMatchObject({ dw: 100, dh: 50, sw: 10, sh: 10 });
  });

  it("zoom shrinks the source window and focus pans it", () => {
    const left = computeImageDraw({ frameWidth: 100, frameHeight: 100, naturalWidth: 200, naturalHeight: 200, zoom: 2, focusX: 0, focusY: 0 });
    const right = computeImageDraw({ frameWidth: 100, frameHeight: 100, naturalWidth: 200, naturalHeight: 200, zoom: 2, focusX: 1, focusY: 1 });
    // cover scale 0.5 × zoom 2 = 1 → a 100px window of the 200px source
    expect(left.sw).toBeCloseTo(100);
    expect(left.sx).toBe(0);
    expect(right.sx).toBeCloseTo(100);
  });
});

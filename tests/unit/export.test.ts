import { describe, expect, it } from "vitest";
import { exportDimensions, assertExportable } from "@/lib/export/limits";
import { pageFileName, safeFileName } from "@/lib/export/names";

describe("export helpers", () => {
  it("computes output pixel size from design size and scale", () => {
    expect(exportDimensions({ width: 1080, height: 1350 }, 2)).toEqual({ width: 2160, height: 2700 });
    expect(exportDimensions({ width: 1080, height: 1080 }, 0.5)).toEqual({ width: 540, height: 540 });
  });

  it("refuses sizes the browser can't render", () => {
    expect(() => assertExportable({ width: 8000, height: 8000 }, 3)).toThrow(/too large/);
    expect(() => assertExportable({ width: 1080, height: 1080 }, 3)).not.toThrow();
  });

  it("sanitises file names", () => {
    expect(safeFileName('My: "design"/v2?')).toBe("My designv2");
    expect(safeFileName("   ")).toBe("design");
    expect(safeFileName("trailing dots...")).toBe("trailing dots");
  });

  it("names pages in order with zero padding", () => {
    expect(pageFileName("Quote", 0, 1, "png")).toBe("Quote.png");
    expect(pageFileName("Quote", 0, 5, "png")).toBe("Quote-01.png");
    expect(pageFileName("Quote", 11, 12, "jpeg")).toBe("Quote-12.jpg");
    expect(pageFileName("Quote", 0, 120, "png")).toBe("Quote-001.png");
  });
});

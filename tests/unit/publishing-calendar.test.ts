import { describe, expect, it } from "vitest";
import { dayKey, groupByDay, monthGrid, monthRange } from "@/lib/publishing/calendar";
import type { CalendarPost } from "@/lib/publishing/types";

describe("calendar maths", () => {
  it("builds Monday-first whole weeks that contain every day of the month", () => {
    const grid = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(grid.length % 7).toBe(0);
    expect(grid[0]!.date.getDay()).toBe(1);
    expect(grid[1]!.key).toBe("2026-12-01");
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });
  it("covers a month that starts on Monday with no leading days", () => {
    const grid = monthGrid(2026, 5); // June 2026 starts on a Monday
    expect(grid[0]!.key).toBe("2026-06-01");
  });
  it("queries from the first of the month to the first of the next, across the year end", () => {
    const { start, end } = monthRange(2026, 11);
    expect(dayKey(start)).toBe("2026-12-01");
    expect(dayKey(end)).toBe("2027-01-01");
  });
  it("groups posts by local day, earliest first", () => {
    const mk = (id: string, publishDate: string) => ({ id, publishDate, content: "", state: "QUEUE", channel: { id: "c", name: "n", platform: "x" } }) as CalendarPost;
    const a = mk("a", new Date(2026, 11, 5, 15).toISOString());
    const b = mk("b", new Date(2026, 11, 5, 9).toISOString());
    const c = mk("c", new Date(2026, 11, 6, 9).toISOString());
    const g = groupByDay([a, c, b]);
    expect(g.get("2026-12-05")!.map((p) => p.id)).toEqual(["b", "a"]);
    expect(g.get("2026-12-06")!.map((p) => p.id)).toEqual(["c"]);
  });
});

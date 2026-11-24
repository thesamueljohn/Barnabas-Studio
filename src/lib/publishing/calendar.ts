import type { CalendarPost } from "./types";

/** First instant of a month in local time, and the first instant of the next, as ISO strings for the Postiz query. */
export function monthRange(year: number, month: number): { start: Date; end: Date } {
  return { start: new Date(year, month, 1), end: new Date(year, month + 1, 1) };
}

export interface DayCell {
  date: Date;
  inMonth: boolean;
  key: string;
}

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dayKey = key;

/** A Monday-first grid of whole weeks covering the month. */
export function monthGrid(year: number, month: number): DayCell[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const date = new Date(year, month, 1 - lead + i);
    return { date, inMonth: date.getMonth() === month, key: key(date) };
  });
}

/** Posts grouped by local day, earliest first. */
export function groupByDay(posts: readonly CalendarPost[]): Map<string, CalendarPost[]> {
  const out = new Map<string, CalendarPost[]>();
  for (const p of [...posts].sort((a, b) => Date.parse(a.publishDate) - Date.parse(b.publishDate))) {
    const k = key(new Date(p.publishDate));
    out.set(k, [...(out.get(k) ?? []), p]);
  }
  return out;
}

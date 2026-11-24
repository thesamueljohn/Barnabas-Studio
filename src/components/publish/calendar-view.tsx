"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dayKey, groupByDay, monthGrid, monthRange } from "@/lib/publishing/calendar";
import { getPublishClient } from "@/lib/publishing/client";
import type { CalendarPost, CalendarState } from "@/lib/publishing/types";

const STATE: Record<CalendarState, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "bg-muted text-foreground" },
  QUEUE: { label: "Scheduled", className: "bg-primary/10 text-foreground" },
  PUBLISHED: { label: "Published", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  ERROR: { label: "Failed", className: "bg-destructive/10 text-destructive" },
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Month view of what Postiz holds. Each load is one Postiz request (about 30 an hour are allowed), so it only loads on a click. */
export function CalendarView() {
  const today = new Date();
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [posts, setPosts] = useState<CalendarPost[] | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = new Date(cursor.year, cursor.month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const cursorKey = `${cursor.year}-${cursor.month}`;
  const stale = loadedFor !== cursorKey;
  const grid = monthGrid(cursor.year, cursor.month);
  const weeks = Array.from({ length: grid.length / 7 }, (_, w) => grid.slice(w * 7, w * 7 + 7));
  const byDay = groupByDay(posts ?? []);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      const { start, end } = monthRange(cursor.year, cursor.month);
      setPosts(await getPublishClient().calendar(start.toISOString(), end.toISOString()));
      setLoadedFor(cursorKey);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the calendar.");
    } finally {
      setBusy(false);
    }
  }
  const move = (delta: number) => {
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <section aria-label="Calendar" data-testid="publish-calendar" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft />
          </Button>
          <h2 className="min-w-36 text-center text-sm font-medium" aria-live="polite">
            {label}
          </h2>
          <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight />
          </Button>
        </div>
        <Button size="sm" variant={stale ? "default" : "outline"} onClick={() => void load()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} {stale ? "Load this month from Postiz" : "Refresh"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {stale && !error && <p className="text-xs text-muted-foreground">Nothing is requested from Postiz until you press the button (Postiz allows about 30 requests an hour).</p>}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[40rem] table-fixed border-collapse text-xs" aria-label={label}>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d} scope="col" className="bg-muted px-1.5 py-1 text-left font-medium text-foreground">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]!.key}>
                {week.map((cell) => {
                  const items = stale ? [] : (byDay.get(cell.key) ?? []);
                  return (
                    <td key={cell.key} data-day={cell.key} className={`h-20 border align-top p-1 ${cell.inMonth ? "bg-card" : "bg-muted/60"}`}>
                      <div className={`mb-0.5 tabular-nums ${cell.key === dayKey(today) ? "font-semibold text-primary" : "text-foreground"}`}>
                        <span className="sr-only">{cell.date.toDateString()}</span>
                        <span aria-hidden>{cell.date.getDate()}</span>
                      </div>
                      <ul className="grid gap-0.5">
                        {items.map((p) => (
                          <li key={p.id} data-testid="calendar-post" data-state={p.state} className={`rounded px-1 py-0.5 ${STATE[p.state].className}`} title={p.error ?? p.content}>
                            <span className="font-medium">{new Date(p.publishDate).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span> {p.channel.name}
                            <span className="block truncate">
                              {STATE[p.state].label}
                              {p.content ? ` · ${p.content}` : ""}
                            </span>
                            {p.releaseURL && (
                              <a href={p.releaseURL} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 underline">
                                Open <ExternalLink className="size-3" aria-hidden />
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

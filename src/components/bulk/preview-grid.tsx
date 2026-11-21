"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, EyeOff, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { VariationInfo } from "@/hooks/use-variations";
import { isSerious } from "@/lib/bulk/fit";
import { toggleSkipped, variationSignature, type BulkJob } from "@/lib/bulk/job";
import { useBulkJob } from "@/lib/bulk/store";
import type { Project } from "@/lib/document/schema";
import { renderPreviews } from "@/lib/templates/previews";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const PAGE_SIZE = 24;

/** Rendered page previews for one variation; null until drawn. Cached by what the variation depends on. */
export function useVariationPreview(jobId: string, info: VariationInfo, sourceStamp: number, width: number): string[] | null {
  const [state, setState] = useState<{ key: string; urls: string[] } | null>(null);
  const key = `bulk:${jobId}:${info.row.id}:${variationSignature(info.values, sourceStamp)}`;
  const project: Project = info.project;
  useEffect(() => {
    let cancelled = false;
    renderPreviews(project, width, key)
      .then((urls) => !cancelled && setState({ key, urls }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key, project, width]);
  return state?.key === key ? state.urls : null;
}

export const attentionOf = (v: VariationInfo) => ({
  serious: v.issues.filter(isSerious).length,
  hints: v.issues.length - v.issues.filter(isSerious).length,
  empty: v.empty.length,
});

const needsAttention = (v: VariationInfo) => {
  const a = attentionOf(v);
  return a.serious + a.hints + a.empty > 0;
};

function Card({ job, info, sourceStamp, onOpen }: { job: BulkJob; info: VariationInfo; sourceStamp: number; onOpen: () => void }) {
  const update = useBulkJob((s) => s.update);
  const previews = useVariationPreview(job.id, info, sourceStamp, 360);
  const a = attentionOf(info);
  const first = Object.values(info.values).find((v) => v.trim()) ?? "(empty)";
  const edited = info.row.id in job.overrides;

  return (
    <article className={cn("group", info.skipped && "opacity-50")} data-testid="variation-card" data-row={info.index + 1}>
      <button
        type="button"
        onClick={onOpen}
        className="relative block w-full rounded-xl border bg-pasteboard p-3 text-left transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="sr-only">Open variation {info.index + 1}</span>
        <div className="flex h-44 items-center justify-center">
          {previews?.[0] ? (
            // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
            <img src={previews[0]} alt="" draggable={false} className="max-h-full max-w-full object-contain shadow-sm ring-1 ring-black/5" />
          ) : (
            <Skeleton className="h-full w-3/5" />
          )}
        </div>
        <div className="absolute top-2 left-2 flex gap-1">
          {a.serious > 0 && (
            <span title="Text doesn’t fit" className="flex items-center gap-1 rounded-full bg-destructive px-1.5 py-0.5 text-[11px] font-medium text-white" data-testid="badge-serious">
              <AlertTriangle className="size-3" /> {a.serious}
            </span>
          )}
          {a.hints > 0 && (
            <span title="Text grew a lot" className="flex items-center gap-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-medium text-white" data-testid="badge-hint">
              <Info className="size-3" /> {a.hints}
            </span>
          )}
          {a.empty > 0 && (
            <span title="Blank values" className="rounded-full bg-muted-foreground px-1.5 py-0.5 text-[11px] font-medium text-white" data-testid="badge-empty">
              blank
            </span>
          )}
        </div>
        {info.project.pages.length > 1 && <span className="absolute top-2 right-2 rounded-full bg-card px-2 py-0.5 text-[11px] font-medium shadow-sm">{info.project.pages.length} pages</span>}
      </button>
      <div className="mt-1.5 flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">
            #{info.index + 1} · {first}
          </div>
          <div className="text-xs text-muted-foreground">
            {edited ? "Edited · " : ""}
            {info.skipped ? "Skipped" : "Included"}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={info.skipped ? `Include variation ${info.index + 1}` : `Skip variation ${info.index + 1}`} onClick={() => update(toggleSkipped(info.row.id))}>
          <EyeOff className={info.skipped ? "text-primary" : undefined} />
        </Button>
      </div>
    </article>
  );
}

export function PreviewGrid({ job, items, sourceStamp, onOpen }: { job: BulkJob; items: VariationInfo[]; sourceStamp: number; onOpen: (rowId: string) => void }) {
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [page, setPage] = useState(0);
  const shown = onlyAttention ? items.filter(needsAttention) : items;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const flagged = items.filter(needsAttention).length;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span data-testid="preview-summary">
          {items.length} variation{items.length === 1 ? "" : "s"}
          {flagged > 0 ? ` · ${flagged} need attention` : " · all look fine"}
        </span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={onlyAttention} onChange={(e) => { setOnlyAttention(e.target.checked); setPage(0); }} />
          Only show ones needing attention
        </label>
      </div>
      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing needs attention.</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((v) => (
            <Card key={v.row.id} job={job} info={v} sourceStamp={sourceStamp} onOpen={() => onOpen(v.row.id)} />
          ))}
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">
            {current + 1} / {pages}
          </span>
          <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}

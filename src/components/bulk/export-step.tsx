"use client";

import { canEncodeWebp } from "@/lib/export/vector";
import { useRef, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/editor/properties/fields";
import { Button } from "@/components/ui/button";
import type { VariationInfo } from "@/hooks/use-variations";
import { exportBulk, ExportCancelled, type BulkItem, type BulkProgress, type BulkResult } from "@/lib/bulk/export";
import { isSerious } from "@/lib/bulk/fit";
import { unmappedVariables, type BulkJob } from "@/lib/bulk/job";
import { assertExportable, exportDimensions, type ExportFormat } from "@/lib/export/renderPage";
import type { Project } from "@/lib/document/schema";

const SCALES = [1, 2, 3] as const;

export function ExportStep({ job, source, items, variables }: { job: BulkJob; source: Project; items: VariationInfo[]; variables: string[] }) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [scale, setScale] = useState<number>(1);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const included = items.filter((i) => !i.skipped);
  const pagesEach = source.pages.length;
  const unmapped = unmappedVariables(job, variables);
  const serious = included.filter((i) => i.issues.some(isSerious)).length;
  const out = exportDimensions(source, scale);
  let tooLarge: string | null = null;
  try {
    assertExportable(source, scale);
  } catch (e) {
    tooLarge = e instanceof Error ? e.message : "Too large";
  }
  const busy = progress !== null;
  const blocked = included.length === 0 || variables.length === 0 || tooLarge !== null;

  async function run() {
    setError(null);
    setResult(null);
    const controller = new AbortController();
    abort.current = controller;
    setProgress({ done: 0, total: included.length, failed: 0 });
    try {
      const nameCol = job.nameColumn;
      // If the name column feeds a variable, use that value so per-variation edits show in the file name.
      const nameVariable = nameCol ? variables.find((v) => job.mapping[v] === nameCol) : undefined;
      const labelFor = (i: VariationInfo, col: string) => (nameVariable ? (i.values[nameVariable] ?? "") : (i.row.cells[col] ?? ""));
      const list: BulkItem[] = included.map((i) => ({
        row: i.index + 1,
        label: nameCol ? labelFor(i, nameCol) : "",
        project: i.project,
      }));
      const r = await exportBulk(job.name, list, { format, scale }, { signal: controller.signal, onProgress: setProgress });
      setResult(r);
      if (r.failures.length) toast.warning(`Exported ${r.variations} of ${included.length}. ${r.failures.length} failed.`);
      else toast.success(`Downloaded ${r.filename}`);
    } catch (e) {
      if (e instanceof ExportCancelled) toast.info("Export cancelled. Nothing was downloaded.");
      else setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setProgress(null);
      abort.current = null;
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">Format</span>
          <Segmented
            label="Format"
            value={format}
            onChange={setFormat}
            options={[
              { value: "png", label: "PNG" },
              { value: "jpeg", label: "JPEG" },
              ...(canEncodeWebp() ? [{ value: "webp" as const, label: "WebP" }] : []),
            ]}
          />
        </div>
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">Size</span>
          <Segmented label="Scale" value={String(scale)} onChange={(v) => setScale(Number(v))} options={SCALES.map((s) => ({ value: String(s), label: `${s}×`, title: `${s}× scale` }))} />
        </div>
      </div>
      <p className="text-sm text-muted-foreground" data-testid="export-summary">
        {included.length} of {items.length} variation{items.length === 1 ? "" : "s"} will export
        {pagesEach > 1 ? `, ${pagesEach} pages each (${included.length * pagesEach} images)` : ""} at {out.width} × {out.height} px, in one ZIP.
      </p>
      {tooLarge && <p role="alert" className="text-sm text-destructive">{tooLarge}</p>}
      {unmapped.length > 0 && variables.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {unmapped.map((m) => `{{${m}}}`).join(", ")} {unmapped.length === 1 ? "is" : "are"} not mapped, so {unmapped.length === 1 ? "it" : "they"} will be blank.
        </p>
      )}
      {serious > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="export-fit-warning">
          {serious} included variation{serious === 1 ? " has" : "s have"} text that doesn’t fit. Review them above, or export anyway.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void run()} disabled={busy || blocked}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />} Export {included.length} design{included.length === 1 ? "" : "s"}
        </Button>
        {busy && (
          <Button variant="outline" onClick={() => abort.current?.abort()}>
            <X /> Cancel
          </Button>
        )}
      </div>

      {progress && (
        <div className="grid gap-1.5" data-testid="export-progress">
          <progress className="h-2 w-full accent-[var(--primary)]" max={progress.total} value={progress.done} aria-label="Export progress" />
          <span className="text-xs text-muted-foreground tabular-nums">
            {progress.done} of {progress.total}
            {progress.failed ? ` · ${progress.failed} failed` : ""}
          </span>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {result && (
        <div className="rounded-lg bg-muted p-3 text-sm" role="status" data-testid="export-result">
          Downloaded <strong>{result.filename}</strong>: {result.variations} design{result.variations === 1 ? "" : "s"}, {result.files} image{result.files === 1 ? "" : "s"}.
          {result.failures.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-destructive">
              {result.failures.map((f) => (
                <li key={f.row}>
                  Row {f.row}: {f.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

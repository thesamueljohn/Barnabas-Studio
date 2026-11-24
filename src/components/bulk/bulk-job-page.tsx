"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, FileWarning, Loader2, SearchX, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useRouteId } from "@/components/pwa/use-route-id";
import { useVariations } from "@/hooks/use-variations";
import { renameJob, syncVariables } from "@/lib/bulk/job";
import { useBulkJob } from "@/lib/bulk/store";
import { DataStep } from "./data-step";
import { ExportStep } from "./export-step";
import { PublishStep } from "./publish-step";
import { MappingStep } from "./mapping-step";
import { PreviewGrid } from "./preview-grid";
import { VariationDialog } from "./variation-dialog";

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="font-heading text-xl font-semibold tracking-tight">
        <span className="mr-2 text-muted-foreground">{n}.</span>
        {title}
      </h2>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Notice({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-24 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">{icon}</div>
      <h1 className="font-heading text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
      <Link href="/bulk" className={buttonVariants()}>
        Back to bulk jobs
      </Link>
    </div>
  );
}

function SaveIndicator() {
  const status = useBulkJob((s) => s.saveStatus);
  const error = useBulkJob((s) => s.saveError);
  return (
    <div role="status" aria-live="polite" data-testid="bulk-save-status" data-status={status} className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {status === "saving" && (
        <>
          <Loader2 className="size-3.5 animate-spin" /> Saving…
        </>
      )}
      {status === "saved" && (
        <>
          <Check className="size-3.5 text-primary" /> Saved
        </>
      )}
      {status === "error" && (
        <span className="flex items-center gap-1.5 text-destructive" title={error ?? undefined}>
          <TriangleAlert className="size-3.5" /> Not saved
        </span>
      )}
    </div>
  );
}

function JobName({ name }: { name: string }) {
  const update = useBulkJob((s) => s.update);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const v = (draft ?? name).trim();
    setDraft(null);
    if (v) update(renameJob(v));
  };
  return (
    <Input
      aria-label="Bulk job name"
      value={draft ?? name}
      maxLength={200}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="h-9 w-full max-w-md text-lg font-semibold"
    />
  );
}

export function BulkJobPage({ id: routeId }: { id: string }) {
  const id = useRouteId(routeId, "bulk");
  const open = useBulkJob((s) => s.open);
  const close = useBulkJob((s) => s.close);
  const load = useBulkJob((s) => s.load);
  const job = useBulkJob((s) => s.job);
  const source = useBulkJob((s) => s.source);
  const sourceMissing = useBulkJob((s) => s.sourceMissing);
  const update = useBulkJob((s) => s.update);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const { ready, variables, items } = useVariations(job, source);

  useEffect(() => {
    void open(id);
    const flush = () => void useBulkJob.getState().flush();
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      close();
    };
  }, [id, open, close]);

  // Keep the mapping in step with the variables the template uses now.
  const variableKey = variables.join("|");
  useEffect(() => {
    if (source) update(syncVariables(variableKey ? variableKey.split("|") : []));
  }, [source, variableKey, update]);

  if (load.status === "idle" || load.status === "loading") {
    return (
      <div className="mx-auto max-w-5xl px-6 py-10" role="status" aria-busy="true" aria-label="Loading bulk job">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="mt-6 h-48 w-full" />
      </div>
    );
  }
  if (load.status === "missing") return <Notice icon={<SearchX className="size-6" />} title="Bulk job not found" body="It may have been deleted, or it was created in a different browser." />;
  if (load.status === "error") return <Notice icon={<FileWarning className="size-6" />} title="Couldn’t open this bulk job" body={load.message} />;
  if (!job) return null;

  if (sourceMissing || !source) {
    return <Notice icon={<FileWarning className="size-6" />} title="The template design is gone" body="This job was made from a design that has been deleted or can’t be opened. Create a new bulk job from another design." />;
  }

  const hasRows = job.rows.length > 0;
  const sampleToken = "{{quote}}";

  return (
    <div className="mx-auto w-full max-w-5xl px-6 pb-24">
      <header className="py-8">
        <Link href="/bulk" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 mb-2" })}>
          <ArrowLeft /> Bulk jobs
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <JobName name={job.name} />
          <SaveIndicator />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Template:{" "}
          <Link href={`/design/${source.id}`} className="font-medium text-foreground underline underline-offset-2">
            {source.name}
          </Link>{" "}
          · {source.width}×{source.height}px{source.pages.length > 1 ? ` · ${source.pages.length} pages each` : ""}. Changes you make to the template appear here.
        </p>
      </header>

      <div className="grid gap-5">
        <Step n={1} title="Variables in your template" hint="Any text containing a placeholder like {{quote}} is filled in for each row.">
          {variables.length === 0 ? (
            <div className="rounded-lg border border-dashed p-4 text-sm" data-testid="no-variables">
              <p className="font-medium">No variables found yet.</p>
              <p className="mt-1 text-muted-foreground">
                Open the template and type placeholders such as <code className="rounded bg-muted px-1">{sampleToken}</code> and <code className="rounded bg-muted px-1">{"{{author}}"}</code> into your text, then come back.
              </p>
              <Link href={`/design/${source.id}`} className={buttonVariants({ variant: "outline", size: "sm", className: "mt-3" })}>
                Edit the template
              </Link>
            </div>
          ) : (
            <ul className="flex flex-wrap gap-2" data-testid="variables">
              {variables.map((v) => (
                <li key={v}>
                  <code className="rounded-full border bg-muted px-3 py-1 text-sm">{`{{${v}}}`}</code>
                </li>
              ))}
            </ul>
          )}
        </Step>

        {variables.length > 0 && (
          <>
            <Step n={2} title="Your data" hint="Paste a table or choose a file.">
              <DataStep job={job} variables={variables} />
            </Step>
            {hasRows && (
              <Step n={3} title="Match columns to variables">
                <MappingStep job={job} variables={variables} />
              </Step>
            )}
            {hasRows && (
              <Step n={4} title="Preview and fix" hint="Click a design to edit its text. Skipped designs aren’t exported.">
                {ready ? (
                  <PreviewGrid job={job} items={items} sourceStamp={source.updatedAt} onOpen={setOpenRow} />
                ) : (
                  <p className="text-sm text-muted-foreground">Loading fonts…</p>
                )}
              </Step>
            )}
            {hasRows && ready && (
              <Step n={5} title="Export" hint="One ZIP with every included design.">
                <ExportStep job={job} source={source} items={items} variables={variables} />
              </Step>
            )}
            {hasRows && ready && (
              <Step n={6} title="Publish (optional)" hint="Drafts or scheduled posts in your team’s Postiz.">
                <PublishStep job={job} items={items} />
              </Step>
            )}
          </>
        )}
      </div>

      <VariationDialog job={job} items={items} variables={variables} sourceStamp={source.updatedAt} rowId={openRow} onClose={() => setOpenRow(null)} />
    </div>
  );
}


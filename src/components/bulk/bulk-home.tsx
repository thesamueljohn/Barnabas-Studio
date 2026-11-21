"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Boxes, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/editor/properties/fields";
import { Skeleton } from "@/components/ui/skeleton";
import { createBulkJob } from "@/lib/bulk/job";
import { timeAgo } from "@/lib/format";
import { getBulkJobRepository, getProjectRepository, type ProjectListItem } from "@/lib/persistence";
import type { BulkJobListItem } from "@/lib/persistence/repository";

/** Creates a job for `projectId` and opens it. */
export async function startBulkJob(projectId: string, name: string): Promise<string> {
  const job = await getBulkJobRepository().create(createBulkJob({ name, sourceProjectId: projectId }));
  return job.id;
}

export function NewJobDialog({ open, onOpenChange, initialProjectId }: { open: boolean; onOpenChange: (o: boolean) => void; initialProjectId?: string }) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectListItem[] | null>(null);
  const [projectId, setProjectId] = useState(initialProjectId ?? "");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getProjectRepository()
      .list()
      .then((items) => {
        if (cancelled) return;
        setProjects(items);
        setProjectId((cur) => cur || items[0]?.id || "");
      })
      .catch(() => !cancelled && setProjects([]));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const chosen = projects?.find((p) => p.id === projectId);

  async function create() {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      router.push(`/bulk/${await startBulkJob(chosen.id, name.trim() || `${chosen.name} batch`)}`);
    } catch (e) {
      setBusy(false);
      toast.error(e instanceof Error ? e.message : "Couldn’t create the bulk job.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <DialogHeader>
            <DialogTitle>New bulk job</DialogTitle>
            <DialogDescription>Pick the design to use as the template. You can edit it afterwards and the job follows.</DialogDescription>
          </DialogHeader>
          {projects === null ? (
            <Skeleton className="h-9 w-full" />
          ) : projects.length === 0 ? (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">You don’t have any designs yet. Create one first, or start from a template.</p>
          ) : (
            <div className="grid gap-1.5">
              <Label>Template design</Label>
              <NativeSelect label="Template design" value={projectId} onChange={setProjectId}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.width}×{p.height}
                    {p.pageCount > 1 ? `, ${p.pageCount} pages` : ""})
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="job-name">Job name (optional)</Label>
            <Input id="job-name" value={name} maxLength={200} placeholder={chosen ? `${chosen.name} batch` : ""} onChange={(e) => setName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!chosen || busy}>
              Create bulk job
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BulkHome() {
  const [jobs, setJobs] = useState<BulkJobListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(() => {
    getBulkJobRepository()
      .list()
      .then((j) => {
        setJobs(j);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn’t load bulk jobs."));
  }, []);
  useEffect(refresh, [refresh]);

  async function remove(job: BulkJobListItem) {
    if (!window.confirm(`Delete “${job.name}”? The template design isn’t affected.`)) return;
    try {
      await getBulkJobRepository().remove(job.id);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn’t delete the job.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-6 pb-20">
      <header className="py-8">
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 mb-2" })}>
          <ArrowLeft /> Dashboard
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight">Bulk create</h1>
            <p className="text-sm text-muted-foreground">Fill one design with many rows of text and export them all in one ZIP.</p>
          </div>
          <Button onClick={() => setCreating(true)}>
            <Plus /> New bulk job
          </Button>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-4 text-destructive" />
          <div className="flex-1">{error}</div>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      )}
      {!error && jobs === null && <Skeleton className="h-20 w-full" />}
      {jobs?.length === 0 && (
        <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <Boxes className="size-5" />
          </div>
          <div className="mt-3 text-sm font-medium">No bulk jobs yet</div>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Put placeholders like {"{{quote}}"} in a design’s text, then create a job to fill them from a spreadsheet.
          </p>
        </div>
      )}
      {jobs && jobs.length > 0 && (
        <ul className="grid gap-3" data-testid="bulk-jobs">
          {jobs.map((j) => (
            <li key={j.id} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4" data-testid="bulk-job-row">
              <Link href={`/bulk/${j.id}`} className="min-w-0 flex-1 rounded focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" aria-label={`Open ${j.name}`}>
                <div className="truncate font-medium">{j.name}</div>
                <div className="text-xs text-muted-foreground">
                  {j.rowCount} row{j.rowCount === 1 ? "" : "s"} · {timeAgo(j.updatedAt)}
                </div>
              </Link>
              <Button variant="ghost" size="icon-sm" aria-label={`Delete ${j.name}`} onClick={() => void remove(j)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <NewJobDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

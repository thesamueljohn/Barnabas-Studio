"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { VariationInfo } from "@/hooks/use-variations";
import { describeIssue, isSerious } from "@/lib/bulk/fit";
import { clearOverrides, setOverride, toggleSkipped, type BulkJob } from "@/lib/bulk/job";
import { useBulkJob } from "@/lib/bulk/store";
import { cloneProject } from "@/lib/document/factories";
import { getProjectRepository } from "@/lib/persistence";
import { useVariationPreview } from "./preview-grid";

const DEBOUNCE_MS = 350;

/** Textarea that commits after a pause, so each keystroke doesn't redraw the preview. */
function VariableField({ name, value, onCommit }: { name: string; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const commit = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    onCommit(v);
    setDraft(null);
  };

  return (
    <label className="grid gap-1.5 text-sm font-medium">
      <code className="w-fit rounded bg-muted px-1.5 py-0.5 text-xs">{`{{${name}}}`}</code>
      <textarea
        aria-label={`Value of ${name}`}
        value={draft ?? value}
        rows={3}
        onChange={(e) => {
          setDraft(e.target.value);
          if (timer.current) clearTimeout(timer.current);
          const v = e.target.value;
          timer.current = setTimeout(() => commit(v), DEBOUNCE_MS);
        }}
        onBlur={() => {
          if (draft !== null) commit(draft);
        }}
        className="rounded-lg border border-input bg-transparent p-2 text-sm font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </label>
  );
}

function Body({ job, info, variables, sourceStamp, onClose }: { job: BulkJob; info: VariationInfo; variables: string[]; sourceStamp: number; onClose: () => void }) {
  const update = useBulkJob((s) => s.update);
  const router = useRouter();
  const previews = useVariationPreview(job.id, info, sourceStamp, 520);
  const edited = info.row.id in job.overrides;
  const multi = info.project.pages.length > 1;
  const [opening, setOpening] = useState(false);

  async function openAsDesign() {
    setOpening(true);
    try {
      const copy = cloneProject(info.project, `${job.name} #${info.index + 1}`);
      copy.kind = copy.pages.length > 1 ? "carousel" : "design";
      const saved = await getProjectRepository().create(copy);
      router.push(`/design/${saved.id}`);
    } catch (e) {
      setOpening(false);
      toast.error(e instanceof Error ? e.message : "Couldn’t create the design.");
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Variation #{info.index + 1}</DialogTitle>
        <DialogDescription>
          Edit the text for just this variation. Your data and the other variations aren’t changed.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
        <div tabIndex={0} role="region" aria-label="Page previews" className="flex max-h-[55vh] gap-3 overflow-auto rounded-lg bg-pasteboard p-3 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" data-testid="variation-preview">
          {(previews ?? Array.from({ length: info.project.pages.length }, () => null)).map((u, i) =>
            u ? (
              // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
              <img key={i} src={u} alt={`Page ${i + 1}`} draggable={false} className="h-auto max-h-[50vh] w-auto shrink-0 shadow-sm ring-1 ring-black/5" />
            ) : (
              <Skeleton key={i} className="h-64 w-48 shrink-0" />
            ),
          )}
        </div>
        <div className="grid content-start gap-3">
          {variables.map((v) => (
            <VariableField key={v} name={v} value={info.values[v] ?? ""} onCommit={(value) => update(setOverride(info.row.id, v, value))} />
          ))}
          {info.issues.length > 0 && (
            <ul className="grid gap-1 text-sm" data-testid="variation-issues">
              {info.issues.map((issue, i) => (
                <li key={i} className={isSerious(issue) ? "text-destructive" : "text-amber-700"}>
                  {describeIssue(issue, multi)}
                </li>
              ))}
            </ul>
          )}
          {info.empty.length > 0 && <p className="text-sm text-muted-foreground">Blank: {info.empty.map((e) => `{{${e}}}`).join(", ")}.</p>}
        </div>
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" disabled={!edited} onClick={() => update(clearOverrides(info.row.id))}>
          Reset to imported data
        </Button>
        <Button variant="outline" onClick={() => update(toggleSkipped(info.row.id))}>
          {info.skipped ? "Include in export" : "Skip in export"}
        </Button>
        <Button variant="outline" disabled={opening} onClick={() => void openAsDesign()}>
          Open as a design
        </Button>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </>
  );
}

export function VariationDialog({ job, items, variables, sourceStamp, rowId, onClose }: { job: BulkJob; items: VariationInfo[]; variables: string[]; sourceStamp: number; rowId: string | null; onClose: () => void }) {
  const info = rowId ? items.find((i) => i.row.id === rowId) : undefined;
  return (
    <Dialog open={info !== undefined} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-4xl">{info && <Body job={job} info={info} variables={variables} sourceStamp={sourceStamp} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

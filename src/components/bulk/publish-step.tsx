"use client";

import { useMemo, useRef, useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/editor/properties/fields";
import { NotConfigured, PasscodeForm } from "@/components/publish/passcode-form";
import { useDesk } from "@/components/publish/use-desk";
import { Button } from "@/components/ui/button";
import type { VariationInfo } from "@/hooks/use-variations";
import type { BulkJob } from "@/lib/bulk/job";
import { renderPageToBlob } from "@/lib/export/renderPage";
import { getPublishRepository } from "@/lib/persistence";
import { maxVariations, planBulk, requestBudget, sendBulk, usableRequests } from "@/lib/publishing/bulk";
import { getPublishClient } from "@/lib/publishing/client";
import { MAX_CAPTION, MAX_IMAGES, type PostMode } from "@/lib/publishing/types";

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const guessCaption = (columns: string[]) => columns.find((c) => /caption|description|post|text/i.test(c)) ?? "";

/** One Postiz post per included variation, with the caption from a spreadsheet column. Nothing is sent until the button is pressed. */
export function PublishStep({ job, items }: { job: BulkJob; items: VariationInfo[] }) {
  const [opened, setOpened] = useState(false);
  const desk = useDesk(opened);
  const included = useMemo(() => items.filter((i) => !i.skipped), [items]);
  const pagesEach = included[0]?.project.pages.length ?? 1;

  const [chosen, setChosen] = useState<string[]>([]);
  const [column, setColumn] = useState(() => guessCaption(job.columns));
  const [suffix, setSuffix] = useState("");
  const [mode, setMode] = useState<PostMode>("draft");
  const [start, setStart] = useState(() => localInput(new Date(Date.now() + 24 * 3600_000)));
  const [every, setEvery] = useState(60);
  const [now, setNow] = useState(() => Date.now());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<string[] | null>(null);
  const abort = useRef<AbortController | null>(null);

  const channels = desk.state.phase === "ready" ? desk.state.channels : [];
  const perHour = desk.state.phase === "ready" ? desk.state.requestsPerHour : 30;
  const picked = channels.filter((c) => chosen.includes(c.id));
  const budget = requestBudget(included.length, pagesEach);
  const startMs = new Date(start).getTime();
  const startValid = mode === "draft" || (!Number.isNaN(startMs) && startMs > now);
  const tooManyPages = pagesEach > MAX_IMAGES;
  const overBudget = budget > usableRequests(perHour);
  const sending = progress !== null;
  const ready = included.length > 0 && picked.length > 0 && startValid && !overBudget && !tooManyPages && !sending;

  async function run() {
    setReport(null);
    const controller = new AbortController();
    abort.current = controller;
    setProgress({ done: 0, total: included.length });
    const byRow = new Map(included.map((i) => [i.index + 1, i]));
    const plan = planBulk({
      rows: included.map((i) => ({ row: i.index + 1, label: "", caption: column ? (i.row.cells[column] ?? "") : "" })),
      suffix,
      mode,
      ...(mode === "schedule" ? { startAt: startMs, everyMinutes: every } : {}),
    });
    try {
      const { outcomes, stopped } = await sendBulk(plan, {
        client: getPublishClient(),
        channels: picked.map((c) => ({ id: c.id, platform: c.platform })),
        mode,
        pagesEach,
        signal: controller.signal,
        render: (row, page, format, quality) => renderPageToBlob(byRow.get(row)!.project, page, { format, scale: 1, quality }),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const repo = getPublishRepository();
      for (const o of outcomes) {
        await repo
          .put({
            id: crypto.randomUUID(),
            createdAt: Date.now(),
            projectId: job.sourceProjectId,
            projectName: `${job.name} · row ${o.item.row}`,
            mode,
            ...(o.item.scheduledAt ? { scheduledAt: o.item.scheduledAt } : {}),
            caption: o.item.caption,
            channels: picked.map(({ id, name, platform }) => ({ id, name, platform })),
            pageCount: pagesEach,
            status: o.ok ? "sent" : "failed",
            postIds: o.postIds,
            ...(o.error ? { error: o.error } : {}),
          })
          .catch(() => undefined);
      }
      const ok = outcomes.filter((o) => o.ok).length;
      const lines = [`${ok} of ${plan.length} ${mode === "draft" ? "saved as drafts" : "scheduled"} in Postiz.`];
      for (const o of outcomes.filter((x) => !x.ok)) lines.push(`Row ${o.item.row} wasn't sent: ${o.error}`);
      if (stopped === "rate-limit") lines.push(`Stopped because Postiz's hourly limit was reached. ${plan.length - outcomes.length} variation(s) were not attempted: skip the ones already sent, wait about an hour, and send the rest.`);
      if (stopped === "cancelled") lines.push(`Cancelled. ${plan.length - outcomes.length} variation(s) were not attempted.`);
      setReport(lines);
      if (ok) toast.success(lines[0]);
    } finally {
      setProgress(null);
      abort.current = null;
    }
  }

  if (!opened)
    return (
      <div className="grid gap-2" data-testid="bulk-publish">
        <p className="text-sm text-muted-foreground">Send each variation to your team’s Postiz as its own draft or scheduled post, using a spreadsheet column as the caption. Opening this only checks the Publishing Desk; nothing is sent.</p>
        <Button variant="outline" className="justify-self-start" onClick={() => setOpened(true)}>
          <Send /> Send to Publishing Desk…
        </Button>
      </div>
    );

  return (
    <div className="grid gap-4" data-testid="bulk-publish">
      {desk.state.phase === "loading" && <p className="text-sm text-muted-foreground" role="status">Checking the Publishing Desk…</p>}
      {desk.state.phase === "not-configured" && <NotConfigured />}
      {desk.state.phase === "error" && <p role="alert" className="text-sm text-destructive">{desk.state.message}</p>}
      {desk.state.phase === "signed-out" && <PasscodeForm busy={desk.busy} error={desk.signInError} onSubmit={(p) => void desk.signIn(p)} />}

      {desk.state.phase === "ready" && (
        <>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-xs font-medium text-muted-foreground">Channels (every variation goes to all ticked channels)</legend>
            {channels.length === 0 && <p className="text-sm text-muted-foreground">No supported channels are connected in Postiz yet.</p>}
            {channels.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))} className="size-4 accent-primary" />
                <span className="font-medium">{c.name}</span>
                <span className="text-xs text-muted-foreground">{c.platform}</span>
              </label>
            ))}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label htmlFor="bulk-caption-col" className="text-xs font-medium text-muted-foreground">Caption column</label>
              <select id="bulk-caption-col" value={column} onChange={(e) => setColumn(e.target.value)} className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30">
                <option value="">No caption (images only)</option>
                {job.columns.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="bulk-suffix" className="text-xs font-medium text-muted-foreground">Added to every caption (hashtags, link)</label>
              <textarea id="bulk-suffix" rows={2} maxLength={MAX_CAPTION} value={suffix} onChange={(e) => setSuffix(e.target.value)} className="rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm dark:bg-input/30" />
            </div>
          </div>

          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">When</span>
            <Segmented label="When" value={mode} onChange={(m) => { setNow(Date.now()); setMode(m); }} options={[{ value: "draft", label: "Save as drafts" }, { value: "schedule", label: "Schedule" }]} />
            {mode === "schedule" && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="grid gap-1 text-xs text-muted-foreground">First post
                  <input type="datetime-local" value={start} onChange={(e) => { setNow(Date.now()); setStart(e.target.value); }} className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground dark:bg-input/30" aria-invalid={!startValid || undefined} />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">Then every (minutes)
                  <input type="number" min={1} max={10080} value={every} onChange={(e) => setEvery(Math.max(1, Number(e.target.value) || 1))} className="h-8 w-28 rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground dark:bg-input/30" />
                </label>
                {!startValid && <p role="alert" className="text-xs text-destructive">Pick a time in the future.</p>}
              </div>
            )}
          </div>

          <p data-testid="bulk-publish-summary" className="rounded-lg bg-muted p-2.5 text-xs">
            You are about to send {included.length} post{included.length === 1 ? "" : "s"} ({pagesEach} image{pagesEach === 1 ? "" : "s"} each) to {picked.map((c) => c.name).join(", ") || "no channel yet"}, {mode === "draft" ? "saved as drafts (not published)" : `scheduled every ${every} min from ${Number.isNaN(startMs) ? "…" : new Date(startMs).toLocaleString()}`}. This uses {budget} of Postiz’s ~{perHour} requests per hour.
          </p>
          {overBudget && (
            <p role="alert" data-testid="bulk-publish-budget" className="rounded-lg border border-destructive/40 p-2.5 text-xs">
              That is too many for one hour. Postiz is set to allow about {perHour} requests an hour, which fits {maxVariations(pagesEach, perHour)} variation{maxVariations(pagesEach, perHour) === 1 ? "" : "s"} of {pagesEach} page{pagesEach === 1 ? "" : "s"}. Skip some variations above and send the rest in a later hour.
            </p>
          )}
          {tooManyPages && <p role="alert" className="text-xs text-destructive">A post can hold at most {MAX_IMAGES} images.</p>}

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void run()} disabled={!ready} data-testid="bulk-publish-send">
              {sending ? <Loader2 className="animate-spin" /> : <Send />} {mode === "draft" ? "Save" : "Schedule"} {included.length} post{included.length === 1 ? "" : "s"} in Postiz
            </Button>
            {sending && (
              <Button variant="outline" onClick={() => abort.current?.abort()}>
                <X /> Stop after this one
              </Button>
            )}
            {progress && <span className="text-xs text-muted-foreground tabular-nums" role="status">{progress.done} of {progress.total}</span>}
          </div>
          {report && (
            <ul role="status" data-testid="bulk-publish-report" className="grid gap-1 rounded-lg bg-muted p-3 text-sm">
              {report.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

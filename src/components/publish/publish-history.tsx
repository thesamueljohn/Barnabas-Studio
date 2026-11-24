"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lock, Send, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { getPublishRepository, type PublishRecord } from "@/lib/persistence";
import { CalendarView } from "./calendar-view";
import { NotConfigured, PasscodeForm } from "./passcode-form";
import { useDesk } from "./use-desk";

const statusText = (r: PublishRecord) => (r.status === "failed" ? `Not sent: ${r.error ?? "failed"}` : r.mode === "draft" ? "Draft in Postiz" : `Scheduled for ${new Date(r.scheduledAt ?? r.createdAt).toLocaleString()}`);

/** What this device has sent to the Publishing Desk, plus the connected channels. Posts themselves live in Postiz. */
export function PublishHistory() {
  const desk = useDesk(true);
  const [records, setRecords] = useState<PublishRecord[] | null>(null);
  const refresh = useCallback(() => void getPublishRepository().list().then(setRecords, () => setRecords([])), []);
  useEffect(refresh, [refresh]);

  return (
    <div className="mx-auto grid max-w-5xl gap-6 p-6" data-testid="publish-page">
      <div>
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 mb-3" })}>
          <ArrowLeft /> Designs
        </Link>
        <h1 className="font-heading text-2xl font-semibold">Publishing Desk</h1>
        <p className="mt-1 text-sm text-muted-foreground">Open a design and choose Export → Send to Publishing Desk to draft or schedule a post. Postiz does the posting; this page lists what was sent from this device.</p>
      </div>

      <section aria-label="Connection" className="rounded-xl border bg-card p-4">
        {desk.state.phase === "loading" && <p className="text-sm text-muted-foreground">Checking…</p>}
        {desk.state.phase === "not-configured" && <NotConfigured />}
        {desk.state.phase === "error" && <p role="alert" className="text-sm text-destructive">{desk.state.message}</p>}
        {desk.state.phase === "signed-out" && <PasscodeForm busy={desk.busy} error={desk.signInError} onSubmit={(p) => void desk.signIn(p)} />}
        {desk.state.phase === "ready" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm" data-testid="publish-channels">
              <Send className="mr-1.5 inline size-4" aria-hidden />
              {desk.state.channels.length ? `Connected channels: ${desk.state.channels.map((c) => c.name).join(", ")}` : "Unlocked. No supported channels are connected in Postiz yet."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void desk.signOut()}>
              <Lock /> Lock
            </Button>
          </div>
        )}
      </section>

      {desk.state.phase === "ready" && <CalendarView />}

      <section aria-label="Sent from this device">
        <h2 className="mb-2 text-sm font-medium">Sent from this device</h2>
        {records && records.length === 0 && <p className="text-sm text-muted-foreground" data-testid="publish-empty">Nothing yet.</p>}
        <ul className="grid gap-2">
          {records?.map((r) => (
            <li key={r.id} data-testid="publish-record" data-status={r.status} className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{r.projectName}</div>
                <div className="text-xs text-muted-foreground">
                  {r.channels.map((c) => c.name).join(", ")} · {r.pageCount} image{r.pageCount === 1 ? "" : "s"} · {statusText(r)}
                </div>
                {r.caption && <div className="mt-1 line-clamp-2 text-xs">{r.caption}</div>}
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove record for ${r.projectName}`} onClick={() => void getPublishRepository().remove(r.id).then(refresh)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Removing a record here doesn’t delete anything in Postiz.</p>
      </section>
    </div>
  );
}

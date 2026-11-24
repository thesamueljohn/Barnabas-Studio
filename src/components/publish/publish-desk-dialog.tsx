"use client";

import { useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { useEditor, useEditorStore } from "@/components/editor/editor-context";
import { Segmented } from "@/components/editor/properties/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getPublishRepository } from "@/lib/persistence";
import { renderPageToBlob } from "@/lib/export/renderPage";
import { getPublishClient } from "@/lib/publishing/client";
import { sendToDesk, type SendProgress } from "@/lib/publishing/send";
import { MAX_CAPTION, MAX_IMAGES, type PostMode } from "@/lib/publishing/types";
import { NotConfigured, PasscodeForm } from "./passcode-form";
import { useDesk } from "./use-desk";

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Send pages from the open design to the team's Postiz. Nothing leaves the device until "Send" is pressed. */
export function PublishDeskDialog() {
  const store = useEditorStore();
  const open = useEditor((s) => s.publishOpen);
  const pages = useEditor((s) => s.project.pages);
  const activeId = useEditor((s) => s.activePageId);
  const setOpen = (o: boolean) => store.getState().setPublishOpen(o);

  const desk = useDesk(open);
  const [scope, setScope] = useState<"current" | "all">("current");
  const [chosen, setChosen] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [mode, setMode] = useState<PostMode>("draft");
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 24 * 3600_000)));
  const [progress, setProgress] = useState<SendProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const indexes = useMemo(() => (scope === "all" ? pages.map((_, i) => i) : [Math.max(0, pages.findIndex((p) => p.id === activeId))]), [scope, pages, activeId]);
  const channels = desk.state.phase === "ready" ? desk.state.channels : [];
  const picked = channels.filter((c) => chosen.includes(c.id));
  const sending = progress !== null;
  const whenDate = new Date(when);
  const whenValid = mode === "draft" || (!Number.isNaN(whenDate.getTime()) && whenDate.getTime() > now);
  const tooMany = indexes.length > MAX_IMAGES;
  const ready = picked.length > 0 && whenValid && !tooMany && caption.length <= MAX_CAPTION && !sending;

  const summary = `${indexes.length} image${indexes.length === 1 ? "" : "s"} to ${picked.map((c) => c.name).join(", ") || "no channel yet"} as ${mode === "draft" ? "a draft in Postiz (not published)" : `a post scheduled for ${whenDate.toLocaleString()}`}`;

  async function send() {
    setError(null);
    setProgress({ step: "rendering", done: 0, total: indexes.length });
    const project = store.getState().project;
    const id = crypto.randomUUID();
    const record = { id, createdAt: Date.now(), projectId: project.id, projectName: project.name, mode, ...(mode === "schedule" ? { scheduledAt: whenDate.toISOString() } : {}), caption, channels: picked.map(({ id, name, platform }) => ({ id, name, platform })), pageCount: indexes.length };
    try {
      const posts = await sendToDesk(
        { project, pageIndexes: indexes, channels: picked, caption, mode, ...(mode === "schedule" ? { scheduledAt: whenDate.toISOString() } : {}) },
        { client: getPublishClient(), render: (i, format, quality) => renderPageToBlob(project, i, { format, scale: 1, quality }), onProgress: setProgress },
      );
      await getPublishRepository().put({ ...record, status: "sent", postIds: posts.map((p) => p.postId) });
      toast.success(mode === "draft" ? "Saved as a draft in Postiz." : "Scheduled in Postiz.");
      setOpen(false);
      setCaption("");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Sending failed.";
      setError(message);
      await getPublishRepository().put({ ...record, status: "failed", postIds: [], error: message }).catch(() => undefined);
    } finally {
      setProgress(null);
    }
  }

  const label = progress ? (progress.step === "posting" ? "Creating the post…" : `${progress.step === "rendering" ? "Rendering" : "Uploading"} ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`) : "";

  return (
    <Dialog open={open} onOpenChange={(o) => !sending && setOpen(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="publish-dialog">
        <DialogHeader>
          <DialogTitle>Send to Publishing Desk</DialogTitle>
          <DialogDescription>Pages are sent to your team’s Postiz, which posts to the social accounts. Nothing is sent until you press Send.</DialogDescription>
        </DialogHeader>

        {desk.state.phase === "loading" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking the Publishing Desk…
          </p>
        )}
        {desk.state.phase === "not-configured" && <NotConfigured />}
        {desk.state.phase === "error" && (
          <div className="grid gap-2">
            <p role="alert" className="text-sm text-destructive">
              {desk.state.message}
            </p>
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void desk.reload()}>
              Try again
            </Button>
          </div>
        )}
        {desk.state.phase === "signed-out" && <PasscodeForm busy={desk.busy} error={desk.signInError} onSubmit={(p) => void desk.signIn(p)} />}

        {desk.state.phase === "ready" && (
          <div className="grid gap-4">
            {pages.length > 1 && (
              <div className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Pages</span>
                <Segmented label="Pages" value={scope} onChange={setScope} options={[{ value: "current", label: "This page" }, { value: "all", label: `All ${pages.length} (carousel)` }]} />
                {tooMany && <p role="alert" className="text-xs text-destructive">At most {MAX_IMAGES} images can go in one post.</p>}
              </div>
            )}

            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-xs font-medium text-muted-foreground">Channels</legend>
              {channels.length === 0 && <p className="text-sm text-muted-foreground">No supported channels are connected in Postiz yet. Connect them in Postiz, then reopen this.</p>}
              {channels.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))} className="size-4 accent-primary" />
                  <span className="font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.platform}{c.profile ? ` · @${c.profile}` : ""}</span>
                </label>
              ))}
            </fieldset>

            <div className="grid gap-1.5">
              <label htmlFor="publish-caption" className="text-xs font-medium text-muted-foreground">
                Caption
              </label>
              <textarea
                id="publish-caption"
                value={caption}
                maxLength={MAX_CAPTION}
                onChange={(e) => setCaption(e.target.value)}
                rows={4}
                className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>

            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">When</span>
              <Segmented label="When" value={mode} onChange={(m) => {
                  setNow(Date.now());
                  setMode(m);
                }} options={[{ value: "draft", label: "Save as draft" }, { value: "schedule", label: "Schedule" }]} />
              {mode === "schedule" && (
                <>
                  <label htmlFor="publish-when" className="sr-only">
                    Date and time
                  </label>
                  <input id="publish-when" type="datetime-local" value={when} onChange={(e) => {
                      setNow(Date.now());
                      setWhen(e.target.value);
                    }} className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30" aria-invalid={!whenValid || undefined} />
                  {!whenValid && <p role="alert" className="text-xs text-destructive">Pick a time in the future.</p>}
                </>
              )}
            </div>

            <p data-testid="publish-summary" className="rounded-lg bg-muted p-2.5 text-xs">
              You are about to send {summary}.
            </p>
            {error && (
              <p role="alert" data-testid="publish-error" className="text-sm text-destructive">
                {error} Nothing was posted.
              </p>
            )}
          </div>
        )}

        {desk.state.phase === "ready" && (
          <DialogFooter>
            <Button variant="ghost" onClick={() => void desk.signOut()} disabled={sending}>
              Lock
            </Button>
            <Button onClick={() => void send()} disabled={!ready} data-testid="publish-send">
              {sending ? (
                <>
                  <Loader2 className="animate-spin" /> {label}
                </>
              ) : (
                <>
                  <Send /> {mode === "draft" ? "Save draft in Postiz" : "Schedule post"}
                </>
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

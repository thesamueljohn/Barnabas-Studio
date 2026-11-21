"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, Loader2, SplitSquareHorizontal, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loadAssetImage } from "@/lib/assets/imageCache";
import { MODEL_NAME, RUNTIME_FILES } from "@/lib/bgremoval/manifest";
import { BackgroundRemovalError, isInstalledOffline, supportStatus, type RemovalStage } from "@/lib/bgremoval/runtime";
import type { ImageElement } from "@/lib/document/schema";
import { removeImageBackground, restoreOriginalImage } from "@/lib/editor/background";
import { getAssetRepository } from "@/lib/persistence";
import { useEditorStore } from "../editor-context";
import { Section } from "./fields";

type View =
  | { kind: "closed" }
  | { kind: "working"; stage: RemovalStage | null; firstUse: boolean }
  | { kind: "compare"; before: string; after: string; kept: number | null }
  | { kind: "error"; message: string };

const MB = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const TOTAL_DOWNLOAD = RUNTIME_FILES.reduce((n, f) => n + f.bytes, 0);

function stageText(s: RemovalStage | null): string {
  if (!s) return "Getting ready…";
  switch (s.stage) {
    case "download":
      return `Downloading the ${s.label} (${MB(s.done)} of ${MB(s.total)})…`;
    case "load":
      return "Starting the model…";
    case "analyze":
      return "Finding the subject…";
    case "apply":
      return "Cutting out the background…";
    case "encode":
      return "Saving the result…";
  }
}

/** Before/after view: drag the slider to wipe between the original and the cut-out, over a checkerboard. */
function Compare({ before, after }: { before: string; after: string }) {
  const [split, setSplit] = useState(50);
  return (
    <div className="grid gap-2">
      <div className="relative mx-auto max-h-[55vh] w-full overflow-hidden rounded-lg bg-[repeating-conic-gradient(#e5e5e5_0_25%,#fff_0_50%)] bg-[length:16px_16px]" data-testid="bg-compare">
        {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL */}
        <img src={after} alt="After: background removed" className="mx-auto block max-h-[55vh] w-auto object-contain" draggable={false} />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL */}
          <img src={before} alt="Before: original" className="mx-auto block max-h-[55vh] w-auto object-contain" draggable={false} />
        </div>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary" style={{ left: `${split}%` }} />
      </div>
      <label className="flex items-center gap-3 text-xs text-muted-foreground">
        Original
        <input type="range" min={0} max={100} value={split} aria-label="Compare before and after" onChange={(e) => setSplit(Number(e.target.value))} className="flex-1 accent-[var(--primary)]" />
        Cut-out
      </label>
    </div>
  );
}

export function BackgroundSection({ element }: { element: ImageElement }) {
  const store = useEditorStore();
  const [view, setView] = useState<View>({ kind: "closed" });
  const abort = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const support = supportStatus();
  const removed = Boolean(element.bgRemoved);

  const revoke = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  };
  useEffect(() => () => revoke(), []);
  useEffect(() => () => abort.current?.abort(), []);

  async function urlOf(assetId: string): Promise<string> {
    const rec = await getAssetRepository().get(assetId);
    if (!rec) throw new Error("An image file is missing.");
    const u = URL.createObjectURL(rec.blob);
    urls.current.push(u);
    return u;
  }

  async function run() {
    revoke();
    const controller = new AbortController();
    abort.current = controller;
    setView({ kind: "working", stage: null, firstUse: !(await isInstalledOffline()) });
    try {
      const out = await removeImageBackground(store, element.id, {
        signal: controller.signal,
        onStage: (stage) => setView((v) => (v.kind === "working" ? { ...v, stage } : v)),
      });
      setView({ kind: "compare", before: await urlOf(out.originalAssetId), after: await urlOf(out.resultAssetId), kept: out.kept });
    } catch (e) {
      if (e instanceof BackgroundRemovalError && e.code === "cancelled") setView({ kind: "closed" });
      else setView({ kind: "error", message: e instanceof Error ? e.message : "Something went wrong." });
    } finally {
      abort.current = null;
    }
  }

  async function compareExisting() {
    revoke();
    try {
      const original = element.bgRemoved!.originalAssetId;
      setView({ kind: "compare", before: await urlOf(original), after: await urlOf(element.assetId), kept: null });
    } catch (e) {
      setView({ kind: "error", message: e instanceof Error ? e.message : "Couldn't open the comparison." });
    }
  }

  const close = () => {
    if (view.kind === "working") abort.current?.abort();
    else setView({ kind: "closed" });
  };

  // Warm the image cache so the compare view and canvas have it ready.
  useEffect(() => {
    void loadAssetImage(element.assetId);
  }, [element.assetId]);

  return (
    <Section title="Background">
      {!support.ok && <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">Background removal isn’t available here: {support.reason} Everything else works as usual.</p>}
      <Button variant="outline" size="sm" disabled={!support.ok || element.locked || view.kind === "working"} onClick={() => void run()}>
        {view.kind === "working" ? <Loader2 className="animate-spin" /> : <Eraser />} {removed ? "Remove background again" : "Remove background"}
      </Button>
      {removed && (
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => void compareExisting()}>
            <SplitSquareHorizontal /> Compare
          </Button>
          <Button variant="ghost" size="sm" disabled={element.locked} onClick={() => restoreOriginalImage(store, element.id)}>
            <Undo2 /> Restore original image
          </Button>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-muted-foreground">Runs on your device with {MODEL_NAME}; the picture is never uploaded. Best with one clear subject.</p>

      <Dialog open={view.kind !== "closed"} onOpenChange={(open) => !open && close()}>
        <DialogContent className="sm:max-w-xl" aria-describedby="bg-desc">
          <DialogHeader>
            <DialogTitle>{view.kind === "working" ? "Removing background" : view.kind === "error" ? "Couldn’t remove the background" : "Background removed"}</DialogTitle>
            <DialogDescription id="bg-desc">
              {view.kind === "compare" ? "The cut-out is now on your design. Undo (Ctrl+Z) or Restore original brings the picture back." : view.kind === "working" ? "This happens on your device." : " "}
            </DialogDescription>
          </DialogHeader>

          {view.kind === "working" && (
            <div className="grid gap-3" role="status" aria-live="polite" data-testid="bg-progress">
              {view.firstUse && (
                <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
                  First use: about {MB(TOTAL_DOWNLOAD)} (the model and its engine) is saved on this device from this app’s own server. After that it works without any internet connection.
                </p>
              )}
              {view.stage?.stage === "download" ? (
                <progress className="h-2 w-full accent-[var(--primary)]" max={view.stage.total} value={view.stage.done} aria-label="Download progress" />
              ) : (
                <div className="h-2 w-full overflow-hidden rounded bg-muted">
                  <div className="h-full w-1/3 animate-pulse rounded bg-primary" />
                </div>
              )}
              <div className="flex items-center gap-2 text-sm">
                <Loader2 className="size-4 animate-spin" aria-hidden /> {stageText(view.stage)}
              </div>
            </div>
          )}

          {view.kind === "compare" && (
            <>
              <Compare before={view.before} after={view.after} />
              {view.kept !== null && (view.kept < 0.02 || view.kept > 0.98) && (
                <p role="status" className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900" data-testid="bg-warning">
                  {view.kept < 0.02 ? "Almost nothing was kept. This works best when there is one clear subject." : "Almost nothing was removed. This works best when the subject stands out from the background."} You can restore the original.
                </p>
              )}
            </>
          )}

          {view.kind === "error" && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {view.message} Nothing was changed.
            </p>
          )}

          <DialogFooter>
            {view.kind === "working" && (
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
            )}
            {view.kind === "compare" && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    restoreOriginalImage(store, element.id);
                    setView({ kind: "closed" });
                  }}
                >
                  Restore original image
                </Button>
                <Button onClick={() => setView({ kind: "closed" })}>Keep cut-out</Button>
              </>
            )}
            {view.kind === "error" && (
              <>
                <Button variant="outline" onClick={() => setView({ kind: "closed" })}>
                  Close
                </Button>
                <Button onClick={() => void run()}>Try again</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

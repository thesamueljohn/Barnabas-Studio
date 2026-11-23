"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { exportPages, type ExportProgress } from "@/lib/export/download";
import { assertExportable, exportDimensions, type ExportFormat } from "@/lib/export/renderPage";
import { useEditor, useEditorStore } from "./editor-context";
import { Segmented } from "./properties/fields";

const SCALES = [1, 2, 3] as const;

export function ExportDialog() {
  const store = useEditorStore();
  const open = useEditor((s) => s.exportOpen);
  const setOpen = (o: boolean) => store.getState().setExportOpen(o);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const pageCount = useEditor((s) => s.project.pages.length);
  const activeId = useEditor((s) => s.activePageId);
  const bgIsImage = useEditor((s) => s.project.pages.some((p) => p.background.kind === "image"));

  const [format, setFormat] = useState<ExportFormat>("png");
  const [scale, setScale] = useState<number>(1);
  const [scope, setScope] = useState<"current" | "all">("current");
  const [transparent, setTransparent] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const out = exportDimensions({ width, height }, scale);
  const busy = progress !== null;
  let tooLarge: string | null = null;
  try {
    assertExportable({ width, height }, scale);
  } catch (e) {
    tooLarge = e instanceof Error ? e.message : "Too large";
  }

  async function run() {
    setError(null);
    setProgress({ done: 0, total: 1 });
    try {
      const { project } = store.getState();
      const indexes = scope === "all" ? project.pages.map((_, i) => i) : [Math.max(0, project.pages.findIndex((p) => p.id === activeId))];
      const result = await exportPages(project, indexes, { format, scale, transparent: format === "png" && transparent }, setProgress);
      if (result.failures.length) {
        toast.warning(`Exported ${result.files} of ${indexes.length} pages. Failed: ${result.failures.map((f) => `page ${f.page}`).join(", ")}.`);
      } else {
        toast.success(`Downloaded ${result.filename}`);
      }
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger render={<Button size="sm" aria-label="Export" />}>
        <Download /> Export
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>Rendered in your browser. Nothing is uploaded.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Format</span>
            <Segmented label="Format" value={format} onChange={setFormat} options={[{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPEG" }]} />
          </div>

          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Size</span>
            <Segmented label="Scale" value={String(scale)} onChange={(v) => setScale(Number(v))} options={SCALES.map((s) => ({ value: String(s), label: `${s}×` }))} />
            <p data-testid="export-size" className="text-xs text-muted-foreground tabular-nums">
              {out.width} × {out.height} px
            </p>
          </div>

          {pageCount > 1 && (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Pages</span>
              <Segmented
                label="Pages"
                value={scope}
                onChange={setScope}
                options={[
                  { value: "current", label: "This page" },
                  { value: "all", label: `All ${pageCount} (ZIP)` },
                ]}
              />
            </div>
          )}

          {format === "png" && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                Transparent background
                {bgIsImage && <span className="block text-xs text-muted-foreground">Pages with a background image stay opaque.</span>}
              </span>
              <Switch aria-label="Transparent background" checked={transparent} onCheckedChange={setTransparent} />
            </label>
          )}
          {format === "jpeg" && <p className="text-xs text-muted-foreground">JPEG has no transparency; empty areas export as the page colour.</p>}
          {tooLarge && <p role="alert" className="text-sm text-destructive">{tooLarge}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button onClick={run} disabled={busy || Boolean(tooLarge)}>
            {busy ? (
              <>
                <Loader2 className="animate-spin" /> Rendering {Math.min(progress.done + 1, progress.total)} of {progress.total}…
              </>
            ) : (
              <>
                <Download /> Download {scope === "all" && pageCount > 1 ? "ZIP" : format.toUpperCase()}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

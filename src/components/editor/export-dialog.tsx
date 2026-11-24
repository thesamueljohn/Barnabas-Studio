"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileArchive, Loader2, Send, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { exportPages, type ExportProgress } from "@/lib/export/download";
import { assertExportable, exportDimensions, type GraphicFormat } from "@/lib/export/limits";
import { PX_TO_PT } from "@/lib/export/pdf";
import { canEncodeWebp, svgSupportFor } from "@/lib/export/vector";
import type { SvgSupport } from "@/lib/export/svg";
import { findMissingFonts } from "@/lib/fonts/missing";
import { isFontAvailable } from "@/lib/fonts/registry";
import { useEditor, useEditorStore } from "./editor-context";
import { Segmented } from "./properties/fields";

const SCALES = [1, 2, 3] as const;
const QUALITIES = { high: 0.92, medium: 0.8, low: 0.6 } as const;

export function ExportDialog() {
  const store = useEditorStore();
  const open = useEditor((s) => s.exportOpen);
  const setOpen = (o: boolean) => store.getState().setExportOpen(o);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const pages = useEditor((s) => s.project.pages);
  const pageCount = pages.length;
  const activeId = useEditor((s) => s.activePageId);
  const bgIsImage = useEditor((s) => s.project.pages.some((p) => p.background.kind === "image"));

  const [format, setFormat] = useState<GraphicFormat>("png");
  const [scale, setScale] = useState<number>(1);
  const [quality, setQuality] = useState<keyof typeof QUALITIES>("high");
  const [scope, setScope] = useState<"current" | "all">("current");
  const [transparent, setTransparent] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [svgChecks, setSvgChecks] = useState<SvgSupport | null>(null);
  const webp = useMemo(() => (open ? canEncodeWebp() : true), [open]);

  const indexes = useMemo(() => (scope === "all" ? pages.map((_, i) => i) : [Math.max(0, pages.findIndex((p) => p.id === activeId))]), [scope, pages, activeId]);
  const missing = useMemo(() => (open ? findMissingFonts({ pages: indexes.map((i) => pages[i]!) }, isFontAvailable) : []), [open, indexes, pages]);

  // SVG can't express every page; check the pages that would be exported.
  useEffect(() => {
    if (!open || format !== "svg") return;
    let alive = true;
    void Promise.all(indexes.map((i) => svgSupportFor(pages[i]!))).then((all) => {
      if (!alive) return;
      setSvgChecks({ ok: all.every((a) => a.ok), reasons: [...new Set(all.flatMap((a) => a.reasons))], notes: [...new Set(all.flatMap((a) => a.notes))] });
    });
    return () => {
      alive = false;
    };
  }, [open, format, indexes, pages]);

  const vector = format === "svg";
  const out = vector ? { width, height } : exportDimensions({ width, height }, scale);
  const busy = progress !== null;
  let tooLarge: string | null = null;
  if (!vector) {
    try {
      assertExportable({ width, height }, scale);
    } catch (e) {
      tooLarge = e instanceof Error ? e.message : "Too large";
    }
  }
  const svgBlocked = vector && svgChecks !== null && !svgChecks.ok;
  const canTransparent = format === "png" || format === "webp" || format === "svg";
  const lossy = format === "jpeg" || format === "webp";

  async function run() {
    setError(null);
    setProgress({ done: 0, total: 1 });
    try {
      const { project } = store.getState();
      const result = await exportPages(project, indexes, { format, scale, transparent: canTransparent && transparent, quality: QUALITIES[quality] }, setProgress);
      if (result.failures.length) toast.warning(`Exported ${result.files} of ${indexes.length} pages. Failed: ${result.failures.map((f) => `page ${f.page}`).join(", ")}.`);
      else toast.success(`Downloaded ${result.filename}`);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setProgress(null);
    }
  }

  const options: { value: GraphicFormat; label: string }[] = [
    { value: "png", label: "PNG" },
    { value: "jpeg", label: "JPEG" },
    ...(webp ? [{ value: "webp" as const, label: "WebP" }] : []),
    { value: "svg", label: "SVG" },
    { value: "pdf", label: "PDF" },
  ];
  const zip = indexes.length > 1 && format !== "pdf";

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger render={<Button size="sm" aria-label="Export" />}>
        <Download /> Export
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" data-testid="export-dialog">
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>Finished graphics, rendered in your browser. Nothing is uploaded.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Format</span>
            <Segmented label="Format" value={format} onChange={setFormat} options={options} />
            {!webp && <p className="text-xs text-muted-foreground">This browser can’t create WebP images, so that option is hidden.</p>}
          </div>

          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Size</span>
            {vector ? (
              <p className="text-xs text-muted-foreground">Vector: scales to any size without losing sharpness.</p>
            ) : (
              <Segmented label="Scale" value={String(scale)} onChange={(v) => setScale(Number(v))} options={SCALES.map((s) => ({ value: String(s), label: `${s}×` }))} />
            )}
            <p data-testid="export-size" className="text-xs text-muted-foreground tabular-nums">
              {out.width} × {out.height} px
              {format === "pdf" && ` · page ${Math.round(width * PX_TO_PT)} × ${Math.round(height * PX_TO_PT)} pt`}
            </p>
          </div>

          {lossy && (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Quality</span>
              <Segmented label="Quality" value={quality} onChange={setQuality} options={[{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Small file" }]} />
            </div>
          )}

          {pageCount > 1 && (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Pages</span>
              <Segmented
                label="Pages"
                value={scope}
                onChange={setScope}
                options={[
                  { value: "current", label: "This page" },
                  { value: "all", label: format === "pdf" ? `All ${pageCount} (one PDF)` : `All ${pageCount} (ZIP)` },
                ]}
              />
            </div>
          )}

          {canTransparent && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                Transparent background
                {bgIsImage && format !== "svg" && <span className="block text-xs text-muted-foreground">Pages with a background image stay opaque.</span>}
              </span>
              <Switch aria-label="Transparent background" checked={transparent} onCheckedChange={setTransparent} />
            </label>
          )}
          {format === "jpeg" && <p className="text-xs text-muted-foreground">JPEG has no transparency; empty areas export as the page colour.</p>}
          {format === "pdf" && <p className="text-xs text-muted-foreground">Each PDF page is a full-quality picture of the design, so it looks exactly like the PNG. Text isn’t selectable, and the page is always opaque.</p>}
          {vector && svgChecks && !svgChecks.ok && (
            <p role="alert" data-testid="svg-blocked" className="rounded-lg border border-destructive/40 p-2.5 text-xs">
              SVG can’t be used here: {svgChecks.reasons.join(" and ")}. SVG supports shapes, lines and text. Use PNG, WebP or PDF for pages with pictures.
            </p>
          )}
          {vector && svgChecks?.ok && svgChecks.notes.length > 0 && (
            <ul data-testid="svg-notes" className="grid gap-1 rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
              {svgChecks.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {missing.length > 0 && (
            <p role="alert" data-testid="export-missing-fonts" className="flex gap-2 rounded-lg border border-destructive/40 p-2.5 text-xs">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden />
              <span>
                {missing.map((m) => m.family).join(", ")} {missing.length > 1 ? "aren’t" : "isn’t"} installed on this device, so the text exports in a fallback font. Install {missing.length > 1 ? "them" : "it"} from the font library first for an accurate export.
              </span>
            </p>
          )}
          {tooLarge && <p role="alert" className="text-sm text-destructive">{tooLarge}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button onClick={run} disabled={busy || Boolean(tooLarge) || svgBlocked || (vector && svgChecks === null)}>
            {busy ? (
              <>
                <Loader2 className="animate-spin" /> Rendering {Math.min(progress.done + 1, progress.total)} of {progress.total}…
              </>
            ) : (
              <>
                <Download /> Download {zip ? "ZIP" : format.toUpperCase()}
              </>
            )}
          </Button>
        </DialogFooter>

        <div className="grid gap-1.5 border-t pt-3" data-testid="export-project-file">
          <span className="text-xs font-medium text-muted-foreground">Editable project file</span>
          <p className="text-xs text-muted-foreground">A <code className="rounded bg-muted px-1">.tbcs</code> file is not a graphic: it keeps every layer, picture and font so you can reopen and keep editing in Barnabas Studio.</p>
          <Button
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => {
              void import("@/lib/tbcs/actions").then((m) => m.exportCopy(store));
            }}
          >
            <FileArchive /> Download project file (.tbcs)
          </Button>
        </div>

        <div className="grid gap-1.5 border-t pt-3" data-testid="export-publish">
          <span className="text-xs font-medium text-muted-foreground">Publishing Desk</span>
          <p className="text-xs text-muted-foreground">Send pages to your team’s Postiz as a draft or a scheduled post. You review the channels and time before anything leaves this device.</p>
          <Button
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => {
              store.getState().setExportOpen(false);
              store.getState().setPublishOpen(true);
            }}
          >
            <Send /> Send to Publishing Desk…
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Layers, Plus, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createProject } from "@/lib/document/factories";
import { CANVAS_PRESETS, MAX_CANVAS, MIN_CANVAS, type CanvasPreset } from "@/lib/document/presets";
import { getProjectRepository } from "@/lib/persistence";

export function useCreateDesign() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function create(input: Parameters<typeof createProject>[0]) {
    if (busy) return;
    setBusy(true);
    try {
      const project = await getProjectRepository().create(createProject(input));
      router.push(`/design/${project.id}`);
    } catch (e) {
      setBusy(false);
      toast.error(e instanceof Error ? e.message : "Could not create the design.");
    }
  }
  return { create, busy };
}

function PresetTile({ preset, onPick, disabled }: { preset: CanvasPreset; onPick: () => void; disabled: boolean }) {
  const ratio = preset.width / preset.height;
  // Fit the aspect-ratio glyph inside a 44px box.
  const w = ratio >= 1 ? 44 : Math.round(44 * ratio);
  const h = ratio >= 1 ? Math.round(44 / ratio) : 44;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className="group flex w-36 shrink-0 flex-col items-start gap-3 rounded-xl border bg-card p-3 text-left transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
    >
      <div className="flex h-11 w-full items-center justify-center">
        <div
          style={{ width: w, height: h }}
          className="rounded-[3px] border border-primary/30 bg-accent transition group-hover:border-primary"
        />
      </div>
      <div>
        <div className="text-sm leading-tight font-medium">{preset.label}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{preset.hint}</div>
      </div>
    </button>
  );
}

export function NewDesignSection() {
  const { create, busy } = useCreateDesign();
  const [customOpen, setCustomOpen] = useState(false);

  return (
    <section aria-labelledby="create-heading">
      <h2 id="create-heading" className="font-heading text-2xl font-semibold tracking-tight">
        Create a design
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Start from a blank canvas, or pick a size.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {CANVAS_PRESETS.map((p) => (
          <PresetTile
            key={p.id}
            preset={p}
            disabled={busy}
            onPick={() =>
              create({
                name: p.kind === "carousel" ? "Untitled carousel" : "Untitled design",
                kind: p.kind,
                width: p.width,
                height: p.height,
              })
            }
          />
        ))}
        <button
          type="button"
          onClick={() => setCustomOpen(true)}
          className="flex w-36 shrink-0 flex-col items-start gap-3 rounded-xl border border-dashed bg-transparent p-3 text-left transition hover:border-primary/50 hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <div className="flex h-11 w-full items-center justify-center text-muted-foreground">
            <Plus className="size-5" />
          </div>
          <div>
            <div className="text-sm leading-tight font-medium">Custom size</div>
            <div className="mt-0.5 text-xs text-muted-foreground">Any width × height</div>
          </div>
        </button>
      </div>
      <CustomSizeDialog open={customOpen} onOpenChange={setCustomOpen} busy={busy} onCreate={create} />
    </section>
  );
}

function CustomSizeDialog({
  open,
  onOpenChange,
  onCreate,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: ReturnType<typeof useCreateDesign>["create"];
  busy: boolean;
}) {
  const [width, setWidth] = useState("1080");
  const [height, setHeight] = useState("1080");
  const [carousel, setCarousel] = useState(false);
  const w = Number(width);
  const h = Number(height);
  const valid = [w, h].every((n) => Number.isInteger(n) && n >= MIN_CANVAS && n <= MAX_CANVAS);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            void onCreate({
              kind: carousel ? "carousel" : "design",
              name: carousel ? "Untitled carousel" : "Untitled design",
              width: w,
              height: h,
            });
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>Custom size</DialogTitle>
            <DialogDescription>
              Pixels, between {MIN_CANVAS} and {MAX_CANVAS}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="cw">Width</Label>
              <Input id="cw" inputMode="numeric" value={width} onChange={(e) => setWidth(e.target.value)} aria-invalid={!Number.isInteger(w) || w < MIN_CANVAS || w > MAX_CANVAS} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ch">Height</Label>
              <Input id="ch" inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value)} aria-invalid={!Number.isInteger(h) || h < MIN_CANVAS || h > MAX_CANVAS} />
            </div>
          </div>
          <div className="flex gap-2" role="radiogroup" aria-label="Design type">
            <Button type="button" variant={carousel ? "outline" : "default"} size="sm" role="radio" aria-checked={!carousel} onClick={() => setCarousel(false)}>
              <Square /> Single design
            </Button>
            <Button type="button" variant={carousel ? "default" : "outline"} size="sm" role="radio" aria-checked={carousel} onClick={() => setCarousel(true)}>
              <Layers /> Carousel (5 pages)
            </Button>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!valid || busy}>
              Create design
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

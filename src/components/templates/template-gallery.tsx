"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LayoutTemplate, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { ProjectCard } from "@/components/dashboard/project-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjects, useThumbnails } from "@/hooks/use-projects";
import { renderStarterPreviews } from "@/lib/templates/previews";
import { STARTER_TEMPLATES, TEMPLATE_CATEGORIES, type StarterTemplate, type TemplateCategory } from "@/lib/templates/starters";
import { designFromStarter } from "@/lib/templates/use";
import { getProjectRepository } from "@/lib/persistence";
import { cn } from "@/lib/utils";

/** Rendered previews of a starter's pages, or null while drawing / if drawing failed. */
export function useStarterPreviews(starter: StarterTemplate | null, width: number): string[] | null {
  const [state, setState] = useState<{ id: string; urls: string[] } | null>(null);
  useEffect(() => {
    if (!starter) return;
    let cancelled = false;
    renderStarterPreviews(starter, width)
      .then((urls) => !cancelled && setState({ id: starter.id, urls }))
      .catch(() => undefined); // previews are decorative; the card still works
    return () => {
      cancelled = true;
    };
  }, [starter, width]);
  return starter && state?.id === starter.id ? state.urls : null;
}

export function useCreateFromStarter() {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function create(starter: StarterTemplate) {
    if (busyId) return;
    setBusyId(starter.id);
    try {
      const project = await getProjectRepository().create(designFromStarter(starter));
      router.push(`/design/${project.id}`);
    } catch (e) {
      setBusyId(null);
      toast.error(e instanceof Error ? e.message : "Could not create the design.");
    }
  }
  return { create, busyId };
}

function StarterCard({ starter, busy, disabled, onUse, onPreview }: { starter: StarterTemplate; busy: boolean; disabled: boolean; onUse: () => void; onPreview: () => void }) {
  const previews = useStarterPreviews(starter, 480);
  const first = previews?.[0];
  return (
    <article className="group" data-testid="starter-card" data-template-id={starter.id}>
      <button
        type="button"
        onClick={onPreview}
        aria-label={`Preview ${starter.name}${starter.pageCount > 1 ? `, ${starter.pageCount} pages` : ""}`}
        className="relative block w-full rounded-xl border bg-pasteboard p-4 text-left transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <div className="flex h-56 items-center justify-center">
          {first ? (
            // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
            <img src={first} alt="" draggable={false} className="max-h-full max-w-full object-contain shadow-sm ring-1 ring-black/5" />
          ) : (
            <Skeleton className="h-full w-3/5" />
          )}
        </div>
        {starter.pageCount > 1 && (
          <span className="absolute top-2 right-2 rounded-full bg-card px-2 py-0.5 text-[11px] font-medium shadow-sm">{starter.pageCount} pages</span>
        )}
      </button>
      <div className="mt-2 flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{starter.name}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {starter.category} · {starter.width}×{starter.height}
          </div>
        </div>
        <Button size="sm" onClick={onUse} disabled={disabled} aria-label={`Use ${starter.name}`}>
          {busy ? <Loader2 className="animate-spin" /> : null} Use
        </Button>
      </div>
    </article>
  );
}

function PreviewDialog({ starter, onClose, onUse, busy }: { starter: StarterTemplate | null; onClose: () => void; onUse: (s: StarterTemplate) => void; busy: boolean }) {
  const previews = useStarterPreviews(starter, 720);
  return (
    <Dialog open={starter !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        {starter && (
          <>
            <DialogHeader>
              <DialogTitle>{starter.name}</DialogTitle>
              <DialogDescription>
                {starter.description} {starter.width}×{starter.height}px{starter.pageCount > 1 ? `, ${starter.pageCount} pages` : ""}. Everything is an editable layer.
              </DialogDescription>
            </DialogHeader>
            <div tabIndex={0} role="region" aria-label="Page previews" className="flex max-h-[60vh] gap-4 overflow-auto rounded-lg bg-pasteboard p-4 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" data-testid="template-preview">
              {(previews ?? Array.from({ length: starter.pageCount }, () => null)).map((url, i) =>
                url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
                  <img key={i} src={url} alt={`Page ${i + 1}`} draggable={false} className="h-auto max-h-[52vh] w-auto shrink-0 shadow-sm ring-1 ring-black/5" />
                ) : (
                  <Skeleton key={i} className="h-72 w-56 shrink-0" />
                ),
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button onClick={() => onUse(starter)} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : null} Use this template
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function TemplateGallery() {
  const [category, setCategory] = useState<TemplateCategory | "All">("All");
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<StarterTemplate | null>(null);
  const { create, busyId } = useCreateFromStarter();
  const mine = useProjects({ kind: "template" });
  const thumbs = useThumbnails(mine.state.status === "ready" ? mine.state.items : []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return STARTER_TEMPLATES.filter(
      (t) => (category === "All" || t.category === category) && (!q || `${t.name} ${t.category} ${t.description}`.toLowerCase().includes(q)),
    );
  }, [category, search]);

  return (
    <div className="mx-auto w-full max-w-6xl px-6 pb-20">
      <header className="flex flex-wrap items-center justify-between gap-3 py-8">
        <div>
          <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 mb-2" })}>
            <ArrowLeft /> Dashboard
          </Link>
          <h1 className="font-heading text-3xl font-semibold tracking-tight">Templates</h1>
          <p className="text-sm text-muted-foreground">Start from an editable layout. Using a template makes your own copy; the original never changes.</p>
        </div>
      </header>

      <section aria-labelledby="starters-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="starters-heading" className="font-heading text-2xl font-semibold tracking-tight">
            Starter templates
          </h2>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search templates" aria-label="Search templates" className="w-56 pl-8" />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Template category">
          {(["All", ...TEMPLATE_CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                category === c ? "border-primary bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">No templates match. Try another category or search.</div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((t) => (
              <StarterCard key={t.id} starter={t} busy={busyId === t.id} disabled={busyId !== null} onUse={() => void create(t)} onPreview={() => setPreview(t)} />
            ))}
          </div>
        )}
      </section>

      <section className="mt-14" aria-labelledby="mine-heading">
        <h2 id="mine-heading" className="font-heading text-2xl font-semibold tracking-tight">
          Your templates
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          In the editor, choose <span className="font-medium text-foreground">Save as template</span> to keep a design here. Use the ⋯ menu on a card to start a new design from it.
        </p>
        <div className="mt-5">
          {mine.state.status === "loading" && <Skeleton className="h-40 w-full max-w-xs rounded-xl" />}
          {mine.state.status === "error" && (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              Couldn’t load your templates. {mine.state.message}
              <Button size="sm" variant="outline" className="ml-3" onClick={mine.refresh}>
                Retry
              </Button>
            </div>
          )}
          {mine.state.status === "ready" && mine.state.items.length === 0 && (
            <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <LayoutTemplate className="size-5" />
              </div>
              <div className="mt-3 text-sm font-medium">No saved templates yet</div>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">Open any design and choose Save as template to reuse it later.</p>
            </div>
          )}
          {mine.state.status === "ready" && mine.state.items.length > 0 && (
            <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
              {mine.state.items.map((p) => (
                <ProjectCard key={p.id} project={p} thumbnail={thumbs.get(p.id)} onChanged={mine.refresh} />
              ))}
            </div>
          )}
        </div>
      </section>

      <PreviewDialog starter={preview} onClose={() => setPreview(null)} onUse={(s) => void create(s)} busy={preview !== null && busyId === preview.id} />
    </div>
  );
}

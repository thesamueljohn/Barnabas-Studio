"use client";

import Link from "next/link";
import { toast } from "sonner";
import { useStarterPreviews } from "@/components/templates/template-gallery";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjects, useThumbnails } from "@/hooks/use-projects";
import { insertPages } from "@/lib/editor/commands/pages";
import { getProjectRepository, type ProjectListItem } from "@/lib/persistence";
import { STARTER_TEMPLATES, type StarterTemplate } from "@/lib/templates/starters";
import { pagesFromTemplate } from "@/lib/templates/use";
import { useEditor, useEditorStore } from "../editor-context";

function useAddPages() {
  const store = useEditorStore();
  return (pages: ReturnType<typeof pagesFromTemplate>, label: string) => {
    const s = store.getState();
    const at = s.project.pages.findIndex((p) => p.id === s.activePageId) + 1;
    s.dispatch(insertPages(pages, at));
    s.setActivePage(pages[0]!.id);
    toast.success(pages.length === 1 ? `Added “${label}” as a new page.` : `Added ${pages.length} pages from “${label}”.`);
  };
}

function TemplateTile({ name, meta, src, onAdd }: { name: string; meta: string; src?: string; onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      className="group grid gap-1.5 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex aspect-square items-center justify-center rounded-lg border bg-pasteboard p-2 transition group-hover:border-primary/40">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
          <img src={src} alt="" draggable={false} className="max-h-full max-w-full object-contain shadow-sm ring-1 ring-black/5" />
        ) : (
          <Skeleton className="h-full w-3/5" />
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs font-medium">
          <span className="sr-only">Add </span>
          {name}
        </div>
        <div className="text-[11px] text-muted-foreground">
          {meta}
          <span className="sr-only"> to this design</span>
        </div>
      </div>
    </button>
  );
}

function StarterTile({ starter }: { starter: StarterTemplate }) {
  const addPages = useAddPages();
  const previews = useStarterPreviews(starter, 240);
  return (
    <TemplateTile
      name={starter.name}
      meta={starter.pageCount > 1 ? `${starter.pageCount} pages` : starter.category}
      src={previews?.[0]}
      onAdd={() => addPages(pagesFromTemplate(starter.build()), starter.name)}
    />
  );
}

function MineTile({ item, thumbnail }: { item: ProjectListItem; thumbnail?: string }) {
  const addPages = useAddPages();
  return (
    <TemplateTile
      name={item.name}
      meta={item.pageCount > 1 ? `${item.pageCount} pages` : "Your template"}
      src={thumbnail}
      onAdd={async () => {
        try {
          const template = await getProjectRepository().get(item.id);
          if (!template) throw new Error("This template no longer exists.");
          addPages(pagesFromTemplate(template), item.name);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not add the template.");
        }
      }}
    />
  );
}

export function TemplatesPanel() {
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const mine = useProjects({ kind: "template" });
  const thumbs = useThumbnails(mine.state.status === "ready" ? mine.state.items : []);

  const fits = (t: { width: number; height: number }) => t.width === width && t.height === height;
  const starters = STARTER_TEMPLATES.filter(fits);
  const otherSizes = STARTER_TEMPLATES.length - starters.length;
  const mineFit = mine.state.status === "ready" ? mine.state.items.filter(fits) : [];

  return (
    <div className="grid gap-5">
      <p className="text-xs text-muted-foreground">
        Showing templates that are {width}×{height}px. Adding one inserts its page(s) after the current page; undo removes them.
      </p>

      <section aria-label="Starter templates" className="grid gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Starter</h3>
        {starters.length === 0 ? (
          <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">No starter templates are {width}×{height}px.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {starters.map((t) => (
              <StarterTile key={t.id} starter={t} />
            ))}
          </div>
        )}
      </section>

      <section aria-label="Your templates" className="grid gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Yours</h3>
        {mine.state.status === "loading" && <Skeleton className="h-24 w-full" />}
        {mine.state.status === "error" && <p className="text-xs text-destructive">Couldn’t load your templates. {mine.state.message}</p>}
        {mine.state.status === "ready" &&
          (mineFit.length === 0 ? (
            <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              None at this size yet. Use <span className="font-medium text-foreground">Save as template</span> in the top bar.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {mineFit.map((item) => (
                <MineTile key={item.id} item={item} thumbnail={thumbs.get(item.id)} />
              ))}
            </div>
          ))}
      </section>

      <Link href="/templates" className={buttonVariants({ variant: "outline", size: "sm" })}>
        Browse all templates{otherSizes > 0 ? ` (${otherSizes} other sizes)` : ""}
      </Link>
    </div>
  );
}

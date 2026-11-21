"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Copy, Plus, Trash2 } from "lucide-react";
import { usePageThumbnails } from "@/hooks/use-page-thumbnails";
import { createPage } from "@/lib/document/factories";
import { clonePage, deletePage, duplicatePage, insertPage, movePage } from "@/lib/editor/commands/pages";
import { cn } from "@/lib/utils";
import { useEditor, useEditorStore } from "./editor-context";
import { IconAction } from "./icon-action";

const THUMB = 72;

export function PageStrip() {
  const store = useEditorStore();
  const project = useEditor((s) => s.project);
  const activeId = useEditor((s) => s.activePageId);
  const thumbs = usePageThumbnails(project);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const { pages, width, height } = project;
  const ratio = width / height;
  const activeIndex = pages.findIndex((p) => p.id === activeId);
  const active = pages[activeIndex];

  function addPage() {
    const s = store.getState();
    // New pages inherit the current page's flat colour so a carousel keeps one look.
    const color = active?.background.kind === "color" ? active.background.color : "#ffffff";
    const page = createPage(color);
    s.dispatch(insertPage(page, activeIndex + 1));
    s.setActivePage(page.id);
  }

  function duplicateActive() {
    if (!active) return;
    const s = store.getState();
    const copy = clonePage(active);
    s.dispatch(duplicatePage(active.id, copy));
    s.setActivePage(copy.id);
  }

  return (
    <nav aria-label="Pages" className="flex h-32 shrink-0 items-stretch border-t bg-card">
      <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 border-r px-2" role="toolbar" aria-label="Page actions">
        <div className="flex gap-0.5">
          <IconAction label="Add page" onClick={addPage}>
            <Plus />
          </IconAction>
          <IconAction label="Duplicate page" onClick={duplicateActive}>
            <Copy />
          </IconAction>
          <IconAction label="Delete page" disabled={pages.length <= 1} onClick={() => active && store.getState().dispatch(deletePage(active.id))}>
            <Trash2 />
          </IconAction>
        </div>
        <div className="flex gap-0.5">
          <IconAction label="Move page left" disabled={activeIndex <= 0} onClick={() => active && store.getState().dispatch(movePage(active.id, activeIndex - 1))}>
            <ArrowLeft />
          </IconAction>
          <IconAction label="Move page right" disabled={activeIndex < 0 || activeIndex >= pages.length - 1} onClick={() => active && store.getState().dispatch(movePage(active.id, activeIndex + 1))}>
            <ArrowRight />
          </IconAction>
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="page-count">
          {pages.length} {pages.length === 1 ? "page" : "pages"}
        </span>
      </div>

      <ol className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto px-4">
        {pages.map((page, i) => {
          const thumb = thumbs.get(page.id);
          return (
            <li
              key={page.id}
              draggable
              onDragStart={(e) => {
                setDragId(page.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", page.id);
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                setOverId(page.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && dragId !== page.id) store.getState().dispatch(movePage(dragId, i));
                setDragId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
              className={cn("shrink-0", dragId === page.id && "opacity-40")}
            >
              <button
                type="button"
                aria-label={`Page ${i + 1}`}
                aria-current={page.id === activeId ? "page" : undefined}
                data-testid="page-thumb"
                onClick={() => store.getState().setActivePage(page.id)}
                className="flex flex-col items-center gap-1 outline-none"
              >
                <div
                  style={{
                    aspectRatio: `${ratio}`,
                    height: ratio >= 1 ? undefined : THUMB,
                    width: ratio >= 1 ? THUMB * 1.4 : undefined,
                    backgroundColor: page.background.kind === "color" ? page.background.color : "#ffffff",
                  }}
                  className={cn(
                    "overflow-hidden rounded-sm ring-1 ring-black/10 transition",
                    page.id === activeId ? "ring-2 ring-primary" : "hover:ring-primary/50",
                    overId === page.id && dragId !== page.id && "ring-2 ring-primary/60",
                  )}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
                    <img src={thumb} alt="" draggable={false} className="size-full object-cover" />
                  ) : (
                    <div aria-hidden className="size-full animate-pulse bg-muted/60" />
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground tabular-nums">{i + 1}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

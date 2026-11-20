"use client";

import { cn } from "@/lib/utils";
import { useEditor, useEditorStore } from "./editor-context";

export function PageStrip() {
  const store = useEditorStore();
  const pages = useEditor((s) => s.project.pages);
  const activeId = useEditor((s) => s.activePageId);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const ratio = width / height;

  return (
    <nav aria-label="Pages" className="flex h-28 shrink-0 items-center gap-3 overflow-x-auto border-t bg-card px-4">
      {pages.map((page, i) => (
        <button
          key={page.id}
          type="button"
          aria-label={`Page ${i + 1}`}
          aria-current={page.id === activeId ? "page" : undefined}
          onClick={() => store.getState().setActivePage(page.id)}
          className="flex shrink-0 flex-col items-center gap-1 outline-none"
        >
          <div
            style={{
              aspectRatio: `${ratio}`,
              height: ratio >= 1 ? undefined : 64,
              width: ratio >= 1 ? 64 : undefined,
              backgroundColor: page.background.kind === "color" ? page.background.color : "#ffffff",
            }}
            className={cn(
              "rounded-sm ring-1 ring-black/10 transition",
              page.id === activeId ? "ring-2 ring-primary" : "hover:ring-primary/50",
            )}
          />
          <span className="text-[11px] text-muted-foreground tabular-nums">{i + 1}</span>
        </button>
      ))}
      {pages.length === 1 && (
        <span className="ml-2 text-xs text-muted-foreground">Add, duplicate and reorder pages arrives in Phase 3.</span>
      )}
    </nav>
  );
}

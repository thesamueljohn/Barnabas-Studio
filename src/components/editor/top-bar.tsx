"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, Download, Loader2, Maximize2, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { renameProject } from "@/lib/editor/commands/project";
import { useEditor, useEditorStore } from "./editor-context";

const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];

function IconAction({
  label,
  shortcut,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={label} disabled={disabled} onClick={onClick} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? ` (${shortcut})` : ""}
      </TooltipContent>
    </Tooltip>
  );
}

function ProjectName() {
  const store = useEditorStore();
  const name = useEditor((s) => s.project.name);
  // `draft` is non-null only while the user is editing; otherwise show the store value
  // so undo/redo and external renames are reflected immediately.
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    const trimmed = (draft ?? name).trim();
    setDraft(null);
    if (trimmed) store.getState().dispatch(renameProject(trimmed));
  }

  return (
    <input
      aria-label="Design name"
      value={draft ?? name}
      maxLength={200}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      className="h-8 w-48 min-w-0 rounded-md border border-transparent bg-transparent px-2 text-sm font-medium outline-none hover:border-border focus:border-ring focus:bg-card focus:ring-3 focus:ring-ring/30 sm:w-64"
    />
  );
}

function SaveStatus() {
  const status = useEditor((s) => s.saveStatus);
  const error = useEditor((s) => s.saveError);
  return (
    <div role="status" aria-live="polite" data-testid="save-status" data-status={status} className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {status === "saving" && (
        <>
          <Loader2 className="size-3.5 animate-spin" /> Saving…
        </>
      )}
      {status === "saved" && (
        <>
          <Check className="size-3.5 text-primary" /> Saved
        </>
      )}
      {status === "error" && (
        <span className="flex items-center gap-1.5 text-destructive" title={error ?? undefined}>
          <AlertCircle className="size-3.5" /> Not saved
        </span>
      )}
    </div>
  );
}

function ZoomControls() {
  const store = useEditorStore();
  const zoomMode = useEditor((s) => s.zoomMode);
  const zoom = useEditor((s) => (s.zoomMode === "fit" ? s.fitZoom : s.zoom));

  function step(dir: 1 | -1) {
    const next =
      dir === 1
        ? ZOOM_STEPS.find((z) => z > zoom + 0.001)
        : [...ZOOM_STEPS].reverse().find((z) => z < zoom - 0.001);
    if (next) store.getState().setZoom(next);
  }

  return (
    <div className="flex items-center gap-0.5">
      <IconAction label="Zoom out" onClick={() => step(-1)}>
        <Minus />
      </IconAction>
      <span data-testid="zoom-label" className="w-12 text-center text-xs tabular-nums text-muted-foreground">
        {Math.round(zoom * 100)}%
      </span>
      <IconAction label="Zoom in" onClick={() => step(1)}>
        <Plus />
      </IconAction>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant={zoomMode === "fit" ? "secondary" : "ghost"}
              size="icon-sm"
              aria-label="Fit to screen"
              aria-pressed={zoomMode === "fit"}
              onClick={() => store.getState().fitToScreen()}
            />
          }
        >
          <Maximize2 />
        </TooltipTrigger>
        <TooltipContent>Fit to screen (Ctrl+0)</TooltipContent>
      </Tooltip>
    </div>
  );
}

export function TopBar() {
  const store = useEditorStore();
  const canUndo = useEditor((s) => s.history.past.length > 0);
  const canRedo = useEditor((s) => s.history.future.length > 0);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-2">
      <Tooltip>
        <TooltipTrigger render={<Link href="/" aria-label="Back to dashboard" className={buttonVariants({ variant: "ghost", size: "icon-sm" })} />}>
          <ArrowLeft />
        </TooltipTrigger>
        <TooltipContent>Back to dashboard</TooltipContent>
      </Tooltip>
      <ProjectName />
      <SaveStatus />
      <div className="mx-1 h-5 w-px bg-border" />
      <IconAction label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={() => store.getState().undo()}>
        <Undo2 />
      </IconAction>
      <IconAction label="Redo" shortcut="Ctrl+Shift+Z" disabled={!canRedo} onClick={() => store.getState().redo()}>
        <Redo2 />
      </IconAction>
      <div className="flex-1" />
      <span className="hidden text-xs tabular-nums text-muted-foreground md:block" data-testid="canvas-size">
        {width} × {height} px
      </span>
      <ZoomControls />
      <Tooltip>
        <TooltipTrigger render={<span tabIndex={0} className="inline-flex" />}>
          <Button size="sm" disabled aria-label="Export (available in Phase 2)">
            <Download /> Export
          </Button>
        </TooltipTrigger>
        <TooltipContent>Export arrives with the canvas editor (Phase 2)</TooltipContent>
      </Tooltip>
    </header>
  );
}

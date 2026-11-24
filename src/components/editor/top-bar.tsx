"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Check, Cloud, Keyboard, Loader2, Settings, Magnet, Maximize2, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { renameProject } from "@/lib/editor/commands/project";
import { nextZoom } from "@/lib/editor/store";
import { useEditor, useEditorStore } from "./editor-context";
import { ExportDialog } from "./export-dialog";
import { PublishDeskDialog } from "@/components/publish/publish-desk-dialog";
import { OfflineStatus } from "@/components/pwa/offline-status";
import { IconAction } from "./icon-action";
import { ViewMenu } from "./view-menu";
import { FileMenu } from "./file-menu";
import { useFileLinks } from "@/lib/tbcs/link-store";
import { useSync } from "@/lib/sync/store";
import { SaveTemplateDialog } from "./save-template-dialog";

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
      {status === "unsaved" && (
        <>
          <span className="size-2 rounded-full bg-muted-foreground/60" aria-hidden /> Unsaved changes
        </>
      )}
      {status === "saving" && (
        <>
          <Loader2 className="size-3.5 animate-spin" /> Saving locally…
        </>
      )}
      {status === "saved" && (
        <>
          <Check className="size-3.5 text-primary" /> Saved locally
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

function FileStatus() {
  const id = useEditor((s) => s.project.id);
  const project = useEditor((s) => s.project);
  const link = useFileLinks((s) => s.links[id]);
  useEffect(() => {
    void useFileLinks.getState().load(id);
  }, [id]);
  if (!link) return null;
  // Unchanged since it was last written = same project object (commands never mutate); after a reload we only know the timestamps.
  const dirty = link.savedProject ? project !== link.savedProject : project.updatedAt > link.savedAt;
  return (
    <div data-testid="file-status" data-dirty={dirty} title={`Linked file: ${link.fileName}`} className="hidden max-w-56 items-center gap-1 truncate text-xs text-muted-foreground lg:flex">
      <span className="truncate">{link.fileName}</span>
      <span aria-hidden>·</span>
      <span className={dirty ? "text-foreground" : undefined}>{dirty ? "changes not in file" : "file up to date"}</span>
    </div>
  );
}

function CloudStatus() {
  const id = useEditor((s) => s.project.id);
  const loaded = useSync((s) => s.loaded);
  const connection = useSync((s) => s.connection.status);
  const autoBackup = useSync((s) => s.settings.defaultLocation === "drive-backup");
  const online = useSync((s) => s.online);
  const link = useSync((s) => s.links[id]);
  const dirty = useSync((s) => s.dirty[id]);
  const busy = useSync((s) => s.busy.has(id) || s.busy.has("*"));
  if (!loaded) return null;
  const expired = connection === "expired" && (!!link || autoBackup);
  if (!expired && (!link && connection !== "connected")) return null;
  if (!expired && !link && !autoBackup) return null;

  let label: string;
  let tone = "text-muted-foreground";
  let action: (() => void) | null = null;
  if (expired) {
    // Google's hour-long sign-in ran out. Local saving is unaffected; one click (a user gesture, so the pop-up is allowed) fixes it.
    label = "Reconnect Google Drive";
    tone = "text-foreground";
    action = () => void useSync.getState().connect().then((problem) => problem && toast.error(problem));
  } else if (busy || link?.state === "syncing") label = "Syncing…";
  else if (link?.state === "conflict") {
    label = "Conflict detected";
    tone = "text-destructive";
    action = () => useSync.getState().openConflict(id);
  } else if (link?.state === "behind") {
    label = "Newer version in cloud";
    tone = "text-foreground";
    action = () => useSync.getState().openConflict(id);
  } else if (link?.state === "failed") {
    label = "Sync failed";
    tone = "text-destructive";
  }
  else if (dirty || !link) label = autoBackup ? (online ? "Cloud sync pending" : "Cloud sync pending (offline)") : "Changes not in cloud";
  else if (link.state === "pending") label = "Cloud sync pending";
  else label = "Synced";

  const state = expired ? "expired" : busy ? "syncing" : (link?.state === "synced" || link?.state === undefined) && (dirty || !link) ? "pending" : (link?.state ?? "pending");
  const text = (
    <>
      <Cloud className="size-3.5" aria-hidden /> {label}
    </>
  );
  return action ? (
    <button type="button" onClick={action} data-testid="cloud-status" data-state={state} className={`hidden items-center gap-1 text-xs underline underline-offset-2 md:flex ${tone}`}>
      {text}
    </button>
  ) : (
    <div data-testid="cloud-status" data-state={state} title={link?.error ?? (link?.lastSyncedAt ? `Last synced ${new Date(link.lastSyncedAt).toLocaleString()}` : undefined)} className={`hidden items-center gap-1 text-xs md:flex ${tone}`}>
      {text}
    </div>
  );
}

function SnapControls() {
  const store = useEditorStore();
  const snap = useEditor((s) => s.snap);
  const width = useEditor((s) => s.project.width);
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              aria-label="Snapping settings"
              className={buttonVariants({ variant: snap.enabled ? "secondary" : "ghost", size: "icon-sm" })}
            />
          }
        >
          <Magnet />
        </TooltipTrigger>
        <TooltipContent>Snapping {snap.enabled ? "on" : "off"}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-64 gap-3">
        <label className="flex items-center justify-between text-sm font-medium">
          Snap to guides
          <Switch aria-label="Snap to guides" checked={snap.enabled} onCheckedChange={(enabled) => store.getState().setSnap({ enabled })} />
        </label>
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          Snap distance: {snap.thresholdPx}px
          <input
            type="range"
            aria-label="Snap distance"
            min={2}
            max={20}
            value={snap.thresholdPx}
            onChange={(e) => store.getState().setSnap({ thresholdPx: Number(e.target.value) })}
            className="accent-[var(--primary)]"
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>
            Safe margin
            <span className="block text-[11px]">0 turns margin guides off</span>
          </span>
          <input
            type="number"
            aria-label="Safe margin"
            min={0}
            max={Math.floor(width / 2) - 1}
            value={snap.margin}
            onChange={(e) => store.getState().setSnap({ margin: Math.max(0, Number(e.target.value) || 0) })}
            className="h-8 w-20 rounded-lg border border-input bg-transparent px-2 text-right text-sm text-foreground tabular-nums"
          />
        </label>
      </PopoverContent>
    </Popover>
  );
}

function ZoomControls() {
  const store = useEditorStore();
  const zoomMode = useEditor((s) => s.zoomMode);
  const zoom = useEditor((s) => (s.zoomMode === "fit" ? s.fitZoom : s.zoom));

  function step(dir: 1 | -1) {
    const next = nextZoom(zoom, dir);
    if (next) store.getState().setZoom(next);
  }

  return (
    <div className="flex items-center gap-0.5">
      <IconAction label="Zoom out" onClick={() => step(-1)}>
        <Minus />
      </IconAction>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              data-testid="zoom-label"
              aria-label={`Zoom ${Math.round(zoom * 100)}%. Activate to zoom to 100%`}
              onClick={() => store.getState().setZoom(1)}
              className="w-12 rounded-md py-1 text-center text-xs tabular-nums text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          }
        >
          {Math.round(zoom * 100)}%
        </TooltipTrigger>
        <TooltipContent>Zoom to 100% (Ctrl+1)</TooltipContent>
      </Tooltip>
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
      <FileMenu />
      <ProjectName />
      <SaveStatus />
      <FileStatus />
      <CloudStatus />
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
      <IconAction label="Keyboard shortcuts" shortcut="?" onClick={() => store.getState().setShortcutsOpen(true)}>
        <Keyboard />
      </IconAction>
      <ViewMenu />
      <Tooltip>
        <TooltipTrigger render={<Link href="/settings/appearance" aria-label="Settings" className={buttonVariants({ variant: "ghost", size: "icon-sm" })} />}>
          <Settings />
        </TooltipTrigger>
        <TooltipContent>Settings</TooltipContent>
      </Tooltip>
      <OfflineStatus />
      <SnapControls />
      <ZoomControls />
      <SaveTemplateDialog />
      <ExportDialog />
      <PublishDeskDialog />
    </header>
  );
}

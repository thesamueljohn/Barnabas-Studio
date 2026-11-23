"use client";

import { useEffect } from "react";
import { Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResizeHandle } from "@/components/workspace/resize-handle";
import { effectivePanel, useWorkspace } from "@/lib/workspace/store";
import { MissingFontsBanner } from "./missing-fonts-banner";
import { LeftPanel } from "./left-panel";
import { LeftRail } from "./left-rail";
import { PageStrip } from "./page-strip";
import { PropertiesPanel } from "./properties-panel";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { TopBar } from "./top-bar";
import { Workspace } from "./workspace";
import { useEditorStore } from "./editor-context";
import { useEditorFeedback } from "./use-editor-feedback";
import { useSaveLifecycle } from "./use-save-lifecycle";
import { useAutoBackup } from "./use-auto-backup";
import { useEditorShortcuts } from "./use-editor-shortcuts";

export function EditorShell() {
  const store = useEditorStore();
  const ws = useWorkspace();
  useEffect(() => useWorkspace.getState().load(), []);

  useEditorShortcuts(store);
  useEditorFeedback(store);
  useSaveLifecycle(store);
  useAutoBackup(store);

  // The editor is client-only, so window is available. "auto" keeps the canvas roomy on small screens.
  // Until the saved layout has been read, show no side panel (avoids flashing the default one, and a click racing the load).
  const panel = !ws.loaded ? null : effectivePanel(ws.panel, typeof window === "undefined" ? 1280 : window.innerWidth);
  const chrome = !ws.focus;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background" data-focus={ws.focus || undefined}>
      {chrome && <TopBar />}
      <div className="flex min-h-0 flex-1">
        {chrome && <LeftRail active={panel} onSelect={(id) => ws.togglePanel(id)} />}
        {chrome && panel && (
          <>
            <LeftPanel id={panel} width={ws.leftWidth} />
            <ResizeHandle label="Resize side panel" side="left" value={ws.leftWidth} onChange={ws.setLeftWidth} />
          </>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          {chrome && <MissingFontsBanner />}
          <Workspace />
          {chrome && ws.pageStrip && <PageStrip />}
        </div>
        {chrome && ws.rightOpen && (
          <>
            <div className="hidden lg:contents">
              <ResizeHandle label="Resize properties panel" side="right" value={ws.rightWidth} onChange={ws.setRightWidth} />
            </div>
            <PropertiesPanel width={ws.rightWidth} />
          </>
        )}
      </div>
      {ws.focus && (
        <Button variant="secondary" size="sm" className="fixed top-3 right-3 z-30 shadow-md" onClick={() => ws.toggleFocus()} aria-label="Exit focus mode">
          <Minimize2 /> Exit focus mode
        </Button>
      )}
      <ShortcutsDialog />
    </div>
  );
}

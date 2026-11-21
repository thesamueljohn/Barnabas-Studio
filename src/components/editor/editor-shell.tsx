"use client";

import { useState } from "react";
import { LeftPanel } from "./left-panel";
import { LeftRail, type RailId } from "./left-rail";
import { PageStrip } from "./page-strip";
import { PropertiesPanel } from "./properties-panel";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { TopBar } from "./top-bar";
import { Workspace } from "./workspace";
import { useEditorStore } from "./editor-context";
import { useEditorFeedback } from "./use-editor-feedback";
import { useEditorShortcuts } from "./use-editor-shortcuts";

export function EditorShell() {
  const store = useEditorStore();
  // The editor is client-only, so window is available. Keep the canvas roomy on small screens.
  const [panel, setPanel] = useState<RailId | null>(() => (window.innerWidth < 1100 ? null : "elements"));

  useEditorShortcuts(store);
  useEditorFeedback(store);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <LeftRail active={panel} onSelect={(id) => setPanel((cur) => (cur === id ? null : id))} />
        {panel && <LeftPanel id={panel} />}
        <div className="flex min-w-0 flex-1 flex-col">
          <Workspace />
          <PageStrip />
        </div>
        <PropertiesPanel />
      </div>
      <ShortcutsDialog />
    </div>
  );
}

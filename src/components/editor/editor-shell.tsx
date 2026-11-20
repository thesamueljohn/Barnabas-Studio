"use client";

import { useEffect, useState } from "react";
import { LeftPanel } from "./left-panel";
import { LeftRail, type RailId } from "./left-rail";
import { PageStrip } from "./page-strip";
import { PropertiesPanel } from "./properties-panel";
import { TopBar } from "./top-bar";
import { Workspace } from "./workspace";
import { useEditorStore } from "./editor-context";

function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export function EditorShell() {
  const store = useEditorStore();
  // The editor is client-only, so window is available. Keep the canvas roomy on small screens.
  const [panel, setPanel] = useState<RailId | null>(() => (window.innerWidth < 1100 ? null : "elements"));

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || isTextEntry(e.target)) return;
      const key = e.key.toLowerCase();
      const { undo, redo, fitToScreen } = store.getState();
      if (key === "z" && !e.shiftKey) undo();
      else if ((key === "z" && e.shiftKey) || key === "y") redo();
      else if (key === "0") fitToScreen();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [store]);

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
    </div>
  );
}

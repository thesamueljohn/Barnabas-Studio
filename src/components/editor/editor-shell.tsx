"use client";

import { useEffect, useState } from "react";
import { copySelection, deleteSelection, duplicateSelection, nudgeSelection, pasteClipboard, reorderSelection, selectAll } from "@/lib/editor/actions";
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
      if (isTextEntry(e.target)) return;
      const state = store.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod) {
        if (key === "z" && !e.shiftKey) state.undo();
        else if ((key === "z" && e.shiftKey) || key === "y") state.redo();
        else if (key === "0") state.fitToScreen();
        else if (key === "c") copySelection(store);
        else if (key === "v") pasteClipboard(store);
        else if (key === "d") duplicateSelection(store);
        else if (key === "a") selectAll(store);
        else if (e.key === "]" || e.key === "}") reorderSelection(store, e.shiftKey ? "front" : "forward");
        else if (e.key === "[" || e.key === "{") reorderSelection(store, e.shiftKey ? "back" : "backward");
        else return;
        e.preventDefault();
        return;
      }

      if (key === "delete" || key === "backspace") deleteSelection(store);
      else if (key === "escape") state.select([]);
      else if (key.startsWith("arrow") && state.selectedIds.length) {
        const step = e.shiftKey ? 10 : 1;
        nudgeSelection(store, key === "arrowleft" ? -step : key === "arrowright" ? step : 0, key === "arrowup" ? -step : key === "arrowdown" ? step : 0);
      } else return;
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

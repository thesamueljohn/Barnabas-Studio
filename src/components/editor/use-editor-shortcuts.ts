"use client";

import { useEffect } from "react";
import { matchCommand } from "@/lib/editor/shortcuts";
import type { EditorStore } from "@/lib/editor/store";

/** True when the key press belongs to a field the user is typing into. */
export function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/**
 * The single keyboard entry point for the editor. It never acts while the user is typing, while a dialog
 * owns the keyboard (except toggling the help dialog), or when the browser's own selection should be copied.
 */
export function useEditorShortcuts(store: EditorStore): void {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || isTextEntry(e.target)) return;
      const command = matchCommand(e);
      if (!command) return;
      if (command.id !== "help" && document.querySelector('[role="dialog"]')) return;

      const state = store.getState();
      // Leave the browser's native copy/cut alone when the user has selected page text.
      if ((command.id === "copy" || command.id === "cut") && (window.getSelection()?.toString() ?? "") !== "") return;
      // Arrow keys scroll the pasteboard when there is nothing to nudge.
      if (command.group === "Move" && state.selectedIds.length === 0) return;

      command.run(store);
      e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [store]);
}

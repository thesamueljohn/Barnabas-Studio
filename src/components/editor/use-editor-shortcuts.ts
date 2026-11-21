"use client";

import { useEffect } from "react";
import { pasteClipboard } from "@/lib/editor/actions";
import { importImageFiles, imageFilesOf } from "@/lib/editor/images-import";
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
    // Ctrl/Cmd+V: the browser only reveals clipboard *files* (screenshots, copied images) through the native
    // paste event, so the key press is left alone. If no paste event follows, paste the editor's own clipboard.
    let pendingPaste: ReturnType<typeof setTimeout> | null = null;
    const clearPending = () => {
      if (pendingPaste) clearTimeout(pendingPaste);
      pendingPaste = null;
    };

    function onPaste(e: ClipboardEvent) {
      if (isTextEntry(e.target) || document.querySelector('[role="dialog"]')) return;
      clearPending();
      e.preventDefault();
      const files = imageFilesOf(e.clipboardData);
      if (files.length > 0) void importImageFiles(store, files);
      else pasteClipboard(store);
    }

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

      if (command.id === "paste") {
        clearPending();
        pendingPaste = setTimeout(() => {
          pendingPaste = null;
          pasteClipboard(store);
        }, 80);
        return;
      }

      command.run(store);
      e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);
    return () => {
      clearPending();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
    };
  }, [store]);
}

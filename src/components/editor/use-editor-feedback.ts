"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { watchHistory, watchSaving } from "@/lib/editor/feedback";
import type { EditorStore } from "@/lib/editor/store";

/** Quiet toasts for undo/redo and for autosave problems. Same id each time, so they replace rather than stack. */
export function useEditorFeedback(store: EditorStore): void {
  useEffect(() => {
    const stopHistory = watchHistory(store, {
      undone: () => toast("Undone", { id: "history", duration: 1800, action: { label: "Put back", onClick: () => store.getState().redo() } }),
      redone: () => toast("Redone", { id: "history", duration: 1800, action: { label: "Take back", onClick: () => store.getState().undo() } }),
    });
    const stopSaving = watchSaving(store, {
      failed: (message) =>
        toast.error("Couldn’t save your changes", {
          id: "save",
          duration: Infinity,
          description: `${message} Your edits are still on screen.`,
          action: { label: "Try again", onClick: () => void store.getState().retrySave() },
        }),
      recovered: () => toast.success("Saved again.", { id: "save", duration: 2000 }),
    });
    return () => {
      stopHistory();
      stopSaving();
      toast.dismiss("history");
      toast.dismiss("save");
    };
  }, [store]);
}

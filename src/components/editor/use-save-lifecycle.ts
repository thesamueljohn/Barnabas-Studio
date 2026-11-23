"use client";

import { useEffect } from "react";
import type { EditorStore } from "@/lib/editor/store";

/**
 * Keeps work from being lost when the tab goes away: pending autosaves start immediately when the page is
 * hidden or being unloaded, and closing the tab while saving is failing asks for confirmation.
 */
export function useSaveLifecycle(store: EditorStore) {
  useEffect(() => {
    const flush = () => void store.getState().flush();
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const status = store.getState().saveStatus;
      if (status === "saved") return;
      flush(); // a pending autosave is written right away…
      if (status === "error") {
        // …but if saving is failing, leaving would lose work, so ask first.
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [store]);
}

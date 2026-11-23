"use client";

import { useEffect } from "react";
import type { EditorStore } from "@/lib/editor/store";
import { useSync } from "@/lib/sync/store";

const BACKUP_DELAY_MS = 20_000;

/**
 * Keeps the cloud status truthful as you edit: after every successful local save it records whether the cloud
 * copy is behind, and (only when automatic backup is on and Google Drive is connected) queues a backup shortly after
 * you stop editing. Cloud problems never touch the local save.
 */
export function useAutoBackup(store: EditorStore) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let seen = store.getState().project;
    void useSync.getState().load().then(() => useSync.getState().markDirty(store.getState().project));
    const unsubscribe = store.subscribe((state) => {
      if (state.saveStatus !== "saved" || state.project === seen) return;
      seen = state.project;
      void useSync.getState().markDirty(state.project);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void useSync.getState().noteLocalSave(store.getState().project.id), BACKUP_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [store]);
}

"use client";

import { useEffect } from "react";
import { useSync } from "@/lib/sync/store";

/** Loads sync state once and retries queued cloud backups every minute (and when the browser comes back online). */
export function SyncRunner() {
  useEffect(() => {
    void useSync.getState().load().then(() => useSync.getState().runQueue());
    const t = setInterval(() => void useSync.getState().runQueue(), 60_000);
    return () => clearInterval(t);
  }, []);
  return null;
}

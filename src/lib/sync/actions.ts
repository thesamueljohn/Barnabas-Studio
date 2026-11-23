import { toast } from "sonner";
import type { EditorStore } from "@/lib/editor/store";
import { useSync } from "./store";

/** File → "Sync with Google Drive": save locally, then bring the cloud copy up to date (never overwriting a newer one). */
export async function syncCurrent(store: EditorStore): Promise<void> {
  await store.getState().flush();
  if (store.getState().saveStatus !== "saved") {
    toast.error("Fix the local save problem first; cloud sync only uploads what is saved on this device.");
    return;
  }
  const sync = useSync.getState();
  if (!sync.loaded) await sync.load();
  const { connection, online } = useSync.getState();
  if (connection.status === "unconfigured" || connection.status === "disconnected" || connection.status === "expired") {
    toast.error(connection.status === "unconfigured" ? "Set up Google Drive in Settings → Storage first." : connection.status === "expired" ? "Your Google sign-in expired. Reconnect in Settings → Storage." : "Connect Google Drive in Settings → Storage first.");
    return;
  }
  const id = store.getState().project.id;
  if (!online) {
    await useSync.getState().noteLocalSaveForce(id);
    toast.info("You're offline. Saved on this device; it will sync when you're back online.");
    return;
  }
  const t = toast.loading("Syncing with Google Drive…");
  const outcome = await useSync.getState().runNow(id);
  if (outcome.kind === "failed") {
    const why = outcome.error.message;
    if (outcome.retry) toast.info(`Couldn't reach Google Drive yet. It will retry automatically. (${why})`, { id: t, duration: 8000 });
    else toast.error(`Sync failed: ${why}`, { id: t, duration: 10_000 });
  } else if (outcome.kind === "conflict" || outcome.kind === "behind") {
    toast.warning(outcome.kind === "conflict" ? "This design changed here and in Google Drive. Choose what to keep." : "Google Drive has a newer version. Choose what to do.", { id: t });
    useSync.getState().openConflict(id);
  } else toast.success("Synced with Google Drive.", { id: t });
}

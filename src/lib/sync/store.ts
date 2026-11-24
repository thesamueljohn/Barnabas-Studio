import { create } from "zustand";
import type { Project } from "@/lib/document/schema";
import { getProjectRepository, getSyncRepository } from "@/lib/persistence";
import type { SyncJob, SyncLink } from "@/lib/persistence/repository";
import type { ConnectionState } from "@/lib/storage/provider";
import { loadStorageSettings, saveStorageSettings, type StorageSettings } from "@/lib/storage/settings";
import { documentHash } from "./hash";
import { enqueueSync, getDriveProvider, processSyncQueue, resolveSync, syncNow } from "./service";
import type { ConflictChoice, SyncOutcome } from "./engine";

export interface SyncRow extends SyncLink {
  name: string;
}

interface SyncStore {
  settings: StorageSettings;
  connection: ConnectionState;
  online: boolean;
  links: Record<string, SyncLink | undefined>;
  jobs: SyncJob[];
  names: Record<string, string>;
  /** Designs whose current content differs from what was last uploaded (computed from hashes). */
  dirty: Record<string, boolean | undefined>;
  busy: Set<string>;
  conflictFor: string | null;
  loaded: boolean;
  load: () => Promise<void>;
  setSettings: (patch: Partial<StorageSettings>) => void;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  /** Record whether a design's current content differs from what the cloud has (cheap; call after each local save). */
  markDirty: (project: Project) => Promise<void>;
  /** Queue a backup if automatic backup is on and Google Drive is connected. */
  noteLocalSave: (projectId: string) => Promise<void>;
  /** Queue a cloud save regardless of the automatic-backup preference (used by an explicit "sync" while offline). */
  noteLocalSaveForce: (projectId: string) => Promise<void>;
  runNow: (projectId: string) => Promise<SyncOutcome>;
  runQueue: () => Promise<void>;
  resolve: (projectId: string, choice: ConflictChoice) => Promise<string | null>;
  openConflict: (projectId: string | null) => void;
}

const err = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export const useSync = create<SyncStore>((set, get) => {
  const refreshLinks = async () => {
    const [links, jobs, list] = await Promise.all([getSyncRepository().listLinks(), getSyncRepository().listJobs(), getProjectRepository().list()]);
    const dirty: Record<string, boolean> = {};
    for (const l of links) {
      const p = await getProjectRepository().get(l.projectId).catch(() => null);
      dirty[l.projectId] = p ? (await documentHash(p)) !== l.lastSyncedHash : false;
    }
    set({ links: Object.fromEntries(links.map((l) => [l.projectId, l])), jobs, dirty, names: Object.fromEntries(list.map((p) => [p.id, p.name])) });
  };

  return {
    settings: loadStorageSettings(),
    connection: { status: "disconnected" },
    online: typeof navigator === "undefined" ? true : navigator.onLine,
    links: {},
    jobs: [],
    names: {},
    dirty: {},
    busy: new Set(),
    conflictFor: null,
    loaded: false,

    load: async () => {
      set({ settings: loadStorageSettings(), online: navigator.onLine });
      try {
        set({ connection: await getDriveProvider().connection() });
        await refreshLinks();
      } finally {
        set({ loaded: true });
      }
    },

    setSettings: (patch) => {
      const settings = { ...get().settings, ...patch };
      saveStorageSettings(settings);
      set({ settings: loadStorageSettings() });
      void getDriveProvider().connection().then((connection) => set({ connection }));
    },

    connect: async () => {
      try {
        await getDriveProvider().connect();
        // The pop-up flow is finished here; the redirect flow is navigating away, so this is harmless there.
        set({ connection: await getDriveProvider().connection() });
        void get().runQueue(); // push anything that was waiting while signed out (no-op unless connected)
        return null;
      } catch (e) {
        return err(e, "Couldn't start connecting to Google Drive.");
      }
    },

    disconnect: async () => {
      await getDriveProvider().disconnect();
      set({ connection: await getDriveProvider().connection() });
    },

    markDirty: async (project) => {
      const link = get().links[project.id];
      const dirty = !link || (await documentHash(project)) !== link.lastSyncedHash;
      if (get().dirty[project.id] !== dirty) set({ dirty: { ...get().dirty, [project.id]: dirty } });
    },

    noteLocalSave: async (projectId) => {
      const { settings, connection } = get();
      if (settings.defaultLocation !== "drive-backup" || connection.status !== "connected") return;
      await enqueueSync(projectId);
      await refreshLinks();
      if (get().online) void get().runQueue();
    },

    runNow: async (projectId) => {
      set({ busy: new Set(get().busy).add(projectId) });
      try {
        const outcome = await syncNow(projectId);
        // A first upload that couldn't reach the cloud has no sync record yet, so keep it queued for a retry.
        if (outcome.kind === "failed" && outcome.retry) await enqueueSync(projectId);
        return outcome;
      } finally {
        const busy = new Set(get().busy);
        busy.delete(projectId);
        set({ busy });
        await refreshLinks();
        set({ connection: await getDriveProvider().connection() });
      }
    },

    runQueue: async () => {
      if (get().busy.has("*") || !get().online || get().connection.status !== "connected") return;
      set({ busy: new Set(get().busy).add("*") });
      try {
        await processSyncQueue();
      } finally {
        const busy = new Set(get().busy);
        busy.delete("*");
        set({ busy });
        await refreshLinks();
        set({ connection: await getDriveProvider().connection() });
      }
    },

    resolve: async (projectId, choice) => {
      const outcome = await resolveSync(projectId, choice);
      await refreshLinks();
      return outcome.kind === "failed" ? err(outcome.error, "Couldn't resolve the conflict.") : null;
    },

    noteLocalSaveForce: async (projectId) => {
      await enqueueSync(projectId);
      await refreshLinks();
    },

    openConflict: (conflictFor) => set({ conflictFor }),
  };
});

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    useSync.setState({ online: true });
    void useSync.getState().runQueue();
  });
  window.addEventListener("offline", () => useSync.setState({ online: false }));
}

"use client";

import { create } from "zustand";
import { DocumentError } from "@/lib/document/migrations";
import type { Project } from "@/lib/document/schema";
import { getBulkJobRepository, getProjectRepository } from "@/lib/persistence";
import { BulkJobError, type BulkJob, type JobCommand } from "./job";

const SAVE_DELAY_MS = 500;

type Status =
  | { status: "idle" | "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready" };

interface JobState {
  id: string | null;
  job: BulkJob | null;
  /** The design used as the template; null if it was deleted. */
  source: Project | null;
  sourceMissing: boolean;
  load: Status;
  saveStatus: "saved" | "saving" | "error";
  saveError: string | null;
  open: (id: string) => Promise<void>;
  update: (command: JobCommand) => void;
  flush: () => Promise<void>;
  close: () => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> = Promise.resolve();
let generation = 0;

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** The bulk job open on the page, saved with a short debounce. */
export const useBulkJob = create<JobState>((set, get) => {
  const write = (): Promise<void> => {
    const job = get().job;
    if (!job) return inflight;
    inflight = inflight.then(async () => {
      try {
        await getBulkJobRepository().save(job);
        if (get().job === job) set({ saveStatus: "saved", saveError: null });
      } catch (e) {
        set({ saveStatus: "error", saveError: message(e, "Couldn’t save the bulk job.") });
      }
    });
    return inflight;
  };

  return {
    id: null,
    job: null,
    source: null,
    sourceMissing: false,
    load: { status: "idle" },
    saveStatus: "saved",
    saveError: null,

    open: async (id) => {
      const mine = ++generation;
      set({ id, job: null, source: null, sourceMissing: false, load: { status: "loading" }, saveStatus: "saved", saveError: null });
      try {
        const job = await getBulkJobRepository().get(id);
        if (mine !== generation) return;
        if (!job) return set({ load: { status: "missing" } });
        let source: Project | null = null;
        try {
          source = await getProjectRepository().get(job.sourceProjectId);
        } catch (e) {
          if (!(e instanceof DocumentError)) throw e; // an unreadable design is reported as missing below
        }
        if (mine !== generation) return;
        set({ job, source, sourceMissing: source === null, load: { status: "ready" } });
      } catch (e) {
        if (mine !== generation) return;
        set({ load: { status: "error", message: message(e, e instanceof BulkJobError ? e.message : "Couldn’t open the bulk job.") } });
      }
    },

    update: (command) => {
      const job = get().job;
      if (!job) return;
      const next = command(job);
      if (next === job) return;
      set({ job: next, saveStatus: "saving" });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void write();
      }, SAVE_DELAY_MS);
    },

    flush: async () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        await write();
      } else {
        await inflight;
      }
    },

    close: () => {
      generation++;
      void get().flush();
      set({ id: null, job: null, source: null, load: { status: "idle" } });
    },
  };
});

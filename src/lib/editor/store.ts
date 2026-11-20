import { createStore } from "zustand/vanilla";
import type { Project } from "@/lib/document/schema";
import type { ProjectRepository } from "@/lib/persistence/repository";
import type { Command } from "./commands/project";
import { emptyHistory, pushHistory, redoHistory, undoHistory, type History } from "./history";

export type SaveStatus = "saved" | "saving" | "error";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;
export const COALESCE_WINDOW_MS = 600;

export interface DispatchOptions {
  /**
   * Consecutive dispatches with the same key inside COALESCE_WINDOW_MS share one
   * undo step (e.g. dragging a colour picker or slider).
   */
  coalesceKey?: string;
}

export interface EditorState {
  project: Project;
  history: History<Project>;
  activePageId: string;
  saveStatus: SaveStatus;
  saveError: string | null;
  /** UI-only view state; never persisted and never part of undo history. */
  zoomMode: "fit" | "custom";
  zoom: number;
  fitZoom: number;
  dispatch: (command: Command, options?: DispatchOptions) => void;
  setFitZoom: (fitZoom: number) => void;
  setZoom: (zoom: number) => void;
  fitToScreen: () => void;
  undo: () => void;
  redo: () => void;
  setActivePage: (pageId: string) => void;
  /** Resolves once any pending write has finished. */
  flush: () => Promise<void>;
}

export const AUTOSAVE_DELAY_MS = 800;

/**
 * Per-editor store. Every document change goes through `dispatch`, which records
 * history and schedules a debounced autosave through the repository.
 */
export function createEditorStore(initial: Project, repo: ProjectRepository, delay = AUTOSAVE_DELAY_MS) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inflight: Promise<void> = Promise.resolve();
  let lastKey: string | undefined;
  let lastAt = 0;

  const store = createStore<EditorState>()((set, get) => {
    const write = (): Promise<void> => {
      set({ saveStatus: "saving" });
      const snapshot = get().project;
      inflight = inflight.then(async () => {
        try {
          await repo.save(snapshot);
          // Only report "saved" if nothing newer is waiting.
          if (get().project === snapshot) set({ saveStatus: "saved", saveError: null });
        } catch (error) {
          set({
            saveStatus: "error",
            saveError: error instanceof Error ? error.message : "Saving failed.",
          });
        }
      });
      return inflight;
    };

    const schedule = () => {
      set({ saveStatus: "saving" });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void write();
      }, delay);
    };

    return {
      project: initial,
      history: emptyHistory<Project>(),
      activePageId: initial.pages[0]!.id,
      saveStatus: "saved",
      saveError: null,
      zoomMode: "fit",
      zoom: 1,
      fitZoom: 1,
      dispatch: (command, options) => {
        const { project, history } = get();
        const next = command(project);
        if (next === project) return;
        const now = Date.now();
        const key = options?.coalesceKey;
        const coalesce = key !== undefined && key === lastKey && now - lastAt < COALESCE_WINDOW_MS;
        lastKey = key;
        lastAt = now;
        set({ project: next, history: coalesce ? history : pushHistory(history, project) });
        schedule();
      },
      setFitZoom: (fitZoom) => set({ fitZoom }),
      setZoom: (zoom) => set({ zoomMode: "custom", zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) }),
      fitToScreen: () => set({ zoomMode: "fit" }),
      undo: () => {
        const { project, history } = get();
        const result = undoHistory(history, project);
        if (!result) return;
        lastKey = undefined;
        set({ project: result.present, history: result.history });
        schedule();
      },
      redo: () => {
        const { project, history } = get();
        const result = redoHistory(history, project);
        if (!result) return;
        lastKey = undefined;
        set({ project: result.present, history: result.history });
        schedule();
      },
      setActivePage: (activePageId) => set({ activePageId }),
      flush: async () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
          await write();
        } else {
          await inflight;
        }
      },
    };
  });

  return store;
}

export type EditorStore = ReturnType<typeof createEditorStore>;

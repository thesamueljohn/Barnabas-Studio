import { createStore } from "zustand/vanilla";
import type { DesignElement, Project } from "@/lib/document/schema";
import type { ProjectRepository } from "@/lib/persistence/repository";
import type { ElementStyle } from "./style";
import { reconcileActivePage } from "./commands/pages";
import type { Command } from "./commands/project";
import { emptyHistory, pushHistory, redoHistory, undoHistory, type History } from "./history";

/** unsaved = changed, write not started yet (autosave pending) · saving = write in flight · saved = written to this device · error = write failed. */
export type SaveStatus = "saved" | "unsaved" | "saving" | "error";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

/** The next preset zoom in the given direction from the current zoom, or null at the end of the range. */
export function nextZoom(current: number, dir: 1 | -1): number | null {
  return dir === 1 ? (ZOOM_STEPS.find((z) => z > current + 0.001) ?? null) : ([...ZOOM_STEPS].reverse().find((z) => z < current - 0.001) ?? null);
}
export const COALESCE_WINDOW_MS = 600;

export interface SnapPrefs {
  enabled: boolean;
  /** Snap distance in SCREEN pixels; converted to canvas units by dividing by zoom. */
  thresholdPx: number;
  /** Safe margin in canvas units (0 = off). */
  margin: number;
}

export interface DispatchOptions {
  /** Set false for derived/measurement updates that shouldn't create an undo step. */
  history?: boolean;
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
  /** UI-only state below; never persisted and never part of undo history. */
  selectedIds: string[];
  editingTextId: string | null;
  snap: SnapPrefs;
  clipboard: DesignElement[];
  /** Group whose members can currently be picked individually (set by double-click). UI-only. */
  enteredGroupId: string | null;
  /** Style captured by "Copy style" (UI-only). */
  styleClipboard: ElementStyle | null;
  /** Image currently in crop mode (UI-only; leaving it applies nothing). */
  croppingId: string | null;
  setCropping: (id: string | null) => void;
  setStyleClipboard: (style: ElementStyle | null) => void;
  shortcutsOpen: boolean;
  exportOpen: boolean;
  publishOpen: boolean;
  inspectorTab: "design" | "layers";
  setExportOpen: (open: boolean) => void;
  setPublishOpen: (open: boolean) => void;
  setInspectorTab: (tab: "design" | "layers") => void;
  setEnteredGroup: (id: string | null) => void;
  setShortcutsOpen: (open: boolean) => void;
  select: (ids: string[]) => void;
  setEditingText: (id: string | null) => void;
  setSnap: (patch: Partial<SnapPrefs>) => void;
  setClipboard: (elements: DesignElement[]) => void;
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
  /** Save the current document again right now (after a failed save). */
  retrySave: () => Promise<void>;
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
      set({ saveStatus: "unsaved" });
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
      selectedIds: [],
      editingTextId: null,
      snap: { enabled: true, thresholdPx: 6, margin: 0 },
      clipboard: [],
      enteredGroupId: null,
      styleClipboard: null,
      croppingId: null,
      setCropping: (croppingId) => set({ croppingId, editingTextId: null }),
      setStyleClipboard: (styleClipboard) => set({ styleClipboard }),
      shortcutsOpen: false,
      exportOpen: false,
      publishOpen: false,
      inspectorTab: "design",
      setExportOpen: (exportOpen) => set({ exportOpen }),
      setPublishOpen: (publishOpen) => set({ publishOpen }),
      setInspectorTab: (inspectorTab) => set({ inspectorTab }),
      setEnteredGroup: (enteredGroupId) => set({ enteredGroupId }),
      setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
      select: (ids) => {
        // Leave group editing as soon as the selection is no longer inside that group.
        const entered = get().enteredGroupId;
        let keep = entered;
        if (entered) {
          const page = get().project.pages.find((p) => p.id === get().activePageId);
          keep = ids.length > 0 && ids.every((id) => page?.elements.find((e) => e.id === id)?.groupId === entered) ? entered : null;
        }
        const cropping = get().croppingId;
        set({ selectedIds: ids, editingTextId: null, enteredGroupId: keep, croppingId: cropping && ids.length === 1 && ids[0] === cropping ? cropping : null });
      },
      setEditingText: (id) => set({ editingTextId: id, selectedIds: id ? [id] : get().selectedIds }),
      setSnap: (patch) => set({ snap: { ...get().snap, ...patch } }),
      setClipboard: (clipboard) => set({ clipboard }),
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
        const skip = options?.history === false;
        set({
          project: next,
          history: skip || coalesce ? history : pushHistory(history, project),
          selectedIds: pruneSelection(get().selectedIds, next),
          activePageId: reconcileActivePage(get().activePageId, project, next),
        });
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
        set({
          project: result.present,
          history: result.history,
          selectedIds: pruneSelection(get().selectedIds, result.present),
          editingTextId: null,
          croppingId: null,
          activePageId: reconcileActivePage(get().activePageId, project, result.present),
        });
        schedule();
      },
      redo: () => {
        const { project, history } = get();
        const result = redoHistory(history, project);
        if (!result) return;
        lastKey = undefined;
        set({
          project: result.present,
          history: result.history,
          selectedIds: pruneSelection(get().selectedIds, result.present),
          editingTextId: null,
          croppingId: null,
          activePageId: reconcileActivePage(get().activePageId, project, result.present),
        });
        schedule();
      },
      setActivePage: (activePageId) => set({ activePageId, selectedIds: [], editingTextId: null, enteredGroupId: null, croppingId: null }),
      retrySave: () => write(),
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

/** Drop selected ids that no longer exist (after delete/undo). Keeps array identity when unchanged. */
function pruneSelection(ids: string[], project: Project): string[] {
  if (ids.length === 0) return ids;
  const alive = new Set(project.pages.flatMap((p) => p.elements.map((e) => e.id)));
  const next = ids.filter((id) => alive.has(id));
  return next.length === ids.length ? ids : next;
}

export type EditorStore = ReturnType<typeof createEditorStore>;

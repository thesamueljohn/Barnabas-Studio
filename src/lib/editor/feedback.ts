import type { EditorStore } from "./store";

/**
 * Quiet, testable feedback hooks for the editor. They only observe the store and call the notifier they are
 * given, so the wording and the toast library stay in the UI layer.
 */
export interface HistoryNotifier {
  undone: () => void;
  redone: () => void;
}

/**
 * Tell the user when an undo or redo happened (from a shortcut, button or menu). A normal edit also changes
 * the history, so the two are told apart by what the new document is: undo returns the previous one, redo the next one.
 */
export function watchHistory(store: EditorStore, notify: HistoryNotifier): () => void {
  return store.subscribe((state, prev) => {
    if (state.project === prev.project) return;
    if (prev.history.past.length > 0 && state.project === prev.history.past[prev.history.past.length - 1]) notify.undone();
    else if (prev.history.future.length > 0 && state.project === prev.history.future[0]) notify.redone();
  });
}

export interface SaveNotifier {
  failed: (message: string) => void;
  recovered: () => void;
}

/** Report a failed autosave once, and again only after it has recovered; stay silent otherwise. */
export function watchSaving(store: EditorStore, notify: SaveNotifier): () => void {
  let failing = false;
  return store.subscribe((state) => {
    if (state.saveStatus === "error" && !failing) {
      failing = true;
      notify.failed(state.saveError ?? "Saving failed.");
    } else if (state.saveStatus === "saved" && failing) {
      failing = false;
      notify.recovered();
    }
  });
}

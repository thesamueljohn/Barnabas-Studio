export interface History<T> {
  past: T[];
  future: T[];
}

export const HISTORY_LIMIT = 100;

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [] });

/** Record `present` as an undo step before it is replaced. */
export function pushHistory<T>(history: History<T>, present: T): History<T> {
  const past = [...history.past, present];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, future: [] };
}

export function undoHistory<T>(history: History<T>, present: T): { history: History<T>; present: T } | null {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return null;
  return {
    present: previous,
    history: { past: history.past.slice(0, -1), future: [present, ...history.future] },
  };
}

export function redoHistory<T>(history: History<T>, present: T): { history: History<T>; present: T } | null {
  const next = history.future[0];
  if (next === undefined) return null;
  return {
    present: next,
    history: { past: [...history.past, present], future: history.future.slice(1) },
  };
}

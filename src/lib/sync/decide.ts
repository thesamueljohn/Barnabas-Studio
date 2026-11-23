export type SyncDecision = "up-to-date" | "push" | "behind" | "conflict";

/**
 * What to do when both sides are known. "behind" = only the cloud changed: we never apply that automatically
 * (the user chooses), and "conflict" = both changed: never resolved silently.
 */
export function decideSync(input: { localChanged: boolean; remoteChanged: boolean }): SyncDecision {
  if (input.localChanged && input.remoteChanged) return "conflict";
  if (input.localChanged) return "push";
  if (input.remoteChanged) return "behind";
  return "up-to-date";
}

/** Retry delays: 15 s, 1 min, 5 min, 15 min, then every 30 min. */
export function backoffMs(attempts: number): number {
  return [15_000, 60_000, 5 * 60_000, 15 * 60_000][attempts - 1] ?? 30 * 60_000;
}

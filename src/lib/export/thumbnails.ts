import type { Project } from "@/lib/document/schema";
import type { EditorStore } from "@/lib/editor/store";
import type { ThumbnailRepository } from "@/lib/persistence/repository";
import { blobToDataUrl, renderPageToBlob } from "./renderPage";

export const THUMBNAIL_WIDTH = 480;
const DEBOUNCE_MS = 1500;

/** Page 1 as a small JPEG data URL. */
export async function renderProjectThumbnail(project: Project): Promise<string> {
  const scale = Math.min(1, THUMBNAIL_WIDTH / project.width);
  return blobToDataUrl(await renderPageToBlob(project, 0, { format: "jpeg", scale, quality: 0.8 }));
}

/**
 * Keep the dashboard preview fresh: after each successful autosave (debounced) render page 1 small
 * and store it. Failures are silent — a stale or missing thumbnail must never disturb editing.
 */
export function startThumbnailSync(store: EditorStore, repo: ThumbnailRepository): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let lastRendered: unknown = null;

  const render = async () => {
    const { project, saveStatus } = store.getState();
    if (running || saveStatus !== "saved" || project === lastRendered) return;
    running = true;
    lastRendered = project;
    try {
      await repo.put(project.id, await renderProjectThumbnail(project));
    } catch {
      lastRendered = null;
    } finally {
      running = false;
    }
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.project === prev.project && state.saveStatus === prev.saveStatus) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void render(), DEBOUNCE_MS);
  });

  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}

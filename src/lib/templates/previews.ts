import type { Project } from "@/lib/document/schema";
import { blobToDataUrl, renderPageToBlob } from "@/lib/export/renderPage";
import type { StarterTemplate } from "./starters";

const cache = new Map<string, Promise<string[]>>();
let queue: Promise<void> = Promise.resolve();

/**
 * Preview images (data URLs) for every page of `project`, drawn by the same renderer as export.
 * Memoised per key so the gallery and the editor panel don't redraw the same starter twice.
 */
export function renderPreviews(project: Project, width: number, key?: string): Promise<string[]> {
  const cacheKey = key ? `${key}@${width}` : undefined;
  const hit = cacheKey ? cache.get(cacheKey) : undefined;
  if (hit) return hit;
  const scale = Math.min(1, width / project.width);
  // One at a time keeps the main thread responsive while the gallery fills in.
  const run = async () => {
    const urls: string[] = [];
    for (let i = 0; i < project.pages.length; i++) {
      urls.push(await blobToDataUrl(await renderPageToBlob(project, i, { format: "jpeg", scale, quality: 0.85 })));
    }
    return urls;
  };
  const job = queue.then(run, run);
  queue = job.then(() => undefined, () => undefined);
  if (cacheKey) {
    cache.set(cacheKey, job);
    job.catch(() => cache.delete(cacheKey));
  }
  return job;
}

export const renderStarterPreviews = (starter: StarterTemplate, width: number) => renderPreviews(starter.build(), width, `starter:${starter.id}`);

import type { Project } from "@/lib/document/schema";
import { PublishClientError, type PublishClient } from "./client";
import { MAX_UPLOAD_BYTES, type CreatedPost, type PostMode, type PublishChannel } from "./types";

export type RenderForUpload = (pageIndex: number, format: "png" | "jpeg", quality: number) => Promise<Blob>;

/** Try PNG first (sharpest), then JPEG at falling quality until it fits one request. */
export async function renderToFit(render: RenderForUpload, pageIndex: number, limit = MAX_UPLOAD_BYTES): Promise<{ blob: Blob; ext: "png" | "jpg" }> {
  const png = await render(pageIndex, "png", 1);
  if (png.size <= limit) return { blob: png, ext: "png" };
  for (const q of [0.9, 0.8, 0.65, 0.5]) {
    const jpg = await render(pageIndex, "jpeg", q);
    if (jpg.size <= limit) return { blob: jpg, ext: "jpg" };
  }
  throw new PublishClientError("invalid", `Page ${pageIndex + 1} is too large to send, even compressed. Make the design smaller and try again.`);
}

export interface SendRequest {
  project: Project;
  pageIndexes: readonly number[];
  channels: PublishChannel[];
  caption: string;
  mode: PostMode;
  scheduledAt?: string;
}

export interface SendProgress {
  step: "rendering" | "uploading" | "posting";
  done: number;
  total: number;
}

/**
 * Render each chosen page, upload them one at a time (serverless hosts cap request size), then create one post
 * on the chosen channels. If any step fails nothing is posted: uploads alone don't publish anything.
 */
export async function sendToDesk(req: SendRequest, deps: { client: PublishClient; render: RenderForUpload; onProgress?: (p: SendProgress) => void }): Promise<CreatedPost[]> {
  const total = req.pageIndexes.length;
  const images = [];
  for (let i = 0; i < total; i++) {
    const index = req.pageIndexes[i]!;
    deps.onProgress?.({ step: "rendering", done: i, total });
    const { blob, ext } = await renderToFit(deps.render, index);
    deps.onProgress?.({ step: "uploading", done: i, total });
    images.push(await deps.client.upload(blob, `${req.project.id.slice(0, 8)}-page-${index + 1}.${ext}`));
  }
  deps.onProgress?.({ step: "posting", done: total, total });
  return deps.client.createPosts({ mode: req.mode, channels: req.channels.map((c) => ({ id: c.id, platform: c.platform })), caption: req.caption, images, ...(req.scheduledAt ? { scheduledAt: req.scheduledAt } : {}) });
}

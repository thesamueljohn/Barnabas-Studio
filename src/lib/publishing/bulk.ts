import { PublishClientError, type PublishClient } from "./client";
import { renderToFit, type RenderForUpload } from "./send";
import { MAX_CAPTION, MAX_IMAGES, type CreatedPost, type PostMode, type ChannelRef } from "./types";

/** Postiz Cloud allows about 30 API requests an hour (a self-hosted fork may allow more). Keep a little back for loading channels or the calendar. */
export const REQUESTS_PER_HOUR = 30;
export const usableRequests = (perHour: number = REQUESTS_PER_HOUR) => Math.max(2, perHour - 2);

/** Requests a bulk send needs: one upload per page plus one post per variation. */
export const requestBudget = (variations: number, pagesEach: number) => variations * (pagesEach + 1);
/** How many variations fit in one hour's budget. */
export const maxVariations = (pagesEach: number, perHour: number = REQUESTS_PER_HOUR) => Math.floor(usableRequests(perHour) / (pagesEach + 1));

export interface BulkSendItem {
  /** 1-based row number, shown to the user. */
  row: number;
  label: string;
  caption: string;
  scheduledAt?: string;
}

export interface BulkPlanInput {
  rows: readonly { row: number; label: string; caption: string }[];
  suffix: string;
  mode: PostMode;
  /** First post time (ms since epoch) and gap between posts, for "schedule". */
  startAt?: number;
  everyMinutes?: number;
}

/** Final caption: the row's own text, then the shared text (hashtags etc.) after a blank line. */
export function buildCaption(cell: string, suffix: string): string {
  return [cell.trim(), suffix.trim()].filter(Boolean).join("\n\n").slice(0, MAX_CAPTION);
}

export function planBulk(input: BulkPlanInput): BulkSendItem[] {
  const gap = Math.max(1, input.everyMinutes ?? 60) * 60_000;
  return input.rows.map((r, i) => ({
    row: r.row,
    label: r.label,
    caption: buildCaption(r.caption, input.suffix),
    ...(input.mode === "schedule" && input.startAt !== undefined ? { scheduledAt: new Date(input.startAt + i * gap).toISOString() } : {}),
  }));
}

export interface BulkOutcome {
  item: BulkSendItem;
  ok: boolean;
  postIds: string[];
  error?: string;
}

export interface BulkSendDeps {
  client: PublishClient;
  /** Render page `p` of the variation at `row`. */
  render: (row: number, page: number, format: "png" | "jpeg", quality: number) => Promise<Blob>;
  pagesEach: number;
  channels: ChannelRef[];
  mode: PostMode;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Send variations one after another. A failed variation is recorded and the rest continue, except when Postiz says
 * the hourly limit is reached (everything after would fail too) or the user cancels: those stop the run and the
 * remaining variations are reported as not sent. Uploads alone never publish anything.
 */
export async function sendBulk(items: readonly BulkSendItem[], deps: BulkSendDeps): Promise<{ outcomes: BulkOutcome[]; stopped: "rate-limit" | "cancelled" | null }> {
  if (deps.pagesEach > MAX_IMAGES) throw new PublishClientError("invalid", `A post can hold at most ${MAX_IMAGES} images.`);
  const outcomes: BulkOutcome[] = [];
  for (let n = 0; n < items.length; n++) {
    if (deps.signal?.aborted) return { outcomes, stopped: "cancelled" };
    deps.onProgress?.(n, items.length);
    const item = items[n]!;
    try {
      const images = [];
      for (let p = 0; p < deps.pagesEach; p++) {
        const render: RenderForUpload = (_i, format, quality) => deps.render(item.row, p, format, quality);
        const { blob, ext } = await renderToFit(render, p);
        images.push(await deps.client.upload(blob, `row-${item.row}-page-${p + 1}.${ext}`));
      }
      const posts: CreatedPost[] = await deps.client.createPosts({ mode: deps.mode, channels: deps.channels, caption: item.caption, images, ...(item.scheduledAt ? { scheduledAt: item.scheduledAt } : {}) });
      outcomes.push({ item, ok: true, postIds: posts.map((p) => p.postId) });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Sending failed.";
      outcomes.push({ item, ok: false, postIds: [], error: message });
      if (e instanceof PublishClientError && e.code === "rate-limit") return { outcomes, stopped: "rate-limit" };
    }
  }
  deps.onProgress?.(items.length, items.length);
  return { outcomes, stopped: null };
}

/** Shared by the browser client and the server routes. No secrets, no Postiz internals. */
export interface PublishChannel {
  id: string;
  name: string;
  /** Platform key, e.g. "instagram", "linkedin". */
  platform: string;
  profile?: string;
  picture?: string;
}

export interface UploadedImage {
  id: string;
  path: string;
}

export type PostMode = "draft" | "schedule";

export interface CreatePostInput {
  mode: PostMode;
  channelIds: string[];
  caption: string;
  images: UploadedImage[];
  /** ISO time in UTC. Required for "schedule". */
  scheduledAt?: string;
}

export interface CreatedPost {
  channelId: string;
  postId: string;
}

/** Platforms the Publishing Desk knows how to post an image to (each needs its own settings block). */
export const SUPPORTED_PLATFORMS = ["x", "linkedin", "linkedin-page", "facebook", "instagram", "threads", "bluesky", "mastodon", "telegram"] as const;
export const MAX_CAPTION = 5000;
export const MAX_IMAGES = 10;
export const MAX_CHANNELS = 10;
/** Serverless hosts cap request bodies (about 4.5 MB on Vercel), so images go up one at a time under this size. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

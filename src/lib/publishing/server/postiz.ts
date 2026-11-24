import { MAX_UPLOAD_BYTES, SUPPORTED_PLATFORMS, UPLOAD_TYPES, type CalendarPost, type CalendarState, type CreatePostInput, type CreatedPost, type PublishChannel, type UploadedImage } from "../types";

/** Errors with a message that is safe to show to the user (never contains the key). */
export class PublishError extends Error {
  constructor(
    readonly code: "config" | "auth" | "invalid" | "rate-limit" | "upstream" | "offline",
    message: string,
    readonly status = 502,
  ) {
    super(message);
    this.name = "PublishError";
  }
}

export interface PostizConfig {
  baseUrl: string;
  apiKey: string;
  fetch?: typeof fetch;
}

/** Reads the server-only environment. Returns null when the Publishing Desk isn't set up. */
export const DEFAULT_REQUESTS_PER_HOUR = 30;

/** Postiz Cloud allows about 30 API requests an hour; a self-hosted fork can allow more (POSTIZ_REQUESTS_PER_HOUR). */
export function requestsPerHour(env: Record<string, string | undefined>): number {
  const n = Number(env.POSTIZ_REQUESTS_PER_HOUR);
  return Number.isFinite(n) && n >= 5 ? Math.min(Math.floor(n), 100_000) : DEFAULT_REQUESTS_PER_HOUR;
}

export function readConfig(env: Record<string, string | undefined> = process.env): (PostizConfig & { passcode: string }) | null {
  const baseUrl = env.POSTIZ_API_URL?.trim().replace(/\/+$/, "");
  const apiKey = env.POSTIZ_API_KEY?.trim();
  const passcode = env.PUBLISH_TEAM_PASSCODE;
  if (!baseUrl || !apiKey || !passcode) return null;
  try {
    const u = new URL(baseUrl);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
  } catch {
    return null;
  }
  return { baseUrl, apiKey, passcode };
}

interface RawPost {
  id?: string;
  content?: string;
  publishDate?: string;
  state?: string;
  error?: string | null;
  releaseURL?: string;
  integration?: { id?: string; name?: string; providerIdentifier?: string };
}

interface RawIntegration {
  id?: string;
  name?: string;
  identifier?: string;
  picture?: string;
  profile?: string;
  disabled?: boolean;
}

/** Per-platform settings Postiz requires. Only platforms listed in SUPPORTED_PLATFORMS are posted to. */
export function settingsFor(platform: string, imageCount: number): Record<string, unknown> {
  switch (platform) {
    case "x":
      return { __type: "x", who_can_reply_post: "everyone", community: "" };
    case "linkedin":
    case "linkedin-page":
      return { __type: platform, post_as_images_carousel: imageCount > 1 };
    case "instagram":
      return { __type: "instagram", post_type: "post", is_trial_reel: false, collaborators: [] };
    default:
      return { __type: platform };
  }
}

export function createPostiz(config: PostizConfig) {
  const doFetch = config.fetch ?? fetch;

  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(`${config.baseUrl}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: config.apiKey }, cache: "no-store", redirect: "error" });
    } catch {
      throw new PublishError("offline", "Couldn't reach the Postiz server.");
    }
    if (res.ok) return res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) throw new PublishError("config", "Postiz rejected the API key. Ask whoever runs the Publishing Desk to check it.");
    if (res.status === 429) throw new PublishError("rate-limit", "Postiz allows about 30 requests an hour. Wait a while and try again.", 429);
    if (res.status === 400 || res.status === 422) {
      const body = (await res.json().catch(() => ({}))) as { message?: unknown };
      const detail = Array.isArray(body.message) ? body.message.join("; ") : typeof body.message === "string" ? body.message : "";
      throw new PublishError("invalid", `Postiz didn't accept the post${detail ? `: ${detail.slice(0, 300)}` : "."}`, 422);
    }
    throw new PublishError("upstream", `Postiz had a problem (HTTP ${res.status}).`);
  }

  return {
    async calendar(startIso: string, endIso: string): Promise<CalendarPost[]> {
      const raw = (await call(`/posts?startDate=${encodeURIComponent(startIso)}&endDate=${encodeURIComponent(endIso)}`)) as { posts?: RawPost[] };
      const states: CalendarState[] = ["QUEUE", "PUBLISHED", "ERROR", "DRAFT"];
      return (raw.posts ?? [])
        .filter((p) => p.id && p.publishDate && states.includes(p.state as CalendarState))
        .map((p) => ({
          id: p.id!,
          content: String(p.content ?? "").replace(/<[^>]*>/g, "").slice(0, 300),
          publishDate: p.publishDate!,
          state: p.state as CalendarState,
          ...(p.error ? { error: String(p.error).slice(0, 300) } : {}),
          ...(p.releaseURL && /^https:\/\//.test(p.releaseURL) ? { releaseURL: p.releaseURL } : {}),
          channel: { id: p.integration?.id ?? "", name: p.integration?.name ?? "Unknown channel", platform: p.integration?.providerIdentifier ?? "" },
        }));
    },

    async channels(): Promise<PublishChannel[]> {
      const raw = (await call("/integrations")) as unknown;
      if (!Array.isArray(raw)) return [];
      return (raw as RawIntegration[])
        .filter((c) => c.id && c.name && c.identifier && !c.disabled && (SUPPORTED_PLATFORMS as readonly string[]).includes(c.identifier))
        .map((c) => ({ id: c.id!, name: c.name!, platform: c.identifier!, ...(c.profile ? { profile: c.profile } : {}), ...(c.picture ? { picture: c.picture } : {}) }));
    },

    async upload(file: Blob, name: string): Promise<UploadedImage> {
      if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) throw new PublishError("invalid", "Only PNG, JPEG or WebP images can be sent.", 415);
      if (file.size > MAX_UPLOAD_BYTES) throw new PublishError("invalid", "That image is too large. Use JPEG or WebP, or a smaller size.", 413);
      const form = new FormData();
      form.append("file", file, name);
      const out = (await call("/upload", { method: "POST", body: form })) as { id?: string; path?: string };
      if (!out.id || !out.path) throw new PublishError("upstream", "Postiz accepted the image but returned no link for it.");
      return { id: out.id, path: out.path };
    },

    /** One Postiz request: the platform comes from the caller (it was read from the channel list) so no lookup is needed. */
    async createPost(input: CreatePostInput): Promise<CreatedPost[]> {
      if (input.channels.some((c) => !(SUPPORTED_PLATFORMS as readonly string[]).includes(c.platform))) throw new PublishError("invalid", "That channel's platform isn't supported by the Publishing Desk.", 422);
      const body = {
        type: input.mode,
        date: input.scheduledAt ?? new Date().toISOString(),
        shortLink: false,
        tags: [],
        posts: input.channels.map((c) => ({
          integration: { id: c.id },
          value: [{ content: input.caption, image: input.images.map((i) => ({ id: i.id, path: i.path })) }],
          settings: settingsFor(c.platform, input.images.length),
        })),
      };
      const out = (await call("/posts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })) as { postId?: string; integration?: string }[];
      return (Array.isArray(out) ? out : []).filter((o) => o.postId && o.integration).map((o) => ({ channelId: o.integration!, postId: o.postId! }));
    },
  };
}

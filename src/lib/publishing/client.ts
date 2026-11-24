import type { CalendarPost, CreatePostInput, CreatedPost, PublishChannel, UploadedImage } from "./types";

export class PublishClientError extends Error {
  constructor(
    readonly code: "config" | "auth" | "invalid" | "rate-limit" | "upstream" | "offline",
    message: string,
  ) {
    super(message);
    this.name = "PublishClientError";
  }
}

export interface SessionState {
  configured: boolean;
  signedIn: boolean;
  /** Postiz API budget per hour (30 on Postiz Cloud; configurable for a self-hosted fork). */
  requestsPerHour?: number;
}

/** The browser's only door to Postiz: our own /api/publish routes. The Postiz key never reaches this code. */
export class PublishClient {
  constructor(private readonly doFetch: typeof fetch = (...a) => fetch(...a)) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await this.doFetch(`/api/publish/${path}`, { ...init, credentials: "same-origin", cache: "no-store" });
    } catch {
      throw new PublishClientError("offline", "You're offline, or the Publishing Desk can't be reached. Nothing was sent.");
    }
    const body = (await res.json().catch(() => ({}))) as T & { error?: string; code?: PublishClientError["code"] };
    if (res.ok) return body;
    throw new PublishClientError(body.code ?? "upstream", body.error ?? `The Publishing Desk returned an error (HTTP ${res.status}).`);
  }

  session(): Promise<SessionState> {
    return this.call("session");
  }
  signIn(passcode: string): Promise<SessionState> {
    return this.call("session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode }) });
  }
  signOut(): Promise<void> {
    return this.call("session", { method: "DELETE" });
  }
  async channels(): Promise<PublishChannel[]> {
    return (await this.call<{ channels: PublishChannel[] }>("channels")).channels;
  }
  async calendar(startIso: string, endIso: string): Promise<CalendarPost[]> {
    return (await this.call<{ posts: CalendarPost[] }>(`calendar?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`)).posts;
  }
  async upload(blob: Blob, name: string): Promise<UploadedImage> {
    const form = new FormData();
    form.append("file", blob, name);
    return (await this.call<{ image: UploadedImage }>("upload", { method: "POST", body: form })).image;
  }
  async createPosts(input: CreatePostInput): Promise<CreatedPost[]> {
    return (await this.call<{ posts: CreatedPost[] }>("posts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) })).posts;
  }
}

let shared: PublishClient | null = null;
export const getPublishClient = () => (shared ??= new PublishClient());

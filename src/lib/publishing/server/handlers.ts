import { z } from "zod";
import { MAX_CAPTION, MAX_CHANNELS, MAX_IMAGES, SUPPORTED_PLATFORMS, type CreatePostInput } from "../types";
import { PublishError, createPostiz, readConfig, requestsPerHour, type PostizConfig } from "./postiz";
import { SESSION_COOKIE, SESSION_SECONDS, allowAttempt, safeEqual, signSession, verifySession } from "./session";

/**
 * Framework-free request handlers (Request in, Response out) so they can be unit-tested with a fake Postiz.
 * The Next route files are thin wrappers. Nothing here ever puts the API key in a response.
 */
export interface HandlerDeps {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  now?: () => number;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const fail = (e: unknown) => {
  if (e instanceof PublishError) return json({ error: e.message, code: e.code }, e.status);
  return json({ error: "Something went wrong on the server.", code: "upstream" }, 500);
};
const NOT_SET_UP = () => json({ error: "The Publishing Desk isn't set up on this server yet.", code: "config" }, 503);

function cookieOf(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}
const setCookie = (value: string, maxAge: number, secure: boolean) => `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/api/publish; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
const isSecure = (req: Request) => new URL(req.url).protocol === "https:";

/** Reject cross-site requests that change state (SameSite=Strict already covers cookies; this is a second layer). */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(req.url).origin;
}

async function authorised(req: Request, deps: HandlerDeps): Promise<{ ok: false; error: Response } | { ok: true; postiz: ReturnType<typeof createPostiz> }> {
  const config = readConfig(deps.env);
  if (!config) return { ok: false, error: NOT_SET_UP() };
  const ok = await verifySession(cookieOf(req, SESSION_COOKIE), config.passcode, config.apiKey, deps.now?.());
  if (!ok) return { ok: false, error: json({ error: "Enter the team passcode to use the Publishing Desk.", code: "auth" }, 401) };
  const postiz = createPostiz({ ...(config as PostizConfig), fetch: deps.fetch });
  return { ok: true, postiz };
}

export async function sessionStatus(req: Request, deps: HandlerDeps = {}): Promise<Response> {
  const config = readConfig(deps.env);
  if (!config) return json({ configured: false, signedIn: false });
  return json({ configured: true, requestsPerHour: requestsPerHour(deps.env ?? process.env), signedIn: await verifySession(cookieOf(req, SESSION_COOKIE), config.passcode, config.apiKey, deps.now?.()) });
}

export async function signIn(req: Request, deps: HandlerDeps = {}): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "Blocked.", code: "auth" }, 403);
  const config = readConfig(deps.env);
  if (!config) return NOT_SET_UP();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowAttempt(ip, deps.now?.())) return json({ error: "Too many wrong passcodes. Wait a few minutes and try again.", code: "rate-limit" }, 429);
  const body = (await req.json().catch(() => null)) as { passcode?: unknown } | null;
  if (typeof body?.passcode !== "string" || !safeEqual(body.passcode, config.passcode)) return json({ error: "That passcode isn't right.", code: "auth" }, 401);
  const token = await signSession(config.passcode, config.apiKey, deps.now?.());
  return json({ configured: true, requestsPerHour: requestsPerHour(deps.env ?? process.env), signedIn: true }, 200, { "set-cookie": setCookie(token, SESSION_SECONDS, isSecure(req)) });
}

export async function signOut(req: Request): Promise<Response> {
  return json({ signedIn: false }, 200, { "set-cookie": setCookie("", 0, isSecure(req)) });
}

export async function listChannels(req: Request, deps: HandlerDeps = {}): Promise<Response> {
  const a = await authorised(req, deps);
  if (!a.ok) return a.error;
  try {
    return json({ channels: await a.postiz.channels() });
  } catch (e) {
    return fail(e);
  }
}

export async function uploadImage(req: Request, deps: HandlerDeps = {}): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "Blocked.", code: "auth" }, 403);
  const a = await authorised(req, deps);
  if (!a.ok) return a.error;
  try {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof Blob)) throw new PublishError("invalid", "No image was sent.", 400);
    return json({ image: await a.postiz.upload(file, (file as File).name || "design.png") });
  } catch (e) {
    return fail(e);
  }
}

const PostBody = z
  .object({
    mode: z.enum(["draft", "schedule"]),
    channels: z.array(z.object({ id: z.string().min(1).max(100), platform: z.enum(SUPPORTED_PLATFORMS) })).min(1).max(MAX_CHANNELS),
    caption: z.string().max(MAX_CAPTION),
    images: z.array(z.object({ id: z.string().min(1).max(200), path: z.url().max(2000) })).max(MAX_IMAGES),
    scheduledAt: z.iso.datetime().optional(),
  })
  .refine((b) => b.caption.trim().length > 0 || b.images.length > 0, { message: "Add a caption or at least one image." })
  .refine((b) => b.mode === "draft" || !!b.scheduledAt, { message: "Pick a date and time to schedule." });

export async function createPosts(req: Request, deps: HandlerDeps = {}): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "Blocked.", code: "auth" }, 403);
  const a = await authorised(req, deps);
  if (!a.ok) return a.error;
  try {
    const parsed = PostBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new PublishError("invalid", parsed.error.issues[0]?.message ?? "That post isn't valid.", 400);
    const input = parsed.data as CreatePostInput;
    if (input.mode === "schedule" && Date.parse(input.scheduledAt!) < (deps.now?.() ?? Date.now()) - 60_000) throw new PublishError("invalid", "That time is in the past.", 400);
    return json({ posts: await a.postiz.createPost(input) });
  } catch (e) {
    return fail(e);
  }
}

/** Posts Postiz holds between two dates (one Postiz request). The range is capped so a typo can't pull years of posts. */
export async function listCalendar(req: Request, deps: HandlerDeps = {}): Promise<Response> {
  const a = await authorised(req, deps);
  if (!a.ok) return a.error;
  try {
    const q = new URL(req.url).searchParams;
    const start = Date.parse(q.get("start") ?? "");
    const end = Date.parse(q.get("end") ?? "");
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start || end - start > 62 * 86_400_000) throw new PublishError("invalid", "Choose a date range of up to two months.", 400);
    return json({ posts: await a.postiz.calendar(new Date(start).toISOString(), new Date(end).toISOString()) });
  } catch (e) {
    return fail(e);
  }
}

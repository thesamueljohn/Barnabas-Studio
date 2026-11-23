import { describe, expect, it, vi } from "vitest";
import type { AuthRepository } from "@/lib/persistence/repository";
import { DEFAULT_STORAGE_SETTINGS, sanitizeStorageSettings } from "@/lib/storage/settings";
import { DRIVE_FOLDER_NAME, GoogleDriveProvider, type DriveAuth } from "@/lib/storage/google/drive";
import { DRIVE_SCOPE, OAUTH_SESSION_KEY, beginAuth, completeAuth, refreshTokens } from "@/lib/storage/google/oauth";
import { codeChallenge } from "@/lib/storage/google/pkce";
import { ProviderError } from "@/lib/storage/provider";

const config = { clientId: "123-abc.apps.googleusercontent.com", redirectUri: "http://localhost:3000/auth/google/callback" };

const memStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};
const memAuth = (initial?: DriveAuth): AuthRepository & { data: Map<string, unknown> } => {
  const data = new Map<string, unknown>(initial ? [["google-drive", initial]] : []);
  return { data, get: async (id) => data.get(id) ?? null, put: async (id, v) => void data.set(id, v), remove: async (id) => void data.delete(id) };
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("PKCE and the authorization request", () => {
  it("matches the RFC 7636 S256 test vector", async () => {
    expect(await codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("asks only for drive.file, with PKCE and a state, and stores the verifier for this tab only", async () => {
    const storage = memStorage();
    const url = new URL(await beginAuth(config, storage, 1000));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const p = url.searchParams;
    expect(p.get("scope")).toBe(DRIVE_SCOPE);
    expect(p.get("scope")).not.toMatch(/auth\/drive($|\s)/);
    expect(p.get("response_type")).toBe("code");
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("client_id")).toBe(config.clientId);
    expect(p.get("redirect_uri")).toBe(config.redirectUri);
    expect(p.has("client_secret")).toBe(false);
    const saved = JSON.parse(storage.m.get(OAUTH_SESSION_KEY)!);
    expect(saved.state).toBe(p.get("state"));
    expect(await codeChallenge(saved.verifier)).toBe(p.get("code_challenge"));
    expect(url.toString()).not.toContain(saved.verifier);
  });
});

describe("finishing sign-in", () => {
  async function started() {
    const storage = memStorage();
    const url = new URL(await beginAuth(config, storage, 1000));
    return { storage, state: url.searchParams.get("state")!, verifier: JSON.parse(storage.m.get(OAUTH_SESSION_KEY)!).verifier as string };
  }

  it("exchanges the code with the verifier and no client secret, and the state is single-use", async () => {
    const { storage, state, verifier } = await started();
    const fetchFn = vi.fn(async () => json({ access_token: "AT", refresh_token: "RT", expires_in: 3600, scope: DRIVE_SCOPE }));
    const tokens = await completeAuth(`?code=abc&state=${state}`, config, storage, fetchFn as unknown as typeof fetch, 2000);
    expect(tokens).toEqual({ accessToken: "AT", refreshToken: "RT", expiresAt: 2000 + 3_600_000, scope: DRIVE_SCOPE });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = init.body as URLSearchParams;
    expect(body.get("code")).toBe("abc");
    expect(body.get("code_verifier")).toBe(verifier);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.has("client_secret")).toBe(false);
    // replay is rejected
    await expect(completeAuth(`?code=abc&state=${state}`, config, storage, fetchFn as unknown as typeof fetch, 2100)).rejects.toThrow(/didn't match/);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("rejects a forged state, an expired attempt, a denial, and a missing code, without calling Google", async () => {
    const fetchFn = vi.fn();
    const f = fetchFn as unknown as typeof fetch;
    let s = await started();
    await expect(completeAuth("?code=abc&state=forged", config, s.storage, f, 2000)).rejects.toThrow(/didn't match/);
    s = await started();
    await expect(completeAuth(`?code=abc&state=${s.state}`, config, s.storage, f, 1000 + 11 * 60_000)).rejects.toThrow(/too long/);
    s = await started();
    await expect(completeAuth(`?error=access_denied&state=${s.state}`, config, s.storage, f, 2000)).rejects.toThrow(/declined/);
    s = await started();
    await expect(completeAuth(`?state=${s.state}`, config, s.storage, f, 2000)).rejects.toThrow(/code/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refuses a connection that didn't grant drive.file, and explains the client-secret case", async () => {
    let s = await started();
    const noScope = vi.fn(async () => json({ access_token: "AT", expires_in: 3600, scope: "openid" })) as unknown as typeof fetch;
    await expect(completeAuth(`?code=c&state=${s.state}`, config, s.storage, noScope, 2000)).rejects.toThrow(/wasn't granted/);
    s = await started();
    const secret = vi.fn(async () => json({ error: "invalid_request", error_description: "client_secret is missing." }, 400)) as unknown as typeof fetch;
    const e = await completeAuth(`?code=c&state=${s.state}`, config, s.storage, secret, 2000).catch((x: ProviderError) => x);
    expect((e as ProviderError).code).toBe("config");
    expect((e as ProviderError).message).toMatch(/client secret/i);
  });

  it("uses the user's own token server when configured, and reports being offline", async () => {
    const { storage, state } = await started();
    const fetchFn = vi.fn(async () => json({ access_token: "AT", expires_in: 60, scope: DRIVE_SCOPE }));
    await completeAuth(`?code=c&state=${state}`, { ...config, tokenUrl: "https://tokens.example.com/exchange" }, storage, fetchFn as unknown as typeof fetch, 2000);
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toBe("https://tokens.example.com/exchange");
    const s = await started();
    const off = (async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    await expect(completeAuth(`?code=c&state=${s.state}`, config, s.storage, off, 2000)).rejects.toMatchObject({ code: "offline" });
  });

  it("refresh keeps the refresh token Google doesn't resend", async () => {
    const f = vi.fn(async () => json({ access_token: "AT2", expires_in: 3600, scope: DRIVE_SCOPE })) as unknown as typeof fetch;
    expect(await refreshTokens(config, "RT", f, 0)).toMatchObject({ accessToken: "AT2", refreshToken: "RT" });
  });
});

/** A small fake of the parts of the Drive REST API we use. */
function fakeDrive(opts: { token?: string } = {}) {
  const files = new Map<string, { id: string; name: string; version: number; text: string; trashed?: boolean; parents?: string[]; mimeType?: string }>();
  const log: string[] = [];
  const state = { offline: false, status: 0, rejectFirstAuth: false, nextId: 1 };
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    log.push(`${init?.method ?? "GET"} ${url.pathname}${url.search.slice(0, 40)}`);
    if (state.offline) throw new TypeError("Failed to fetch");
    if (url.hostname === "oauth2.googleapis.com") return json({ access_token: "REFRESHED", expires_in: 3600, scope: DRIVE_SCOPE });
    if (state.rejectFirstAuth && auth !== "Bearer REFRESHED") return json({ error: { message: "Invalid Credentials" } }, 401);
    if (state.status) return json({ error: { message: "boom", errors: [{ reason: state.status === 429 ? "rateLimitExceeded" : "x" }] } }, state.status);
    const view = (f: NonNullable<ReturnType<typeof files.get>>) => ({ id: f.id, name: f.name, version: String(f.version), modifiedTime: "2026-01-01T00:00:00Z", size: String(f.text.length), trashed: !!f.trashed });
    const path = url.pathname;
    if (path.endsWith("/about")) return json({ user: { emailAddress: "me@example.com" } });
    if (init?.method === "POST" && path === "/drive/v3/files") {
      const body = JSON.parse(String(init.body));
      const id = `f${state.nextId++}`;
      files.set(id, { id, name: body.name, version: 1, text: "", mimeType: body.mimeType });
      return json({ id });
    }
    if (path === "/upload/drive/v3/files" || path.startsWith("/upload/drive/v3/files/")) {
      const text = await (init!.body as Blob).text();
      const meta = JSON.parse(text.split("\r\n\r\n")[1]!.split("\r\n--")[0]!);
      const content = text.split("\r\n\r\n").slice(2).join("\r\n\r\n").replace(/\r\n--tbcs\w+--$/, "");
      const existingId = path.split("/")[5];
      if (existingId) {
        const f = files.get(existingId);
        if (!f) return json({ error: { message: "not found" } }, 404);
        Object.assign(f, { name: meta.name, text: content, version: f.version + 1 });
        return json(view(f));
      }
      const id = `f${state.nextId++}`;
      files.set(id, { id, name: meta.name, version: 1, text: content, parents: meta.parents });
      return json(view(files.get(id)!));
    }
    if (path === "/drive/v3/files" && !init?.method) {
      const qv = url.searchParams.get("q") ?? "";
      if (qv.startsWith("mimeType='application/vnd.google-apps.folder' and name=")) return json({ files: [...files.values()].filter((f) => f.mimeType?.includes("folder") && !f.trashed).map((f) => ({ id: f.id })) });
      return json({ files: [...files.values()].filter((f) => !f.mimeType && !f.trashed).map(view) });
    }
    const id = path.split("/")[4];
    const f = id ? files.get(id) : undefined;
    if (!f) return json({ error: { message: "File not found" } }, 404);
    if (init?.method === "DELETE") return (files.delete(f.id), new Response(null, { status: 204 }));
    if (url.searchParams.get("alt") === "media") return new Response(f.text);
    return json(view(f));
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, mock: fetchFn, files, log, state, opts };
}

function driveProvider(authData: DriveAuth | undefined = { accessToken: "AT", refreshToken: "RT", expiresAt: 10_000_000, scope: DRIVE_SCOPE }, drive = fakeDrive()) {
  const auth = memAuth(authData);
  const redirect = vi.fn();
  const provider = new GoogleDriveProvider({ auth, fetch: drive.fetchFn, config: () => config, storage: memStorage(), redirect, now: () => 1_000_000 });
  return { provider, auth, drive, redirect };
}

describe("GoogleDriveProvider", () => {
  it("does not pretend to be connected without configuration or credentials", async () => {
    const noConfig = new GoogleDriveProvider({ auth: memAuth(), fetch: fakeDrive().fetchFn, config: () => null, storage: memStorage(), redirect: vi.fn() });
    expect((await noConfig.connection()).status).toBe("unconfigured");
    await expect(noConfig.connect()).rejects.toMatchObject({ code: "config" });
    const t = driveProvider(undefined);
    t.auth.data.clear();
    expect((await t.provider.connection()).status).toBe("disconnected");
    await expect(t.provider.list()).rejects.toMatchObject({ code: "auth" });
  });

  it("connect() redirects to Google with PKCE", async () => {
    const t = driveProvider();
    await t.provider.connect();
    expect(t.redirect).toHaveBeenCalledOnce();
    expect(String(t.redirect.mock.calls[0]![0])).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  });

  it("creates its own folder, uploads, lists, reads metadata and downloads", async () => {
    const t = driveProvider();
    const saved = await t.provider.save({ name: "A.tbcs", blob: new Blob(["hello zip"]) });
    expect(saved).toMatchObject({ name: "A.tbcs", revision: "1" });
    expect([...t.drive.files.values()].some((f) => f.name === DRIVE_FOLDER_NAME)).toBe(true);
    expect((t.auth.data.get("google-drive") as DriveAuth).folderId).toBeTruthy();
    expect((await t.provider.list()).map((f) => f.name)).toEqual(["A.tbcs"]);
    expect((await t.provider.metadata(saved.remoteId))?.revision).toBe("1");
    expect(await (await t.provider.open(saved.remoteId)).text()).toBe("hello zip");
    const updated = await t.provider.save({ name: "A.tbcs", blob: new Blob(["v2"]), remoteId: saved.remoteId });
    expect(updated.revision).toBe("2");
    expect(await (await t.provider.open(saved.remoteId)).text()).toBe("v2");
    await t.provider.remove(saved.remoteId);
    expect(await t.provider.metadata(saved.remoteId)).toBeNull();
    await t.provider.remove(saved.remoteId); // already gone: fine
  });

  it("only uses authorised requests to googleapis hosts, without credentials or referrer", async () => {
    const t = driveProvider();
    await t.provider.save({ name: "A.tbcs", blob: new Blob(["x"]) });
    for (const [url, init] of t.drive.mock.mock.calls as unknown as [string, RequestInit][]) {
      expect(new URL(url).hostname).toBe("www.googleapis.com");
      expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer AT");
    }
  });

  it("treats trashed files as gone", async () => {
    const t = driveProvider();
    const f = await t.provider.save({ name: "A.tbcs", blob: new Blob(["x"]) });
    t.drive.files.get(f.remoteId)!.trashed = true;
    expect(await t.provider.metadata(f.remoteId)).toBeNull();
    expect(await t.provider.list()).toEqual([]);
  });

  it("refreshes an expired token silently, and once on a 401", async () => {
    const t = driveProvider({ accessToken: "OLD", refreshToken: "RT", expiresAt: 1_000_100, scope: DRIVE_SCOPE });
    await t.provider.list();
    expect((t.auth.data.get("google-drive") as DriveAuth).accessToken).toBe("REFRESHED");
    const u = driveProvider(undefined, Object.assign(fakeDrive(), {}));
    u.drive.state.rejectFirstAuth = true;
    await u.provider.list(); // 401 → refresh → retry succeeds
    expect(u.drive.log.filter((l) => l.startsWith("POST /token"))).toHaveLength(1); // refreshed exactly once
    expect((u.auth.data.get("google-drive") as DriveAuth).accessToken).toBe("REFRESHED");
  });

  it("reports an expired sign-in without a refresh token as needing a reconnect", async () => {
    const t = driveProvider({ accessToken: "OLD", expiresAt: 1_000_100, scope: DRIVE_SCOPE });
    expect((await t.provider.connection()).status).toBe("expired");
    await expect(t.provider.list()).rejects.toMatchObject({ code: "auth" });
  });

  it("maps failures to retryable and non-retryable errors", async () => {
    const t = driveProvider();
    t.drive.state.offline = true;
    await expect(t.provider.list()).rejects.toMatchObject({ code: "offline", retryable: true });
    t.drive.state.offline = false;
    t.drive.state.status = 429;
    await expect(t.provider.list()).rejects.toMatchObject({ code: "rate-limit", retryable: true });
    t.drive.state.status = 503;
    await expect(t.provider.list()).rejects.toMatchObject({ code: "server", retryable: true });
    t.drive.state.status = 403;
    await expect(t.provider.list()).rejects.toMatchObject({ code: "auth", retryable: false });
  });

  it("disconnect removes local credentials even if revoking fails", async () => {
    const t = driveProvider();
    t.drive.state.offline = true;
    await t.provider.disconnect();
    expect(t.auth.data.has("google-drive")).toBe(false);
  });
});

describe("storage settings", () => {
  it("sanitises untrusted values", () => {
    expect(sanitizeStorageSettings(null)).toEqual(DEFAULT_STORAGE_SETTINGS);
    expect(sanitizeStorageSettings({ defaultLocation: "drive-backup", googleClientId: "123.apps.googleusercontent.com", googleTokenUrl: "https://t.example.com/x" })).toEqual({ defaultLocation: "drive-backup", googleClientId: "123.apps.googleusercontent.com", googleTokenUrl: "https://t.example.com/x" });
    expect(sanitizeStorageSettings({ defaultLocation: "evil", googleClientId: "not a client id", googleTokenUrl: "http://insecure.example.com" })).toEqual(DEFAULT_STORAGE_SETTINGS);
  });
});

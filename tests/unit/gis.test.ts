import { describe, expect, it, vi } from "vitest";
import type { AuthRepository } from "@/lib/persistence/repository";
import { GoogleDriveProvider, type DriveAuth } from "@/lib/storage/google/drive";
import { requestGisToken, type GisGlobal } from "@/lib/storage/google/gis";
import { DRIVE_SCOPE, type Tokens } from "@/lib/storage/google/oauth";

type Cfg = Parameters<NonNullable<NonNullable<GisGlobal["accounts"]>["oauth2"]>["initTokenClient"]>[0];

/** A stand-in for Google's script: it answers the way the real token client does. Nothing reaches Google. */
function fakeGoogle(reply: (cfg: Cfg, overrides: unknown) => void) {
  const seen: { cfg?: Cfg; overrides?: unknown } = {};
  const google: GisGlobal = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({
          requestAccessToken: (overrides) => {
            seen.cfg = cfg;
            seen.overrides = overrides;
            reply(cfg, overrides);
          },
        }),
      },
    },
  };
  return { google, seen };
}
const deps = (g: GisGlobal) => ({ load: async () => undefined, google: () => g, now: () => 1_000_000 });
const config = { clientId: "123-abc.apps.googleusercontent.com" };

describe("Google Identity Services token flow", () => {
  it("asks only for drive.file with the shared client ID and returns an hour-long token", async () => {
    const { google, seen } = fakeGoogle((cfg) => cfg.callback({ access_token: "AT", expires_in: 3599, scope: DRIVE_SCOPE }));
    const t = await requestGisToken(config, "me@example.com", deps(google));
    expect(t).toEqual({ accessToken: "AT", expiresAt: 1_000_000 + 3599_000, scope: DRIVE_SCOPE });
    expect(t.refreshToken).toBeUndefined();
    expect(seen.cfg?.client_id).toBe(config.clientId);
    expect(seen.cfg?.scope).toBe(DRIVE_SCOPE);
    expect(seen.overrides).toMatchObject({ login_hint: "me@example.com" });
    expect(JSON.stringify(seen.cfg)).not.toMatch(/secret/i);
  });

  it("rejects a declined, scope-less, closed or blocked sign-in", async () => {
    const declined = fakeGoogle((c) => c.callback({ error: "access_denied" }));
    await expect(requestGisToken(config, undefined, deps(declined.google))).rejects.toThrow(/declined/);
    const narrow = fakeGoogle((c) => c.callback({ access_token: "AT", expires_in: 3600, scope: "profile" }));
    await expect(requestGisToken(config, undefined, deps(narrow.google))).rejects.toThrow(/wasn't granted/);
    const closed = fakeGoogle((c) => c.error_callback?.({ type: "popup_closed" }));
    await expect(requestGisToken(config, undefined, deps(closed.google))).rejects.toThrow(/closed/);
    const blocked = fakeGoogle((c) => c.error_callback?.({ type: "popup_failed_to_open" }));
    await expect(requestGisToken(config, undefined, deps(blocked.google))).rejects.toThrow(/pop-ups/);
  });

  it("reports being offline when Google's script can't load", async () => {
    await expect(requestGisToken(config, undefined, { load: async () => { throw Object.assign(new Error("x"), { code: "offline" }); } })).rejects.toMatchObject({ code: "offline" });
    await expect(requestGisToken(config, undefined, { load: async () => undefined, google: () => undefined })).rejects.toMatchObject({ code: "offline" });
  });
});

const memAuth = (initial?: DriveAuth): AuthRepository & { data: Map<string, unknown> } => {
  const data = new Map<string, unknown>(initial ? [["google-drive", initial]] : []);
  return { data, get: async (id) => data.get(id) ?? null, put: async (id, v) => void data.set(id, v), remove: async (id) => void data.delete(id) };
};

describe("GoogleDriveProvider with the pop-up (shared client ID) flow", () => {
  const aboutFetch = (() => vi.fn(async () => new Response(JSON.stringify({ user: { emailAddress: "me@example.com" } }), { status: 200, headers: { "Content-Type": "application/json" } })))();
  const make = (auth: ReturnType<typeof memAuth>, requestToken: (c: { clientId: string }, hint?: string) => Promise<Tokens>, tokenUrl?: string) => {
    const redirect = vi.fn();
    const provider = new GoogleDriveProvider({ auth, fetch: aboutFetch as unknown as typeof fetch, config: () => ({ clientId: config.clientId, redirectUri: "http://x/cb", tokenUrl }), storage: { setItem: vi.fn(), getItem: () => null, removeItem: vi.fn() }, redirect, requestToken, now: () => 1_000_000 });
    return { provider, redirect };
  };
  const fresh: Tokens = { accessToken: "AT", expiresAt: 1_000_000 + 3_600_000, scope: DRIVE_SCOPE };

  it("connect() uses the pop-up (no redirect), saves the token and the account name", async () => {
    const auth = memAuth();
    const requestToken = vi.fn(async () => fresh);
    const { provider, redirect } = make(auth, requestToken);
    await provider.connect();
    expect(redirect).not.toHaveBeenCalled();
    expect(requestToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: config.clientId }), undefined);
    expect(await provider.connection()).toMatchObject({ status: "connected", account: "me@example.com" });
  });

  it("a declined pop-up connects nothing", async () => {
    const auth = memAuth();
    const { provider } = make(auth, async () => { throw new Error("declined"); });
    await expect(provider.connect()).rejects.toThrow("declined");
    expect((await provider.connection()).status).toBe("disconnected");
  });

  it("after the hour it asks to reconnect (not an error), then keeps the folder and account", async () => {
    const auth = memAuth({ ...fresh, expiresAt: 1_000_000 - 1, account: "me@example.com", folderId: "FOLDER" });
    const requestToken = vi.fn(async () => fresh);
    const { provider } = make(auth, requestToken);
    const state = await provider.connection();
    expect(state).toMatchObject({ status: "expired" });
    expect((state as { reason: string }).reason).toMatch(/about an hour/);
    await provider.connect();
    expect(requestToken).toHaveBeenCalledWith(expect.anything(), "me@example.com"); // account hint, so Google skips the chooser
    expect(await provider.connection()).toMatchObject({ status: "connected" });
    expect((auth.data.get("google-drive") as DriveAuth).folderId).toBe("FOLDER");
  });

  it("a configured token-exchange URL switches back to the redirect (PKCE) flow", async () => {
    const requestToken = vi.fn(async () => fresh);
    const { provider, redirect } = make(memAuth(), requestToken, "https://tokens.example.com/x");
    await provider.connect();
    expect(requestToken).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledOnce();
  });
});

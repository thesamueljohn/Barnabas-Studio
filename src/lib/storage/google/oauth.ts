import { ProviderError } from "../provider";
import { codeChallenge, randomToken } from "./pkce";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
/** The only permission requested: files this app creates or the user explicitly opens with it. Never the whole Drive. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const OAUTH_SESSION_KEY = "tbcs.oauth";
const MAX_AGE_MS = 10 * 60_000;

export interface OAuthConfig {
  clientId: string;
  redirectUri: string;
  /** Overrides Google's token endpoint with the user's own exchange server (which can hold a client secret). */
  tokenUrl?: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope: string;
}

interface Pending {
  state: string;
  verifier: string;
  redirectUri: string;
  startedAt: number;
}

/** Authorization-code flow with PKCE: nothing secret is ever in this app. Returns the URL to send the user to. */
export async function beginAuth(config: OAuthConfig, storage: Pick<Storage, "setItem">, now = Date.now()): Promise<string> {
  const verifier = randomToken(48);
  const state = randomToken(24);
  const pending: Pending = { state, verifier, redirectUri: config.redirectUri, startedAt: now };
  storage.setItem(OAUTH_SESSION_KEY, JSON.stringify(pending));
  const q = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPE,
    state,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: "S256",
    access_type: "offline", // asks for a refresh token so the connection survives the hour-long access token
    include_granted_scopes: "true",
    prompt: "consent",
  });
  return `${GOOGLE_AUTH_URL}?${q}`;
}

async function tokenRequest(config: Pick<OAuthConfig, "clientId" | "tokenUrl">, body: Record<string, string>, fetchFn: typeof fetch, now: number): Promise<Tokens> {
  let res: Response;
  try {
    res = await fetchFn(config.tokenUrl || GOOGLE_TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: config.clientId, ...body }), credentials: "omit", referrerPolicy: "no-referrer" });
  } catch {
    throw new ProviderError("offline", "Couldn't reach Google to sign in. Check your connection.");
  }
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    const why = json.error_description || json.error || `HTTP ${res.status}`;
    // Google answers "client_secret is missing" for Web-application clients that need one; say what to do about it.
    if (/client_secret/i.test(why)) throw new ProviderError("config", "Google requires a client secret for this kind of OAuth client. Create a “Desktop app” client, or set up a token-exchange server (see Settings → Storage).");
    throw new ProviderError(json.error === "invalid_grant" ? "auth" : "invalid", `Google sign-in failed: ${why}`);
  }
  const scope = json.scope ?? "";
  if (scope && !scope.split(" ").includes(DRIVE_SCOPE)) throw new ProviderError("auth", "Google Drive access wasn't granted, so nothing was connected.");
  return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: now + (json.expires_in ?? 3600) * 1000, scope };
}

/** Finish the redirect: checks the saved `state` (CSRF), then trades the code (with the PKCE verifier) for tokens. */
export async function completeAuth(search: string, config: Omit<OAuthConfig, "redirectUri">, storage: Pick<Storage, "getItem" | "removeItem">, fetchFn: typeof fetch, now = Date.now()): Promise<Tokens> {
  const params = new URLSearchParams(search);
  const raw = storage.getItem(OAUTH_SESSION_KEY);
  storage.removeItem(OAUTH_SESSION_KEY); // single use
  let pending: Pending | null = null;
  try {
    pending = raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    pending = null;
  }
  if (params.get("error")) throw new ProviderError("auth", params.get("error") === "access_denied" ? "You declined access, so Google Drive wasn't connected." : `Google returned an error: ${params.get("error")}`);
  if (!pending || !params.get("state") || params.get("state") !== pending.state) throw new ProviderError("auth", "This sign-in response didn't match the request that was started (or it was already used), so it was ignored. Try connecting again.");
  if (now - pending.startedAt > MAX_AGE_MS) throw new ProviderError("auth", "That sign-in took too long. Try connecting again.");
  const code = params.get("code");
  if (!code) throw new ProviderError("auth", "Google didn't return a sign-in code.");
  return tokenRequest(config, { grant_type: "authorization_code", code, code_verifier: pending.verifier, redirect_uri: pending.redirectUri }, fetchFn, now);
}

export async function refreshTokens(config: Pick<OAuthConfig, "clientId" | "tokenUrl">, refreshToken: string, fetchFn: typeof fetch, now = Date.now()): Promise<Tokens> {
  const t = await tokenRequest(config, { grant_type: "refresh_token", refresh_token: refreshToken }, fetchFn, now);
  return { ...t, refreshToken: t.refreshToken ?? refreshToken };
}

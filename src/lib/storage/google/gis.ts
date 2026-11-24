import { ProviderError } from "../provider";
import { DRIVE_SCOPE, type Tokens } from "./oauth";

/**
 * Google Identity Services "token model": a Google pop-up hands this app a short-lived (about an hour) access
 * token for the `drive.file` scope. Unlike the authorization-code flow it needs no client secret and no server,
 * which is what lets one shared, public client ID serve every user (like draw.io). There is no refresh token:
 * when the hour is up the user clicks Reconnect and the pop-up confirms again, usually with no extra prompts.
 *
 * Google's script is loaded only when the user clicks Connect/Reconnect (never at startup, never cached by the
 * service worker), and only while online.
 */
export const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 15_000;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}
interface GisError {
  type?: "popup_closed" | "popup_failed_to_open" | "unknown" | string;
  message?: string;
}
interface GisTokenClient {
  requestAccessToken: (overrides?: { prompt?: string; login_hint?: string }) => void;
}
export interface GisGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: { client_id: string; scope: string; prompt?: string; callback: (r: GisTokenResponse) => void; error_callback?: (e: GisError) => void }) => GisTokenClient;
    };
  };
}

export interface GisDeps {
  /** Make sure Google's script is present. Defaults to injecting a <script> tag. */
  load?: () => Promise<void>;
  /** Where the loaded script put its API. Defaults to `window.google`. */
  google?: () => GisGlobal | undefined;
  now?: () => number;
}

let loading: Promise<void> | null = null;

export function loadGisScript(): Promise<void> {
  if (typeof document === "undefined") return Promise.reject(new ProviderError("config", "Google sign-in is only available in the browser."));
  if ((window as unknown as { google?: GisGlobal }).google?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const fail = () => {
      loading = null;
      reject(new ProviderError("offline", "Couldn't reach Google to sign in. Check your connection and try again."));
    };
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => {
      script.remove();
      fail();
    }, LOAD_TIMEOUT_MS);
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      fail();
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Ask Google for an access token. Must be called from a click (browsers block pop-ups otherwise).
 * `loginHint` (the connected account's address) lets Google skip the account chooser when reconnecting.
 */
export async function requestGisToken(config: { clientId: string }, loginHint: string | undefined, deps: GisDeps = {}): Promise<Tokens> {
  await (deps.load ?? loadGisScript)();
  const oauth2 = (deps.google ?? (() => (window as unknown as { google?: GisGlobal }).google))()?.accounts?.oauth2;
  if (!oauth2) throw new ProviderError("offline", "Google's sign-in couldn't be loaded. Check your connection and try again.");
  const clock = deps.now ?? Date.now;
  return new Promise<Tokens>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: config.clientId,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new ProviderError("auth", r.error === "access_denied" ? "You declined access, so Google Drive wasn't connected." : `Google sign-in failed: ${r.error_description || r.error || "no access token"}`));
          return;
        }
        const scope = r.scope ?? "";
        if (!scope.split(" ").includes(DRIVE_SCOPE)) {
          reject(new ProviderError("auth", "Google Drive access wasn't granted, so nothing was connected."));
          return;
        }
        resolve({ accessToken: r.access_token, expiresAt: clock() + (Number(r.expires_in) || 3600) * 1000, scope });
      },
      error_callback: (e) => {
        if (e.type === "popup_closed") reject(new ProviderError("auth", "The Google sign-in window was closed before it finished."));
        else if (e.type === "popup_failed_to_open") reject(new ProviderError("auth", "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again."));
        else reject(new ProviderError("auth", `Google sign-in failed${e.message ? `: ${e.message}` : "."}`));
      },
    });
    client.requestAccessToken(loginHint ? { prompt: "", login_hint: loginHint } : { prompt: "" });
  });
}

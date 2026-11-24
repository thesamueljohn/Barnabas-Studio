import type { AuthRepository } from "@/lib/persistence/repository";
import { ProviderError, type ConnectionState, type RemoteFile, type StorageProvider } from "../provider";
import { GOOGLE_REVOKE_URL, beginAuth, refreshTokens, type OAuthConfig, type Tokens } from "./oauth";

export const DRIVE_PROVIDER_ID = "google-drive";
export const DRIVE_FOLDER_NAME = "Barnabas Studio";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FILE_FIELDS = "id,name,version,modifiedTime,size,trashed";
const FOLDER_MIME = "application/vnd.google-apps.folder";

/** What we keep on this device for the connection. */
export interface DriveAuth extends Tokens {
  account?: string;
  folderId?: string;
}

export interface DriveDeps {
  auth: AuthRepository;
  fetch: typeof fetch;
  /** Current configuration, or null if the user hasn't set up an OAuth client yet. */
  config: () => (OAuthConfig & { clientId: string }) | null;
  storage: Pick<Storage, "setItem" | "getItem" | "removeItem">;
  /** Send the browser to Google's sign-in page. */
  redirect: (url: string) => void;
  /**
   * Shared-client-ID sign-in (Google Identity Services pop-up; no secret, no server, ~1 h tokens). Used whenever
   * it is provided and no token-exchange URL is configured; otherwise the redirect (PKCE) flow runs.
   */
  requestToken?: (config: { clientId: string }, loginHint?: string) => Promise<Tokens>;
  now?: () => number;
}

interface DriveFile {
  id: string;
  name: string;
  version?: string;
  modifiedTime?: string;
  size?: string;
  trashed?: boolean;
}

const toRemote = (f: DriveFile): RemoteFile => ({ remoteId: f.id, name: f.name, revision: String(f.version ?? f.modifiedTime ?? ""), modifiedAt: f.modifiedTime ? Date.parse(f.modifiedTime) : 0, size: Number(f.size ?? 0) });
const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/**
 * Google Drive through the official REST API with the least-privilege `drive.file` scope. It can only see
 * files this app created (in its own "Barnabas Studio" folder), never the rest of the user's Drive.
 */
export class GoogleDriveProvider implements StorageProvider {
  readonly id = DRIVE_PROVIDER_ID;
  readonly label = "Google Drive";
  constructor(private readonly deps: DriveDeps) {}

  private now = () => (this.deps.now ?? Date.now)();

  async connection(): Promise<ConnectionState> {
    const config = this.deps.config();
    if (!config) return { status: "unconfigured", reason: "Google Drive isn't set up in this build. Add a Google client ID under Advanced." };
    const auth = (await this.deps.auth.get(this.id)) as DriveAuth | null;
    if (!auth) return { status: "disconnected" };
    if (auth.expiresAt - this.now() > 60_000) return { status: "connected", account: auth.account, folderName: DRIVE_FOLDER_NAME };
    if (!auth.refreshToken) {
      const hourly = this.usesPopup(config);
      return { status: "expired", reason: hourly ? "Google Drive sign-in lasts about an hour. Click Reconnect to keep syncing; your changes are safe on this device." : "Your Google sign-in expired. Reconnect to keep syncing." };
    }
    return { status: "connected", account: auth.account, folderName: DRIVE_FOLDER_NAME };
  }

  async connect(): Promise<void> {
    const config = this.deps.config();
    if (!config) throw new ProviderError("config", "Google Drive isn't set up in this build. Add a Google client ID under Advanced in Settings → Storage.");
    if (this.usesPopup(config)) {
      // Must run straight from the user's click, or the browser blocks the pop-up.
      const previous = (await this.deps.auth.get(this.id)) as DriveAuth | null;
      const tokens = await this.deps.requestToken!(config, previous?.account);
      await this.acceptTokens(tokens);
      return;
    }
    this.deps.redirect(await beginAuth(config, this.deps.storage, this.now()));
  }

  /** The pop-up (token) flow is the default; a custom token-exchange URL means the redirect (code + PKCE) flow. */
  private usesPopup(config: OAuthConfig): boolean {
    return !!this.deps.requestToken && !config.tokenUrl;
  }

  /** Called by the pop-up or the redirect page with the tokens it obtained. Never claims a connection that wasn't made. */
  async acceptTokens(tokens: Tokens): Promise<void> {
    const previous = (await this.deps.auth.get(this.id)) as DriveAuth | null;
    // Reconnecting keeps the same Drive folder and account name.
    const base: DriveAuth = { ...tokens, ...(previous?.folderId ? { folderId: previous.folderId } : {}), ...(previous?.account ? { account: previous.account } : {}) };
    await this.deps.auth.put(this.id, base);
    try {
      const about = (await this.api<{ user?: { displayName?: string; emailAddress?: string } }>("/about?fields=user(displayName,emailAddress)")) ?? {};
      const account = about.user?.emailAddress || about.user?.displayName;
      if (account) await this.deps.auth.put(this.id, { ...base, account } satisfies DriveAuth);
    } catch {
      /* the account name is only for display */
    }
  }

  async disconnect(): Promise<void> {
    const auth = (await this.deps.auth.get(this.id)) as DriveAuth | null;
    await this.deps.auth.remove(this.id);
    const token = auth?.refreshToken ?? auth?.accessToken;
    if (token) {
      try {
        await this.deps.fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer" });
      } catch {
        /* removing it from this device is what matters; the user can also revoke it in their Google account */
      }
    }
  }

  private async token(forceRefresh = false): Promise<string> {
    const auth = (await this.deps.auth.get(this.id)) as DriveAuth | null;
    if (!auth) throw new ProviderError("auth", "Google Drive isn't connected.");
    if (!forceRefresh && auth.expiresAt - this.now() > 60_000) return auth.accessToken;
    const config = this.deps.config();
    if (!config || !auth.refreshToken) throw new ProviderError("auth", "Your Google sign-in expired. Reconnect Google Drive.");
    const fresh = await refreshTokens(config, auth.refreshToken, this.deps.fetch, this.now());
    await this.deps.auth.put(this.id, { ...auth, ...fresh } satisfies DriveAuth);
    return fresh.accessToken;
  }

  /** One authorised request, with a single silent token refresh on 401 and errors mapped to ProviderError. */
  private async request(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const token = await this.token();
    let res: Response;
    try {
      res = await this.deps.fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` }, credentials: "omit", referrerPolicy: "no-referrer" });
    } catch {
      throw new ProviderError("offline", "Couldn't reach Google Drive. Changes will sync when you're back online.");
    }
    if (res.status === 401 && retry) {
      await this.token(true);
      return this.request(url, init, false);
    }
    if (res.ok) return res;
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } };
    const reason = body.error?.errors?.[0]?.reason ?? "";
    const detail = body.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 401) throw new ProviderError("auth", "Your Google sign-in expired. Reconnect Google Drive.");
    if (res.status === 404) throw new ProviderError("not-found", "That file isn't in Google Drive any more.");
    if (reason === "storageQuotaExceeded") throw new ProviderError("quota", "Your Google Drive is full.");
    if (res.status === 429 || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") throw new ProviderError("rate-limit", "Google Drive asked us to slow down; trying again shortly.");
    if (res.status === 403) throw new ProviderError("auth", `Google Drive refused the request (${detail}). Reconnect and allow access to files created by Barnabas Studio.`);
    if (res.status >= 500) throw new ProviderError("server", "Google Drive is having problems; trying again later.");
    throw new ProviderError("invalid", `Google Drive error: ${detail}`);
  }

  private async api<T>(path: string): Promise<T> {
    return (await this.request(`${API}${path}`)).json() as Promise<T>;
  }

  /** The app-owned folder (created on first use). */
  private async folder(): Promise<string> {
    const auth = (await this.deps.auth.get(this.id)) as DriveAuth | null;
    if (auth?.folderId) return auth.folderId;
    const found = await this.api<{ files: DriveFile[] }>(`/files?q=${encodeURIComponent(`mimeType='${FOLDER_MIME}' and name='${q(DRIVE_FOLDER_NAME)}' and trashed=false`)}&fields=files(id)&pageSize=1`);
    let id = found.files[0]?.id;
    if (!id) {
      const res = await this.request(`${API}/files?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME }) });
      id = ((await res.json()) as { id: string }).id;
    }
    const current = (await this.deps.auth.get(this.id)) as DriveAuth | null;
    if (current) await this.deps.auth.put(this.id, { ...current, folderId: id } satisfies DriveAuth);
    return id;
  }

  async list(): Promise<RemoteFile[]> {
    const folder = await this.folder();
    const out: RemoteFile[] = [];
    let page = "";
    for (let i = 0; i < 10; i++) {
      const r = await this.api<{ files: DriveFile[]; nextPageToken?: string }>(`/files?q=${encodeURIComponent(`'${folder}' in parents and trashed=false and mimeType!='${FOLDER_MIME}'`)}&fields=nextPageToken,files(${FILE_FIELDS})&pageSize=200&orderBy=modifiedTime desc${page}`);
      out.push(...r.files.filter((f) => f.name.toLowerCase().endsWith(".tbcs")).map(toRemote));
      if (!r.nextPageToken) break;
      page = `&pageToken=${encodeURIComponent(r.nextPageToken)}`;
    }
    return out;
  }

  async metadata(remoteId: string): Promise<RemoteFile | null> {
    try {
      const f = await this.api<DriveFile>(`/files/${encodeURIComponent(remoteId)}?fields=${FILE_FIELDS}`);
      return f.trashed ? null : toRemote(f);
    } catch (e) {
      if (e instanceof ProviderError && e.code === "not-found") return null;
      throw e;
    }
  }

  async open(remoteId: string): Promise<Blob> {
    return (await this.request(`${API}/files/${encodeURIComponent(remoteId)}?alt=media`)).blob();
  }

  async save({ name, blob, remoteId }: { name: string; blob: Blob; remoteId?: string | null }): Promise<RemoteFile> {
    const boundary = `tbcs${Math.random().toString(36).slice(2)}`;
    const metadata = remoteId ? { name } : { name, parents: [await this.folder()] };
    const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/zip\r\n\r\n`, blob, `\r\n--${boundary}--`]);
    const url = remoteId ? `${UPLOAD}/files/${encodeURIComponent(remoteId)}?uploadType=multipart&fields=${FILE_FIELDS}` : `${UPLOAD}/files?uploadType=multipart&fields=${FILE_FIELDS}`;
    const res = await this.request(url, { method: remoteId ? "PATCH" : "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
    return toRemote((await res.json()) as DriveFile);
  }

  async remove(remoteId: string): Promise<void> {
    try {
      await this.request(`${API}/files/${encodeURIComponent(remoteId)}`, { method: "DELETE" });
    } catch (e) {
      if (!(e instanceof ProviderError && e.code === "not-found")) throw e;
    }
  }
}

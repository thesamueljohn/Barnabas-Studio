/**
 * Storage providers: where a project's `.tbcs` file can be kept besides this device. The editor and the sync
 * engine only know this interface, never Google. The local device is the source of truth; a provider holds
 * copies. Adding OneDrive, Dropbox or Supabase later means implementing this one interface.
 */
export interface RemoteFile {
  remoteId: string;
  name: string;
  /** Opaque, changes whenever the remote copy changes (Drive: `version`). Compared for equality only. */
  revision: string;
  modifiedAt: number;
  size: number;
}

export type ConnectionState =
  | { status: "unconfigured"; reason: string }
  | { status: "disconnected" }
  | { status: "connected"; account?: string; folderName?: string }
  /** Credentials ran out and couldn't be refreshed silently. */
  | { status: "expired"; reason: string };

export type ProviderErrorCode = "offline" | "auth" | "not-found" | "quota" | "rate-limit" | "server" | "config" | "invalid";

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
  /** Worth trying again later without the user doing anything. */
  get retryable(): boolean {
    return this.code === "offline" || this.code === "rate-limit" || this.code === "server";
  }
}

export interface StorageProvider {
  readonly id: string;
  readonly label: string;
  connection(): Promise<ConnectionState>;
  /** Start connecting (may navigate away for an OAuth redirect). Throws ProviderError("config") if not set up. */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  list(): Promise<RemoteFile[]>;
  /** null when the file no longer exists (deleted or trashed). */
  metadata(remoteId: string): Promise<RemoteFile | null>;
  open(remoteId: string): Promise<Blob>;
  /** Create (no remoteId) or replace (remoteId) a file's content. */
  save(input: { name: string; blob: Blob; remoteId?: string | null }): Promise<RemoteFile>;
  remove(remoteId: string): Promise<void>;
}

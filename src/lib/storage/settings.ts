/** Where designs are saved besides this device, and the (public) OAuth app details the user configured. localStorage: small, no secrets. */
export const STORAGE_SETTINGS_KEY = "tbcs.storage";

export type DefaultLocation = "local" | "drive-backup" | "manual-cloud";

export interface StorageSettings {
  /** local = this device only · drive-backup = also back up to Google Drive automatically · manual-cloud = device only until you choose to save to the cloud. */
  defaultLocation: DefaultLocation;
  /** The OAuth client ID from the user's own Google Cloud project (public by design; never a secret). */
  googleClientId: string;
  /**
   * Optional: the user's own server endpoint that exchanges the OAuth code for tokens (for clients Google won't
   * let finish without a client secret). The secret lives on that server, never in this app.
   */
  googleTokenUrl: string;
}

export const DEFAULT_STORAGE_SETTINGS: StorageSettings = { defaultLocation: "local", googleClientId: "", googleTokenUrl: "" };

const LOCATIONS: readonly DefaultLocation[] = ["local", "drive-backup", "manual-cloud"];

export function sanitizeStorageSettings(raw: unknown): StorageSettings {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const tokenUrl = text(o.googleTokenUrl, 500);
  return {
    defaultLocation: LOCATIONS.includes(o.defaultLocation as DefaultLocation) ? (o.defaultLocation as DefaultLocation) : "local",
    googleClientId: /^[\w.-]+\.apps\.googleusercontent\.com$/.test(text(o.googleClientId, 200)) ? text(o.googleClientId, 200) : "",
    googleTokenUrl: /^https:\/\/[^\s]+$/.test(tokenUrl) ? tokenUrl : "",
  };
}

export function loadStorageSettings(): StorageSettings {
  try {
    const stored = sanitizeStorageSettings(JSON.parse(localStorage.getItem(STORAGE_SETTINGS_KEY) ?? "null"));
    // A build-time client ID (NEXT_PUBLIC_GOOGLE_CLIENT_ID) is used when none was entered here.
    const env = sanitizeStorageSettings({ googleClientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID }).googleClientId;
    return { ...stored, googleClientId: stored.googleClientId || env };
  } catch {
    return DEFAULT_STORAGE_SETTINGS;
  }
}

export function saveStorageSettings(settings: StorageSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(sanitizeStorageSettings(settings)));
  } catch {
    /* blocked storage: the choice applies for this session only */
  }
}

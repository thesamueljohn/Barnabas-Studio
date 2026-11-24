"use client";

import { AlertTriangle, Cloud, CloudOff, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REDIRECT_PATH } from "@/lib/sync/service";
import { sanitizeStorageSettings, type DefaultLocation } from "@/lib/storage/settings";
import { useSync } from "@/lib/sync/store";
import { cn } from "@/lib/utils";

const LOCATIONS: { id: DefaultLocation; label: string; text: string }[] = [
  { id: "local", label: "This device only", text: "Designs are saved in this browser. Nothing is sent anywhere." },
  { id: "drive-backup", label: "This device + Google Drive backup", text: "Saved here first, then backed up to Google Drive automatically when online." },
  { id: "manual-cloud", label: "Manual cloud saving", text: "Saved here; you choose when to save a design to Google Drive." },
];

const when = (t: number | null) => (t ? new Date(t).toLocaleString() : "never");

export function CloudSection() {
  const loaded = useSync((s) => s.loaded);
  const settings = useSync((s) => s.settings);
  const connection = useSync((s) => s.connection);
  const online = useSync((s) => s.online);
  const links = useSync((s) => s.links);
  const jobs = useSync((s) => s.jobs);
  const names = useSync((s) => s.names);
  const busy = useSync((s) => s.busy);

  useEffect(() => {
    void useSync.getState().load();
  }, []);

  if (!loaded) return null; // client-only below this line, so reading `location` is safe
  const configured = connection.status !== "unconfigured";
  const connected = connection.status === "connected";
  const rows = Object.values(links).filter((l): l is NonNullable<typeof l> => !!l);
  const failures = rows.filter((l) => l.state === "failed");
  const conflicts = rows.filter((l) => l.state === "conflict");
  const behind = rows.filter((l) => l.state === "behind");

  async function connect() {
    const problem = await useSync.getState().connect();
    if (problem) toast.error(problem);
  }

  return (
    <div className="grid gap-4" data-testid="cloud-section">
      <section aria-label="Default saving location" className="rounded-xl border bg-card p-4">
        <div className="font-medium">Default saving location</div>
        <div role="radiogroup" aria-label="Default saving location" className="mt-3 grid gap-2">
          {LOCATIONS.map((l) => {
            const needsDrive = l.id !== "local" && !connected;
            return (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={settings.defaultLocation === l.id}
                onClick={() => useSync.getState().setSettings({ defaultLocation: l.id })}
                className={cn("rounded-lg border p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50", settings.defaultLocation === l.id ? "border-primary bg-accent" : "hover:bg-muted")}
              >
                <div className="text-sm font-medium">{l.label}</div>
                <div className="text-xs text-muted-foreground">
                  {l.text}
                  {needsDrive && settings.defaultLocation === l.id && " Google Drive isn’t connected, so this has no effect yet."}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="Google Drive" className="rounded-xl border bg-card p-4" data-testid="drive-card">
        <div className="flex items-center gap-2 font-medium">
          {connected ? <Cloud className="size-4" aria-hidden /> : <CloudOff className="size-4" aria-hidden />} Google Drive
        </div>
        <p data-testid="drive-status" data-status={connection.status} className="mt-1 text-sm">
          {connection.status === "unconfigured" && "Not set up in this build. Add a Google client ID under Advanced below to enable it."}
          {connection.status === "disconnected" && "Not connected."}
          {connection.status === "connected" && `Connected${connection.account ? ` as ${connection.account}` : ""}. Files go in a “${connection.folderName}” folder that this app creates.`}
          {connection.status === "expired" && connection.reason}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Barnabas Studio asks Google for the narrowest permission (<code className="rounded bg-muted px-1">drive.file</code>): it can only see files it created, never the rest of your Drive. Click Connect and sign in with Google; there is nothing to set up. Sign-in lasts about an hour, then Reconnect with one click (your changes stay safe on this device meanwhile). Sign-in tokens are kept on this device only. Offline, changes are saved here and synced later.
        </p>

        <div className="mt-4 grid gap-3">
          <AdvancedGoogle />
          <div className="flex flex-wrap gap-2">
            {connected ? (
              <Button variant="outline" onClick={() => void useSync.getState().disconnect()}>
                Disconnect
              </Button>
            ) : (
              <Button disabled={!configured} onClick={() => void connect()}>
                {connection.status === "expired" ? "Reconnect Google Drive" : "Connect Google Drive"}
              </Button>
            )}
            {connected && (
              <Button variant="outline" disabled={!online || busy.has("*")} onClick={() => void useSync.getState().runQueue()}>
                {busy.has("*") ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync queued changes
              </Button>
            )}
          </div>
          {!online && <p className="text-xs text-muted-foreground">You’re offline. Changes are saved on this device and will sync when you’re back online.</p>}
        </div>
      </section>

      <section aria-label="Sync status" className="rounded-xl border bg-card p-4" data-testid="sync-status">
        <div className="font-medium">Sync status</div>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          {[
            ["Pending", jobs.length],
            ["Failures", failures.length],
            ["Conflicts", conflicts.length],
            ["Newer in cloud", behind.length],
          ].map(([k, v]) => (
            <div key={String(k)}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="text-lg font-semibold tabular-nums" data-testid={`sync-count-${String(k).toLowerCase().replace(/ /g, "-")}`}>
                {v}
              </dd>
            </div>
          ))}
        </dl>
        {rows.length === 0 && jobs.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No designs have been synced to the cloud yet.</p>}
        <ul className="mt-3 divide-y text-sm">
          {rows.map((l) => (
            <li key={l.projectId} className="flex flex-wrap items-center gap-2 py-2" data-testid="sync-row" data-state={l.state}>
              <span className="min-w-0 flex-1 truncate font-medium">{names[l.projectId] ?? "Deleted design"}</span>
              <span className="text-xs text-muted-foreground">
                {l.state === "synced" && `Synced ${when(l.lastSyncedAt)}`}
                {l.state === "pending" && `Waiting to retry${l.error ? `: ${l.error}` : ""}`}
                {l.state === "syncing" && "Syncing…"}
                {l.state === "failed" && `Sync failed: ${l.error ?? "unknown problem"}`}
                {l.state === "behind" && "A newer version is in the cloud"}
                {l.state === "conflict" && "Changed on this device and in the cloud"}
              </span>
              {(l.state === "conflict" || l.state === "behind") && (
                <Button size="xs" variant="outline" onClick={() => useSync.getState().openConflict(l.projectId)}>
                  <AlertTriangle /> Resolve
                </Button>
              )}
              {l.state === "failed" && connected && (
                <Button size="xs" variant="outline" disabled={busy.has(l.projectId)} onClick={() => void useSync.getState().runNow(l.projectId)}>
                  Try again
                </Button>
              )}
            </li>
          ))}
          {jobs
            .filter((j) => !links[j.projectId])
            .map((j) => (
              <li key={j.id} className="flex items-center gap-2 py-2" data-testid="sync-row" data-state="queued">
                <span className="min-w-0 flex-1 truncate font-medium">{names[j.projectId] ?? "Design"}</span>
                <span className="text-xs text-muted-foreground">Queued for first upload{j.lastError ? `: ${j.lastError}` : ""}</span>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}

/** Own Google client / token server: for self-hosting or a build with no shared client ID. Not needed otherwise. */
function AdvancedGoogle() {
  const settings = useSync((s) => s.settings);
  const unconfigured = useSync((s) => s.connection.status === "unconfigured");
  // Text being typed; null = show the saved value.
  const [draftId, setClientId] = useState<string | null>(null);
  const [draftUrl, setTokenUrl] = useState<string | null>(null);
  const clientId = draftId ?? settings.googleClientId;
  const tokenUrl = draftUrl ?? settings.googleTokenUrl;
  const redirect = `${location.origin}${REDIRECT_PATH}`;
  const clean = sanitizeStorageSettings({ googleClientId: clientId, googleTokenUrl: tokenUrl });
  const clientIdInvalid = clientId.trim() !== "" && clean.googleClientId === "";
  const tokenUrlInvalid = tokenUrl.trim() !== "" && clean.googleTokenUrl === "";
  const [open, setOpen] = useState(unconfigured);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-lg border p-3" data-testid="drive-advanced">
      <summary className="cursor-pointer text-sm font-medium">Advanced: use your own Google client</summary>
      <div className="mt-3 grid gap-3">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Google OAuth client ID</span>
          <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="1234567890-abc.apps.googleusercontent.com" aria-label="Google OAuth client ID" aria-invalid={clientIdInvalid} spellCheck={false} />
          {clientIdInvalid && <span className="text-xs text-destructive">That doesn’t look like a Google client ID (it ends in .apps.googleusercontent.com).</span>}
          <span className="text-xs text-muted-foreground">Overrides the client built into this app. A client ID is public; it is not a secret. Add this site’s address under “Authorized JavaScript origins” in Google Cloud.</span>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Token exchange URL (optional)</span>
          <Input value={tokenUrl} onChange={(e) => setTokenUrl(e.target.value)} placeholder="https://your-server.example.com/google/token" aria-label="Token exchange URL" aria-invalid={tokenUrlInvalid} spellCheck={false} />
          {tokenUrlInvalid && <span className="text-xs text-destructive">Must start with https://</span>}
          <span className="text-xs text-muted-foreground">Only for staying signed in for months instead of an hour. Setting it switches to the redirect sign-in, and the client secret then lives on your own server, never in this app.</span>
        </label>
        <div className="text-xs text-muted-foreground">
          Redirect URI (redirect sign-in only): <code className="rounded bg-muted px-1 select-all" data-testid="redirect-uri">{redirect}</code>
        </div>
        <div>
          <Button
            variant="outline"
            disabled={clientIdInvalid || tokenUrlInvalid || (clean.googleClientId === settings.googleClientId && clean.googleTokenUrl === settings.googleTokenUrl)}
            onClick={() => {
              useSync.getState().setSettings({ googleClientId: clean.googleClientId, googleTokenUrl: clean.googleTokenUrl });
              setClientId(null);
              setTokenUrl(null);
            }}
          >
            Save settings
          </Button>
        </div>
      </div>
    </details>
  );
}

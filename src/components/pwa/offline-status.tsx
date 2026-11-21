"use client";

import { useEffect, useState } from "react";
import { Check, CloudOff, Loader2, TriangleAlert, Wifi } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isInstalledOffline } from "@/lib/bgremoval/runtime";
import { useOffline, type WorkerState } from "./offline-store";

const WORKER_TEXT: Record<WorkerState, string> = {
  ready: "Ready: the editor is saved on this device and opens without internet.",
  installing: "Saving the editor to this device…",
  development: "Offline mode is off in development builds, so it can't serve stale code. It is on in production.",
  unsupported: "This browser can't save the app for offline use. Your designs still save locally.",
  error: "Couldn't save the editor for offline use. Your designs still save locally; try reloading while online.",
};

/** Clears the worker and its caches so the next online load starts fresh (recovery from any stale state). */
export async function resetOfflineCache(): Promise<void> {
  const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
  await Promise.all(regs.map((r) => r.unregister()));
  for (const key of await caches.keys()) if (key.startsWith("barnabas-shell-")) await caches.delete(key);
}

/** Small status button: shows "Offline" when there's no network, otherwise whether offline use is ready. */
export function OfflineStatus() {
  const online = useOffline((s) => s.online);
  const worker = useOffline((s) => s.worker);
  const [modelReady, setModelReady] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void isInstalledOffline().then((v) => !cancelled && setModelReady(v));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const Icon = !online ? CloudOff : worker === "ready" ? Check : worker === "installing" ? Loader2 : worker === "error" ? TriangleAlert : Wifi;
  const label = !online ? "Offline" : worker === "ready" ? "Works offline" : worker === "installing" ? "Preparing offline" : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Connection and offline status${label ? `: ${label}` : ""}`}
        data-testid="offline-status"
        data-online={online}
        data-worker={worker}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Icon className={`size-3.5 ${worker === "installing" && online ? "animate-spin" : ""} ${!online ? "text-amber-600" : ""}`} aria-hidden />
        {label && <span className="hidden md:inline">{label}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 text-sm">
        <div>
          <div className="font-medium">{online ? "You're online" : "You're offline"}</div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {online ? "Everything runs on this device, so being online isn't required." : "Designing, saving and exporting keep working. Nothing is lost."}
          </p>
        </div>
        <div>
          <div className="font-medium">App</div>
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid="offline-app-text">
            {WORKER_TEXT[worker]}
          </p>
        </div>
        <div>
          <div className="font-medium">Background removal</div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {modelReady === null ? "Checking…" : modelReady ? "The model is saved on this device." : "The model (about 19 MB) downloads the first time you use it, then works offline."}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">Your designs, uploads, templates and Brand Kit are stored in this browser.</p>
        {worker === "ready" && (
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await resetOfflineCache();
              toast.success("Offline copy cleared. Reload while online to save it again.");
              useOffline.getState().setWorker("installing");
            }}
          >
            Clear saved app copy
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

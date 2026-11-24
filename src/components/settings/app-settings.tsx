"use client";

import { Download, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useInstall } from "@/components/pwa/install-store";
import { useOffline } from "@/components/pwa/offline-store";

/** Install Barnabas Studio as a desktop app. Only offers what the browser can really do. */
export function AppSettings() {
  const state = useInstall((s) => s.state);
  const worker = useOffline((s) => s.worker);
  return (
    <div className="grid gap-4" data-testid="app-settings">
      <header>
        <h2 className="font-heading text-xl font-semibold">Desktop app</h2>
        <p className="mt-1 text-sm text-muted-foreground">Install Barnabas Studio to open it in its own window from your Start menu or desktop. It works offline and your designs stay on this device.</p>
      </header>
      <section aria-label="Install" className="rounded-xl border bg-card p-4" data-testid="install-card" data-install={state}>
        <div className="flex items-center gap-2 font-medium">
          <MonitorSmartphone className="size-4" aria-hidden /> Install the app
        </div>
        <p className="mt-1 text-sm" data-testid="install-text">
          {state === "installed" && "Installed. You're using the app window, or it is already on this device."}
          {state === "available" && "Ready to install."}
          {state === "unknown" && "Checking whether this browser can install the app…"}
          {state === "unavailable" && "This browser isn't offering installation right now. In Chrome or Edge, open the menu and choose “Install Barnabas Studio” (or the install icon in the address bar). In Safari, use Share → Add to Dock or Add to Home Screen."}
        </p>
        {state === "available" && (
          <Button
            className="mt-3"
            onClick={async () => {
              const ok = await useInstall.getState().install();
              if (!ok) toast.info("Installation cancelled. You can try again any time.");
            }}
          >
            <Download /> Install Barnabas Studio
          </Button>
        )}
        <p className="mt-3 text-xs text-muted-foreground" data-testid="install-offline">
          {worker === "ready" ? "Offline copy is saved: the installed app opens without internet." : worker === "development" ? "Offline mode is off in development builds, so installation is only available from a production build." : "The offline copy is still being prepared; installation works best once it says “Works offline” in the top bar."}
        </p>
      </section>
      <section aria-label="Project files" className="rounded-xl border bg-card p-4">
        <div className="font-medium">Open project files</div>
        <p className="mt-1 text-sm text-muted-foreground">After installing, double-clicking a <code className="rounded bg-muted px-1">.tbcs</code> project file can open it in Barnabas Studio (in Chrome or Edge on desktop; you may be asked to choose the app the first time). Each file opens as a new design in your library.</p>
      </section>
    </div>
  );
}

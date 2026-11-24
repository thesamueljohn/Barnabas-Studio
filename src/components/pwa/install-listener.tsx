"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useInstall, isStandalone, type BeforeInstallPromptEvent } from "./install-store";

/**
 * Keeps the app's install state (so Settings and the command palette can offer "Install app" only when the
 * browser really can) and opens `.tbcs` files the OS hands to the installed app. Renders nothing.
 */
export function InstallListener() {
  useEffect(() => {
    const store = useInstall.getState();
    if (isStandalone()) store.setInstalled();
    else {
      // Browsers that never fire the install event (Safari, Firefox) are "unavailable" once the page has settled.
      const t = setTimeout(() => useInstall.getState().setUnavailable(), 4000);
      window.addEventListener("beforeinstallprompt", () => clearTimeout(t), { once: true });
    }
    const onPrompt = (e: Event) => {
      e.preventDefault(); // we offer it ourselves, from a button
      useInstall.getState().setAvailable(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      useInstall.getState().setInstalled();
      toast.success("Barnabas Studio is installed. You can open it from your Start menu or desktop.");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // Files opened with the installed app (double-click a .tbcs): each becomes a new design, like Open file.
    const queue = (window as unknown as { launchQueue?: { setConsumer: (cb: (p: { files: { getFile: () => Promise<File>; name: string }[] }) => void) => void } }).launchQueue;
    queue?.setConsumer(async (params) => {
      if (!params.files?.length) return;
      const { openTbcsBlob } = await import("@/lib/tbcs/actions");
      for (const handle of params.files) {
        try {
          const file = await handle.getFile();
          await openTbcsBlob(file, handle as unknown as Parameters<typeof openTbcsBlob>[1], file.name);
        } catch {
          toast.error(`Couldn't read “${handle.name}”.`);
        }
      }
    });
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

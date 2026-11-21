"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useOffline } from "./offline-store";

/**
 * Registers the offline service worker (production only: in development a worker would keep serving stale code)
 * and tracks the network state, announcing changes with a quiet toast. Renders nothing.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    const { setOnline, setWorker } = useOffline.getState();
    setOnline(navigator.onLine);
    let first = true;
    const onChange = () => {
      const online = navigator.onLine;
      setOnline(online);
      if (first) return;
      if (online) toast.success("Back online.", { id: "net" });
      else toast.info("You're offline. Everything you make is still saved on this device.", { id: "net", duration: 6000 });
    };
    // Don't announce the initial state; only changes.
    queueMicrotask(() => (first = false));
    window.addEventListener("online", onChange);
    window.addEventListener("offline", onChange);

    if (!("serviceWorker" in navigator)) setWorker("unsupported");
    else if (process.env.NODE_ENV !== "production") setWorker("development");
    else {
      setWorker("installing");
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
          setWorker("ready");
          // Ask the browser not to evict projects and the model under storage pressure (it may decline).
          void navigator.storage?.persist?.().catch(() => undefined);
        })
        .catch(() => setWorker("error"));
    }
    return () => {
      window.removeEventListener("online", onChange);
      window.removeEventListener("offline", onChange);
    };
  }, []);
  return null;
}

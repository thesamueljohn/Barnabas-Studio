"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { completeAuth } from "@/lib/storage/google/oauth";
import { loadStorageSettings } from "@/lib/storage/settings";
import { getDriveProvider } from "@/lib/sync/service";
import { useSync } from "@/lib/sync/store";

/** The page Google redirects back to. A sign-in response is single-use, so it is handled exactly once. */
let handled: Promise<string | null> | null = null;

export function GoogleCallback() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    handled ??= (async () => {
      try {
        const settings = loadStorageSettings();
        if (!settings.googleClientId) throw new Error("No Google client ID is configured, so the sign-in couldn't be completed.");
        const tokens = await completeAuth(location.search, { clientId: settings.googleClientId, tokenUrl: settings.googleTokenUrl || undefined }, sessionStorage, (...a) => fetch(...a));
        await getDriveProvider().acceptTokens(tokens);
        await useSync.getState().load();
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : "Google Drive couldn't be connected.";
      }
    })();
    let alive = true;
    void handled.then((problem) => {
      if (!alive) return;
      if (problem) setError(problem);
      else router.replace("/settings/storage?connected=google-drive");
    });
    return () => {
      alive = false;
    };
  }, [router]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      {error ? (
        <>
          <h1 className="font-heading text-xl font-semibold">Google Drive wasn’t connected</h1>
          <p role="alert" data-testid="oauth-error" className="text-sm text-muted-foreground">
            {error}
          </p>
          <Link href="/settings/storage" className={buttonVariants()}>
            Back to storage settings
          </Link>
        </>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Finishing the Google sign-in…
        </p>
      )}
    </main>
  );
}

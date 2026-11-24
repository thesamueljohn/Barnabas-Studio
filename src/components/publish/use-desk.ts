"use client";

import { useCallback, useEffect, useState } from "react";
import { getPublishClient, PublishClientError } from "@/lib/publishing/client";
import type { PublishChannel } from "@/lib/publishing/types";

export type DeskState =
  | { phase: "loading" }
  | { phase: "not-configured" }
  | { phase: "signed-out" }
  | { phase: "ready"; channels: PublishChannel[]; requestsPerHour: number }
  | { phase: "error"; message: string };

async function fetchDesk(): Promise<DeskState> {
  try {
    const client = getPublishClient();
    const session = await client.session();
    if (!session.configured) return { phase: "not-configured" };
    if (!session.signedIn) return { phase: "signed-out" };
    return { phase: "ready", channels: await client.channels(), requestsPerHour: session.requestsPerHour ?? 30 };
  } catch (e) {
    if (e instanceof PublishClientError && e.code === "auth") return { phase: "signed-out" };
    return { phase: "error", message: e instanceof Error ? e.message : "Couldn't reach the Publishing Desk." };
  }
}

/** Session + channel list for the Publishing Desk. Nothing is requested until `enabled` (a dialog is open). */
export function useDesk(enabled: boolean) {
  const [state, setState] = useState<DeskState>({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void fetchDesk().then((next) => alive && setState(next));
    return () => {
      alive = false;
    };
  }, [enabled]);

  const reload = useCallback(async () => {
    setState({ phase: "loading" });
    setState(await fetchDesk());
  }, []);

  const signIn = useCallback(
    async (passcode: string) => {
      setBusy(true);
      setSignInError(null);
      try {
        await getPublishClient().signIn(passcode);
        await reload();
      } catch (e) {
        setSignInError(e instanceof Error ? e.message : "Couldn't sign in.");
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  const signOut = useCallback(async () => {
    await getPublishClient().signOut().catch(() => undefined);
    setState({ phase: "signed-out" });
  }, []);

  return { state, busy, signInError, signIn, signOut, reload };
}

"use client";

import { useSyncExternalStore } from "react";
import { resolveRouteId } from "@/lib/pwa/route-id";

const subscribe = () => () => {};

/** Route id that also works when the page was served from the offline shell. Stable on the server and during hydration. */
export function useRouteId(routeId: string, segment: "design" | "bulk"): string {
  return useSyncExternalStore(
    subscribe,
    () => resolveRouteId(routeId, segment, window.location.pathname),
    () => routeId,
  );
}

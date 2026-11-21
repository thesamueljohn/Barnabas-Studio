/**
 * Offline, /design/<id> and /bulk/<id> are all served from one cached page that was rendered for this
 * placeholder id. The real id is then read from the address bar.
 */
export const SHELL_ID = "_shell";

/** `/design/abc123` → "abc123" for segment "design"; null if the path isn't of that form. */
export function idFromPath(pathname: string, segment: "design" | "bulk"): string | null {
  const m = new RegExp(`^/${segment}/([^/?#]+)/?$`).exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!);
  } catch {
    return null;
  }
}

/** The id to use: the route's own, unless it is the offline placeholder, in which case ask the address bar. */
export function resolveRouteId(routeId: string, segment: "design" | "bulk", pathname: string): string {
  return routeId === SHELL_ID ? (idFromPath(pathname, segment) ?? routeId) : routeId;
}

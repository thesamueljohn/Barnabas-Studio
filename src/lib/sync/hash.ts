import type { Project } from "@/lib/document/schema";

const stable = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, stable(x)]));
  return v;
};

/** SHA-256 of the design's content. `updatedAt` is excluded so merely re-saving the same design isn't a change. */
export async function documentHash(project: Project): Promise<string> {
  const { updatedAt: _ignored, ...content } = project;
  void _ignored;
  const bytes = new TextEncoder().encode(JSON.stringify(stable(content)));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

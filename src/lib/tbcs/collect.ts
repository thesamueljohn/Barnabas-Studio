import type { Project } from "@/lib/document/schema";

/** Every image asset id the project points at (elements, page backgrounds, background-removal originals). */
export function collectImageAssetIds(project: Pick<Project, "pages">): string[] {
  const ids = new Set<string>();
  for (const page of project.pages) {
    if (page.background.kind === "image") ids.add(page.background.assetId);
    for (const el of page.elements) {
      if (el.type !== "image") continue;
      ids.add(el.assetId);
      if (el.bgRemoved) ids.add(el.bgRemoved.originalAssetId);
    }
  }
  return [...ids];
}

/** Font families used by text. */
export function collectFontFamilies(project: Pick<Project, "pages">): string[] {
  const set = new Set<string>();
  for (const page of project.pages) for (const el of page.elements) if (el.type === "text") set.add(el.fontFamily);
  return [...set];
}

/** Pure: a copy of the project with asset ids replaced via `map` (ids not in the map are left as they are). */
export function remapAssetIds(project: Project, map: ReadonlyMap<string, string>): Project {
  const m = (id: string) => map.get(id) ?? id;
  return {
    ...project,
    pages: project.pages.map((page) => ({
      ...page,
      background: page.background.kind === "image" ? { ...page.background, assetId: m(page.background.assetId) } : page.background,
      elements: page.elements.map((el) =>
        el.type === "image" ? { ...el, assetId: m(el.assetId), ...(el.bgRemoved ? { bgRemoved: { originalAssetId: m(el.bgRemoved.originalAssetId) } } : {}) } : el,
      ),
    })),
  };
}

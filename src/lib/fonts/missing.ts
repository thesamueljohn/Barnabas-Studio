import type { Project } from "@/lib/document/schema";
import { findGoogleFont } from "./google/catalog";

export interface MissingFont {
  family: string;
  /** True when it's a Google Fonts family we can offer to install. */
  installable: boolean;
}

/** Families used by text (including styled runs) that aren't available on this device. Pure; availability is injected. */
export function findMissingFonts(project: Pick<Project, "pages">, isAvailable: (family: string) => boolean): MissingFont[] {
  const used = new Set<string>();
  for (const page of project.pages) {
    for (const el of page.elements) {
      if (el.type === "text") used.add(el.fontFamily);
    }
  }
  return [...used]
    .filter((f) => !isAvailable(f))
    .sort((a, b) => a.localeCompare(b))
    .map((family) => ({ family, installable: !!findGoogleFont(family) }));
}

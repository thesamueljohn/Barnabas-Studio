"use client";

import { useEffect, useRef, useState } from "react";
import type { Page, Project } from "@/lib/document/schema";
import { blobToDataUrl, renderPageToBlob } from "@/lib/export/renderPage";

const DEBOUNCE_MS = 600;
export const PAGE_THUMB_WIDTH = 240;

/**
 * Small preview image per page, drawn by the same renderer as export. Commands never mutate pages,
 * so a page whose object identity is unchanged is skipped; only edited pages are redrawn.
 * Failures leave the previous (or no) preview in place and never disturb editing.
 */
export function usePageThumbnails(project: Project): ReadonlyMap<string, string> {
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, string>>(new Map());
  const rendered = useRef(new Map<string, Page>());
  const latest = useRef(project);

  useEffect(() => {
    latest.current = project;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const current = latest.current;
      const scale = Math.min(1, PAGE_THUMB_WIDTH / current.width);
      for (let i = 0; i < current.pages.length; i++) {
        const page = current.pages[i]!;
        if (cancelled) return;
        if (rendered.current.get(page.id) === page) continue;
        try {
          const blob = await renderPageToBlob(current, i, { format: "jpeg", scale, quality: 0.8 });
          const url = await blobToDataUrl(blob);
          if (cancelled) return;
          rendered.current.set(page.id, page);
          setThumbs((prev) => new Map(prev).set(page.id, url));
        } catch {
          // keep the old preview
        }
      }
      if (cancelled) return;
      // Forget previews of pages that no longer exist.
      const alive = new Set(current.pages.map((p) => p.id));
      for (const id of [...rendered.current.keys()]) if (!alive.has(id)) rendered.current.delete(id);
      setThumbs((prev) => {
        const stale = [...prev.keys()].filter((id) => !alive.has(id));
        if (stale.length === 0) return prev;
        const next = new Map(prev);
        stale.forEach((id) => next.delete(id));
        return next;
      });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [project]);

  return thumbs;
}

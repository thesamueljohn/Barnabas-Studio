"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, TriangleAlert, X } from "lucide-react";
import { useFontLibrary } from "@/components/fonts/font-library-store";
import { Button } from "@/components/ui/button";
import { useAssets } from "@/lib/assets/store";
import { findGoogleFont } from "@/lib/fonts/google/catalog";
import { findMissingFonts } from "@/lib/fonts/missing";
import { isFontAvailable } from "@/lib/fonts/registry";
import { useEditor } from "./editor-context";

/**
 * Shown when a design uses fonts this device doesn't have (for example one opened from another
 * computer). The text keeps its font name and renders with a fallback until the font is installed.
 */
export function MissingFontsBanner() {
  const pages = useEditor((s) => s.project.pages);
  const status = useAssets((s) => s.status);
  const fonts = useAssets((s) => s.fonts);
  const load = useAssets((s) => s.load);
  const installing = useAssets((s) => s.installing);
  const installGoogle = useAssets((s) => s.installGoogle);
  const [dismissed, setDismissed] = useState<string>("");

  useEffect(() => {
    if (status === "idle") void load();
  }, [status, load]);

  // `fonts` is a dependency because installing/removing changes availability.
  const missing = useMemo(() => (status === "ready" ? findMissingFonts({ pages }, isFontAvailable) : []), [pages, status, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = missing.map((m) => m.family).join("|");
  if (missing.length === 0 || dismissed === key) return null;

  return (
    <div role="status" data-testid="missing-fonts" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-sm">
      <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
      <span className="font-medium">{missing.length === 1 ? "A font in this design isn’t installed:" : "Some fonts in this design aren’t installed:"}</span>
      <ul className="flex flex-wrap items-center gap-2">
        {missing.map((m) => (
          <li key={m.family} className="flex items-center gap-1.5" data-family={m.family}>
            <span className="rounded bg-background px-1.5 py-0.5 text-xs font-medium">{m.family}</span>
            {m.installable ? (
              <Button size="xs" variant="outline" disabled={!!installing[m.family] || (typeof navigator !== "undefined" && !navigator.onLine)} aria-label={`Install ${m.family}`} onClick={() => void installGoogle(findGoogleFont(m.family)!)}>
                {installing[m.family] ? <Loader2 className="animate-spin" /> : null} Install from Google Fonts
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">upload a font named “{m.family}” in the Text panel</span>
            )}
          </li>
        ))}
      </ul>
      <span className="text-xs text-muted-foreground">Text shows in a fallback font until then; exports would too.</span>
      <div className="ml-auto flex items-center gap-1">
        <Button size="xs" variant="ghost" onClick={() => useFontLibrary.getState().show()}>
          Font library
        </Button>
        <Button size="icon-xs" variant="ghost" aria-label="Dismiss font warning" onClick={() => setDismissed(key)}>
          <X />
        </Button>
      </div>
    </div>
  );
}

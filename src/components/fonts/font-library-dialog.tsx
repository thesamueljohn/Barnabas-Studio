"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Info, Loader2, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAssets } from "@/lib/assets/store";
import { FONT_CATALOG } from "@/lib/fonts/catalog";
import { GOOGLE_FONTS, googleFontsPageUrl, type GoogleCategory } from "@/lib/fonts/google/catalog";
import { resolveFontFamily } from "@/lib/fonts/registry";
import { useFontLibrary } from "./font-library-store";

const CATEGORIES: { id: GoogleCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "sans", label: "Sans" },
  { id: "serif", label: "Serif" },
  { id: "display", label: "Display" },
  { id: "script", label: "Script" },
  { id: "mono", label: "Mono" },
];

const bundled = new Set(FONT_CATALOG.map((f) => f.label));

export function FontLibraryDialog() {
  const open = useFontLibrary((s) => s.open);
  const setOpen = useFontLibrary((s) => s.setOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-2xl" data-testid="font-library">
        {open && <LibraryBody />}
      </DialogContent>
    </Dialog>
  );
}

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

function LibraryBody() {
  const fonts = useAssets((s) => s.fonts);
  const status = useAssets((s) => s.status);
  const load = useAssets((s) => s.load);
  const installing = useAssets((s) => s.installing);
  const installGoogle = useAssets((s) => s.installGoogle);
  const removeFamily = useAssets((s) => s.removeFamily);
  const online = useOnline();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<GoogleCategory | "all">("all");
  const [installedOnly, setInstalledOnly] = useState(false);

  useEffect(() => {
    if (status === "idle") void load();
  }, [status, load]);

  const installed = useMemo(() => new Set(fonts.filter((f) => f.fontSource === "google").map((f) => f.name)), [fonts]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GOOGLE_FONTS.filter((f) => (category === "all" || f.category === category) && (!q || f.family.toLowerCase().includes(q)) && (!installedOnly || installed.has(f.family)));
  }, [query, category, installedOnly, installed]);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Font library</DialogTitle>
        <DialogDescription>Install Google Fonts onto this device. Installed fonts work offline and are used in exports.</DialogDescription>
      </DialogHeader>

      <p className="flex gap-2 rounded-lg bg-muted p-3 text-xs leading-relaxed text-muted-foreground" data-testid="font-privacy-note">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          Browsing this list needs no internet. Installing a family downloads it from Google (fonts.googleapis.com and fonts.gstatic.com), so Google can see your IP address. Nothing from your designs is sent. Google Fonts are open-source (mostly SIL Open Font License; some Apache 2.0 or Ubuntu Font License). Check a family’s page for its exact licence.
        </span>
      </p>
      {!online && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-destructive/40 p-2.5 text-xs" data-testid="font-offline">
          <WifiOff className="size-3.5 shrink-0" aria-hidden /> You’re offline. You can browse and manage installed fonts, but new fonts can’t be downloaded until you’re back online.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Search fonts" placeholder="Search fonts…" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 min-w-40 flex-1" />
        <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={category === c.id}
              onClick={() => setCategory(c.id)}
              className={`rounded-full border px-2.5 py-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/40 ${category === c.id ? "border-primary bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={installedOnly} onChange={(e) => setInstalledOnly(e.target.checked)} /> Installed only
        </label>
      </div>

      <ul className="-mx-1 min-h-0 flex-1 divide-y overflow-y-auto px-1" aria-label="Google Fonts" data-testid="font-list">
        {results.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">No fonts match.</li>}
        {results.map((f) => {
          const isBundled = bundled.has(f.family);
          const isInstalled = installed.has(f.family);
          const progress = installing[f.family];
          return (
            <li key={f.family} className="flex items-center gap-3 py-2" data-testid="font-row" data-family={f.family}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-base" style={isBundled || isInstalled ? { fontFamily: resolveFontFamily(f.family) } : undefined}>
                  {f.family}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {f.category} · {f.weights.length} weight{f.weights.length > 1 ? "s" : ""}
                  {f.italic ? " + italics" : ""} ·{" "}
                  <a href={googleFontsPageUrl(f.family)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                    Licence & details <ExternalLink className="inline size-2.5" aria-hidden />
                  </a>
                </div>
              </div>
              {isBundled ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Check className="size-3.5" aria-hidden /> Included
                </span>
              ) : isInstalled ? (
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Check className="size-3.5" aria-hidden /> Installed
                  </span>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${f.family}`} onClick={() => void removeFamily(f.family)}>
                    Remove
                  </Button>
                </div>
              ) : (
                <Button variant="outline" size="sm" aria-label={`Install ${f.family}`} disabled={!online || !!progress} onClick={() => void installGoogle(f)}>
                  {progress ? (
                    <>
                      <Loader2 className="animate-spin" /> {progress.done}/{progress.total}
                    </>
                  ) : (
                    "Install"
                  )}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">Installs the Latin and Latin Extended character sets. Other scripts (Cyrillic, Greek, Vietnamese, …) aren’t downloaded yet.</p>
    </>
  );
}

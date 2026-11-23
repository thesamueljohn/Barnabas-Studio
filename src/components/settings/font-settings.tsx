"use client";

import { useEffect, useMemo } from "react";
import { Library } from "lucide-react";
import { useFontLibrary } from "@/components/fonts/font-library-store";
import { Button } from "@/components/ui/button";
import { useAssets } from "@/lib/assets/store";
import { findGoogleFont, googleFontsPageUrl } from "@/lib/fonts/google/catalog";
import { resolveFontFamily } from "@/lib/fonts/registry";

const bytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function FontSettings() {
  const fonts = useAssets((s) => s.fonts);
  const status = useAssets((s) => s.status);
  const load = useAssets((s) => s.load);
  const removeFamily = useAssets((s) => s.removeFamily);

  useEffect(() => {
    if (status === "idle") void load();
  }, [status, load]);

  const families = useMemo(() => {
    const map = new Map<string, { name: string; google: boolean; size: number; faces: number }>();
    for (const f of fonts) {
      const e = map.get(f.name) ?? { name: f.name, google: f.fontSource === "google", size: 0, faces: 0 };
      e.size += f.size;
      e.faces += 1;
      map.set(f.name, e);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [fonts]);

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <h2 className="font-heading text-xl font-semibold">Fonts</h2>
        <p className="mt-1 text-sm text-muted-foreground">Fonts installed on this device work offline and are used when you export. Designs store only a font’s name, never the font file.</p>
      </div>
      <div>
        <Button onClick={() => useFontLibrary.getState().show()}>
          <Library /> Browse Google Fonts
        </Button>
      </div>
      <section aria-label="Installed fonts" className="rounded-xl border bg-card">
        <h3 className="border-b px-4 py-3 font-medium">Installed on this device</h3>
        {families.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground" data-testid="no-fonts">
            Nothing installed yet. Ten fonts are built in; install more from the font library, or upload your own in the editor’s Text panel.
          </p>
        ) : (
          <ul className="divide-y" data-testid="installed-fonts">
            {families.map((f) => (
              <li key={f.name} className="flex items-center gap-3 px-4 py-2.5" data-family={f.name}>
                <div className="min-w-0 flex-1">
                  <div className="truncate" style={{ fontFamily: resolveFontFamily(f.name) }}>
                    {f.name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {f.google ? "Google Fonts" : "Uploaded"} · {f.faces} file{f.faces > 1 ? "s" : ""} · {bytes(f.size)}
                    {f.google && findGoogleFont(f.name) && (
                      <>
                        {" · "}
                        <a href={googleFontsPageUrl(f.name)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                          Licence
                        </a>
                      </>
                    )}
                    {!f.google && " · you’re responsible for its licence"}
                  </div>
                </div>
                <Button variant="ghost" size="sm" aria-label={`Remove ${f.name}`} onClick={() => void removeFamily(f.name)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted-foreground">Removing a font doesn’t change your designs. Text that used it falls back to a default font until you install it again.</p>
    </div>
  );
}

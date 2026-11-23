"use client";

import { useAssets } from "@/lib/assets/store";
import { FONT_CATALOG } from "@/lib/fonts/catalog";
import { SYSTEM_FONTS } from "@/lib/fonts/registry";
import { useFontLibrary } from "@/components/fonts/font-library-store";
import { NativeSelect } from "./fields";

/** Font picker listing bundled, system and uploaded fonts. Keeps an unavailable current value visible. */
export function FontSelect({ label = "Font", value, onChange, className }: { label?: string; value: string; onChange: (family: string) => void; className?: string }) {
  const allFonts = useAssets((s) => s.fonts);
  // One entry per family (an installed Google family has a stored file per weight/style).
  const customFonts = allFonts.filter((f, i) => allFonts.findIndex((g) => g.name === f.name) === i);
  const google = customFonts.filter((f) => f.fontSource === "google");
  const uploaded = customFonts.filter((f) => f.fontSource !== "google");
  const known =
    FONT_CATALOG.some((f) => f.label === value) || (SYSTEM_FONTS as readonly string[]).includes(value) || customFonts.some((f) => f.name === value);
  return (
    <div className="grid gap-1">
    <NativeSelect label={label} value={value} onChange={onChange} className={className}>
      {!known && <option value={value}>{value} (unavailable)</option>}
      {(["sans", "serif", "display", "script"] as const).map((cat) => (
        <optgroup key={cat} label={cat[0]!.toUpperCase() + cat.slice(1)}>
          {FONT_CATALOG.filter((f) => f.category === cat).map((f) => (
            <option key={f.label} value={f.label}>
              {f.label}
            </option>
          ))}
        </optgroup>
      ))}
      <optgroup label="System">
        {SYSTEM_FONTS.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </optgroup>
      {google.length > 0 && (
        <optgroup label="Google Fonts (installed)">
          {google.map((f) => (
            <option key={f.id} value={f.name}>
              {f.name}
            </option>
          ))}
        </optgroup>
      )}
      {uploaded.length > 0 && (
        <optgroup label="Your fonts">
          {uploaded.map((f) => (
            <option key={f.id} value={f.name}>
              {f.name}
            </option>
          ))}
        </optgroup>
      )}
    </NativeSelect>
    <button type="button" onClick={() => useFontLibrary.getState().show()} className="justify-self-start text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
      More fonts…
    </button>
    </div>
  );
}

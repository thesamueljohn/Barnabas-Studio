"use client";

import { useEffect } from "react";
import { Info, Library, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFontLibrary } from "@/components/fonts/font-library-store";
import { useAssets } from "@/lib/assets/store";
import { resolveFontFamily } from "@/lib/fonts/registry";
import { DND_MIME, insertDescriptor, type InsertDescriptor } from "@/lib/editor/insert";
import { UploadButton } from "../asset-grid";
import { useEditorStore } from "../editor-context";

const PRESETS: { label: string; sample: string; className: string; descriptor: InsertDescriptor }[] = [
  { label: "Heading", sample: "Add a heading", className: "text-2xl font-bold", descriptor: { type: "text", preset: "heading" } },
  { label: "Subheading", sample: "Add a subheading", className: "text-lg font-semibold", descriptor: { type: "text", preset: "subheading" } },
  { label: "Body text", sample: "Add a little body text", className: "text-sm", descriptor: { type: "text", preset: "body" } },
  { label: "Quote", sample: "“Add a quote”", className: "font-serif text-lg italic", descriptor: { type: "text", preset: "quote" } },
];

export function TextPanel() {
  const store = useEditorStore();
  const fonts = useAssets((s) => s.fonts);
  const status = useAssets((s) => s.status);
  const load = useAssets((s) => s.load);
  const addFont = useAssets((s) => s.addFont);
  const removeFamily = useAssets((s) => s.removeFamily);

  useEffect(() => {
    if (status === "idle") void load();
  }, [status, load]);

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">Click to add, or drag onto the canvas. Double-click text on the canvas to edit it.</p>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DND_MIME, JSON.stringify(p.descriptor));
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => insertDescriptor(store, p.descriptor)}
            className="rounded-lg border bg-card px-3 py-3 text-left transition outline-none hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className={p.className}>{p.sample}</span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">{p.label}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Your fonts</h3>
        <UploadButton accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" onFiles={(files) => files.forEach((f) => void addFont(f))}>
          <Type /> Upload a font
        </UploadButton>
        <p className="flex gap-1.5 rounded-lg bg-muted p-2.5 text-[11px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          TTF, OTF, WOFF or WOFF2. Only upload fonts you’re licensed to use in designs and exports; many fonts restrict embedding or commercial use. Fonts stay in this browser.
        </p>
        <Button variant="outline" size="sm" onClick={() => useFontLibrary.getState().show()}>
          <Library /> Browse Google Fonts
        </Button>
        {fonts.filter((f, i) => fonts.findIndex((g) => g.name === f.name) === i).map((f) => (
          <div key={f.name} className="flex items-center justify-between rounded-lg border px-3 py-2">
            <span className="truncate text-sm" style={{ fontFamily: resolveFontFamily(f.name) }}>
              {f.name}
            </span>
            <button type="button" aria-label={`Remove font ${f.name}`} onClick={() => void removeFamily(f.name)} className="text-xs text-muted-foreground hover:text-destructive">
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { RAIL_ITEMS, type RailId } from "./left-rail";
import { BackgroundsPanel } from "./panels/backgrounds-panel";
import { ElementsPanel } from "./panels/elements-panel";
import { TextPanel } from "./panels/text-panel";
import { UploadsPanel } from "./panels/uploads-panel";

const PLANNED: Record<Exclude<RailId, "projects" | "elements" | "text" | "uploads" | "backgrounds">, { phase: string; body: string }> = {
  templates: { phase: "Phase 3", body: "Browse, preview and open editable starter templates." },
  photos: { phase: "After the MVP", body: "Stock photos need an external provider, so they aren’t part of the local-first MVP. Use Uploads for your own images." },
  brand: { phase: "Phase 3", body: "Brand colours, fonts, logos and text styles." },
  bulk: { phase: "Phase 4", body: "Generate many designs from a CSV and export them as a ZIP." },
};

export function LeftPanel({ id }: { id: RailId }) {
  const item = RAIL_ITEMS.find((i) => i.id === id)!;
  return (
    <aside aria-label={item.label} className="w-72 shrink-0 overflow-y-auto border-r bg-card p-4">
      <h2 className="font-heading text-lg font-semibold">{item.label}</h2>
      {id === "elements" ? (
        <div className="mt-3"><ElementsPanel /></div>
      ) : id === "text" ? (
        <div className="mt-3"><TextPanel /></div>
      ) : id === "uploads" ? (
        <div className="mt-3"><UploadsPanel /></div>
      ) : id === "backgrounds" ? (
        <div className="mt-3"><BackgroundsPanel /></div>
      ) : id === "projects" ? (
        <div className="mt-3 text-sm text-muted-foreground">
          <p>Your designs live on the dashboard. Everything you do here autosaves.</p>
          <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-3" })}>
            Open dashboard
          </Link>
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-dashed p-4 text-sm">
          <div className="text-xs font-medium tracking-wide text-primary uppercase">{PLANNED[id].phase}</div>
          <p className="mt-1.5 text-muted-foreground">{PLANNED[id].body}</p>
        </div>
      )}
    </aside>
  );
}

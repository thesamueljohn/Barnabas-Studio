"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { RAIL_ITEMS, type RailId } from "./left-rail";
import { BackgroundsPanel } from "./panels/backgrounds-panel";
import { BulkPanel } from "./panels/bulk-panel";
import { BrandPanel } from "./panels/brand-panel";
import { ElementsPanel } from "./panels/elements-panel";
import { TemplatesPanel } from "./panels/templates-panel";
import { TextPanel } from "./panels/text-panel";
import { UploadsPanel } from "./panels/uploads-panel";

const PLANNED: Record<"photos", { phase: string; body: string }> = {
  photos: { phase: "After the MVP", body: "Stock photos need an external provider, so they aren’t part of the local-first MVP. Use Uploads for your own images." },
};

export function LeftPanel({ id, width }: { id: RailId; width: number }) {
  const item = RAIL_ITEMS.find((i) => i.id === id)!;
  return (
    <aside aria-label={item.label} style={{ width }} className="shrink-0 overflow-y-auto border-r bg-card p-4">
      <h2 className="font-heading text-lg font-semibold">{item.label}</h2>
      {id === "bulk" ? (
        <div className="mt-3"><BulkPanel /></div>
      ) : id === "templates" ? (
        <div className="mt-3"><TemplatesPanel /></div>
      ) : id === "brand" ? (
        <div className="mt-3"><BrandPanel /></div>
      ) : id === "elements" ? (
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

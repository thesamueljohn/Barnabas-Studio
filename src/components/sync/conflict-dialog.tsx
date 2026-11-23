"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSync } from "@/lib/sync/store";
import type { ConflictChoice } from "@/lib/sync/engine";

const OPTIONS: { id: ConflictChoice; title: string; text: string }[] = [
  { id: "local", title: "Keep this device’s version", text: "Replaces the Google Drive copy with the one here. Google Drive keeps the older version in its version history." },
  { id: "cloud", title: "Use the Google Drive version", text: "Replaces the design on this device with the cloud copy. A copy of your current design is kept first, named “(before cloud restore)”." },
  { id: "both", title: "Save both", text: "Keeps this design as it is and adds the cloud version as a separate design (“… (cloud copy)”). This design then gets its own new file in Google Drive." },
];

/** Both the device and the cloud copy changed since the last sync. Nothing is overwritten until the user picks. */
export function ConflictDialog() {
  const id = useSync((s) => s.conflictFor);
  const name = useSync((s) => (id ? s.names[id] : undefined));
  const open = useSync((s) => s.openConflict);
  const [busy, setBusy] = useState<ConflictChoice | null>(null);

  async function pick(choice: ConflictChoice) {
    if (!id) return;
    setBusy(choice);
    const problem = await useSync.getState().resolve(id, choice);
    setBusy(null);
    if (problem) {
      toast.error(`Couldn't resolve it: ${problem}`);
      return;
    }
    toast.success("Resolved. Both versions are still recoverable.");
    open(null);
    if (choice === "cloud" && location.pathname.includes(id)) location.reload(); // the open editor holds the old document
  }

  return (
    <Dialog open={id !== null} onOpenChange={(o) => !o && !busy && open(null)}>
      <DialogContent className="sm:max-w-lg" data-testid="conflict-dialog">
        <DialogHeader>
          <DialogTitle>“{name ?? "This design"}” changed in two places</DialogTitle>
          <DialogDescription>It was edited on this device and in Google Drive since the last sync. Choose what to keep; nothing is overwritten until you do.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {OPTIONS.map((o) => (
            <button key={o.id} type="button" disabled={busy !== null} onClick={() => void pick(o.id)} className="rounded-lg border p-3 text-left outline-none transition hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60">
              <div className="text-sm font-medium">{busy === o.id ? "Working…" : o.title}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{o.text}</div>
            </button>
          ))}
        </div>
        <Button variant="ghost" onClick={() => open(null)} disabled={busy !== null}>
          Decide later
        </Button>
      </DialogContent>
    </Dialog>
  );
}

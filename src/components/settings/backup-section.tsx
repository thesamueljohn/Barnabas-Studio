"use client";

import { Archive, Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadLocalBackup, restoreLocalBackup } from "@/lib/backup/service";
import { errorMessage } from "@/lib/tbcs/service";

/** Local backup: one ZIP of every design on this device, and restoring from one (as copies). */
export function BackupSection({ onChanged }: { onChanged?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"backup" | "restore" | null>(null);

  async function backup() {
    setBusy("backup");
    try {
      const r = await downloadLocalBackup();
      if (r.count === 0) toast.info("There are no designs to back up yet.");
      else toast.success(`Downloaded ${r.fileName} with ${r.count} design${r.count > 1 ? "s" : ""}.`);
      r.skipped.forEach((s) => toast.warning(`“${s.name}” was skipped: ${s.reason}.`, { duration: 8000 }));
      r.warnings.slice(0, 3).forEach((w) => toast.warning(w, { duration: 8000 }));
    } catch (e) {
      toast.error(errorMessage(e, "The backup couldn't be created."));
    } finally {
      setBusy(null);
    }
  }

  async function restore(file: File) {
    setBusy("restore");
    try {
      const r = await restoreLocalBackup(file);
      if (r.restored.length) toast.success(`Restored ${r.restored.length} design${r.restored.length > 1 ? "s" : ""} as new copies.`);
      r.failed.forEach((f) => toast.error(`“${f.name}” couldn't be restored: ${f.reason}`, { duration: 10_000 }));
      if (!r.restored.length && !r.failed.length) toast.info("That backup contained no designs.");
      onChanged?.();
    } catch (e) {
      toast.error(errorMessage(e, "That file couldn't be restored."), { duration: 10_000 });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Backup" className="rounded-xl border bg-card p-4" data-testid="backup-section">
      <div className="flex items-center gap-2 font-medium">
        <Archive className="size-4" aria-hidden /> Local backup
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Browser storage can be cleared by the browser or by you. A backup is one ZIP of every design and template, each as its own <code className="rounded bg-muted px-1">.tbcs</code> file with its images and fonts. Restoring adds copies and never overwrites anything. The Brand Kit and bulk jobs aren’t included.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy !== null} onClick={() => void backup()}>
          <Download /> {busy === "backup" ? "Creating backup…" : "Back up all designs"}
        </Button>
        <Button variant="outline" disabled={busy !== null} onClick={() => input.current?.click()}>
          <Upload /> {busy === "restore" ? "Restoring…" : "Restore from a backup"}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".zip,application/zip"
          aria-label="Backup file"
          data-testid="backup-input"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void restore(f);
          }}
        />
      </div>
    </section>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { HardDrive, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BackupSection } from "./backup-section";
import { CloudSection } from "./cloud-section";
import { getAssetRepository, getBulkJobRepository, getProjectRepository } from "@/lib/persistence";

interface Report {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
  projects: number;
  templates: number;
  images: number;
  fonts: number;
  googleFonts: number;
  bulkJobs: number;
  appCopy: boolean;
  model: boolean;
}

const bytes = (n: number | null) => (n === null ? "unknown" : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);

async function gather(): Promise<Report> {
  const est = (await navigator.storage?.estimate?.().catch(() => undefined)) ?? {};
  const [all, images, fonts, jobs] = await Promise.all([getProjectRepository().list(), getAssetRepository().list("image"), getAssetRepository().list("font"), getBulkJobRepository().list()]);
  const names = typeof caches === "undefined" ? [] : await caches.keys();
  return {
    usage: est.usage ?? null,
    quota: est.quota ?? null,
    persisted: (await navigator.storage?.persisted?.().catch(() => undefined)) ?? null,
    projects: all.filter((p) => p.kind !== "template").length,
    templates: all.filter((p) => p.kind === "template").length,
    images: images.length,
    fonts: new Set(fonts.filter((f) => f.fontSource !== "google").map((f) => f.name)).size,
    googleFonts: new Set(fonts.filter((f) => f.fontSource === "google").map((f) => f.name)).size,
    bulkJobs: jobs.length,
    appCopy: names.some((n) => n.startsWith("barnabas-shell-")),
    model: names.some((n) => n.startsWith("barnabas-bgremoval-")),
  };
}

/** Read-only for now: what is stored on this device, how much room is left, and whether the browser promises to keep it. */
export function StorageSettings() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    gather().then(setReport).catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn’t read storage."));
  }, []);
  useEffect(refresh, [refresh]);

  const pct = report?.usage != null && report.quota ? Math.min(100, (report.usage / report.quota) * 100) : null;

  return (
    <div>
      <header className="mb-6">
        <h2 className="font-heading text-2xl font-semibold tracking-tight">Storage</h2>
        <p className="mt-1 text-sm text-muted-foreground">Barnabas Studio keeps everything in this browser. Nothing is sent to a server, and no account is needed.</p>
      </header>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {!report && !error && <Skeleton className="h-64 w-full" aria-busy="true" />}
      {report && (
        <div className="grid gap-6">
          <section aria-label="Usage" className="rounded-xl border bg-card p-4">
            <div className="flex items-center gap-2 font-medium">
              <HardDrive className="size-4" aria-hidden /> Space used on this device
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={pct === null ? "Usage unknown" : `${pct.toFixed(1)} percent of available space used`}>
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(1, pct ?? 0)}%` }} />
            </div>
            <p className="mt-2 text-sm text-muted-foreground" data-testid="storage-usage">
              {bytes(report.usage)} of about {bytes(report.quota)} available to this site. The figure includes the saved app copy and any downloaded model.
            </p>
          </section>

          <section aria-label="Persistence" className="rounded-xl border bg-card p-4">
            <div className="flex items-center gap-2 font-medium">
              <ShieldCheck className="size-4" aria-hidden /> Protection from automatic clean-up
            </div>
            <p className="mt-2 text-sm text-muted-foreground" data-testid="storage-persisted">
              {report.persisted === null
                ? "This browser doesn't report whether storage is persistent."
                : report.persisted
                  ? "Persistent: the browser will not clear your designs when space runs low."
                  : "Not persistent: under storage pressure the browser may clear this site's data. Ask for protection, or keep backups."}
            </p>
            {report.persisted === false && (
              <Button
                className="mt-3"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const ok = await navigator.storage.persist();
                  toast[ok ? "success" : "info"](ok ? "Storage is now persistent." : "The browser declined. It usually grants this after regular use, or when the app is installed.");
                  refresh();
                }}
              >
                Ask the browser to protect my data
              </Button>
            )}
          </section>

          <section aria-label="Contents" className="rounded-xl border bg-card p-4">
            <div className="font-medium">What’s stored here</div>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3" data-testid="storage-counts">
              {[
                ["Designs", report.projects],
                ["Templates", report.templates],
                ["Uploaded images", report.images],
                ["Uploaded fonts", report.fonts],
                ["Google Fonts installed", report.googleFonts],
                ["Bulk jobs", report.bulkJobs],
              ].map(([k, v]) => (
                <div key={String(k)}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
              <div>
                <dt className="text-xs text-muted-foreground">App copy for offline use</dt>
                <dd className="text-sm font-medium">{report.appCopy ? "Saved" : "Not saved"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Background-removal model</dt>
                <dd className="text-sm font-medium">{report.model ? "Saved" : "Not downloaded"}</dd>
              </div>
            </dl>
          </section>

          <BackupSection onChanged={refresh} />
          <CloudSection />

          <section aria-label="Where it lives" className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            <div className="font-medium text-foreground">Where it lives</div>
            <p className="mt-1">
              Designs, uploads, templates, the Brand Kit and bulk jobs are in this browser’s IndexedDB database <code className="rounded bg-muted px-1">barnabas-studio</code>. The offline app copy and background-removal model are in the Cache API. Interface preferences are in <code className="rounded bg-muted px-1">localStorage</code>.
            </p>
            <p className="mt-2">Files you save with File → Save As are ordinary <code className="rounded bg-muted px-1">.tbcs</code> files on your own disk; the browser doesn’t store them.</p>
          </section>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { Boxes, FileUp, FolderOpen, Settings, LayoutTemplate, Palette, Search, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useProjects, useThumbnails } from "@/hooks/use-projects";
import type { ProjectKind } from "@/lib/document/schema";
import { OfflineStatus } from "@/components/pwa/offline-status";
import { openFromPicker } from "@/lib/tbcs/actions";
import { NewDesignSection } from "./new-design";
import { ProjectCard } from "./project-card";

type Filter = ProjectKind | "all";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "design", label: "Designs" },
  { value: "template", label: "Templates" },
  { value: "carousel", label: "Carousels" },
];

export function Dashboard() {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<Filter>("all");
  const { state, refresh } = useProjects({ search, kind });
  const thumbs = useThumbnails(state.status === "ready" ? state.items : []);
  const filtering = search.trim() !== "" || kind !== "all";

  return (
    <div className="mx-auto w-full max-w-6xl px-6 pb-20">
      <header className="flex flex-wrap items-center justify-between gap-3 py-8">
        <div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight">Barnabas Studio</h1>
          <p className="text-sm text-muted-foreground">Design once. Create endlessly.</p>
        </div>
        <nav aria-label="Library" className="flex items-center gap-2">
          <OfflineStatus />
          <Link href="/templates" className={buttonVariants({ variant: "outline" })}>
            <LayoutTemplate /> Templates
          </Link>
          <Link href="/bulk" className={buttonVariants({ variant: "outline" })}>
            <Boxes /> Bulk create
          </Link>
          <Link href="/settings/appearance" aria-label="Settings" title="Settings" className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <Settings />
          </Link>
          <button type="button" onClick={() => void openFromPicker()} className={buttonVariants({ variant: "outline" })}>
            <FileUp /> Open .tbcs file
          </button>
          <Link href="/brand" className={buttonVariants({ variant: "outline" })}>
            <Palette /> Brand Kit
          </Link>
        </nav>
      </header>

      <NewDesignSection />

      <section className="mt-12" aria-labelledby="recent-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="recent-heading" className="font-heading text-2xl font-semibold tracking-tight">
            Your designs
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <Tabs value={kind} onValueChange={(v) => setKind(v as Filter)}>
              <TabsList>
                {FILTERS.map((f) => (
                  <TabsTrigger key={f.value} value={f.value}>
                    {f.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search designs"
                aria-label="Search designs"
                className="w-56 pl-8"
              />
            </div>
          </div>
        </div>

        <div className="mt-5">
          {state.status === "loading" && (
            <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4" role="status" aria-busy="true" aria-label="Loading designs">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i}>
                  <Skeleton className="aspect-[4/3] rounded-xl" />
                  <Skeleton className="mt-3 h-4 w-2/3" />
                </div>
              ))}
            </div>
          )}
          {state.status === "error" && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <TriangleAlert className="mt-0.5 size-4 text-destructive" />
              <div className="flex-1">
                <div className="font-medium">Couldn’t load your designs</div>
                <div className="text-muted-foreground">{state.message}</div>
              </div>
              <Button size="sm" variant="outline" onClick={refresh}>
                Retry
              </Button>
            </div>
          )}
          {state.status === "ready" && state.items.length === 0 && (
            <EmptyState
              icon={<FolderOpen className="size-5" />}
              title={filtering ? "No matching designs" : "No designs yet"}
              body={
                filtering
                  ? "Try a different search or filter."
                  : "Pick a size above to create your first design. It saves automatically in this browser."
              }
            />
          )}
          {state.status === "ready" && state.items.length > 0 && (
            <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
              {state.items.map((p) => (
                <ProjectCard key={p.id} project={p} thumbnail={thumbs.get(p.id)} onChanged={refresh} />
              ))}
            </div>
          )}
        </div>
      </section>

    </div>
  );
}

function EmptyState({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-10 text-center">
      <div className="flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">{icon}</div>
      <div className="mt-3 text-sm font-medium">{title}</div>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

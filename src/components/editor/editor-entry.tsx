"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { useRouteId } from "@/components/pwa/use-route-id";

export function EditorSkeleton() {
  return (
    <div className="flex h-screen flex-col" role="status" aria-busy="true" aria-label="Loading editor">
      <Skeleton className="h-12 rounded-none" />
      <div className="flex flex-1">
        <Skeleton className="w-16 rounded-none" />
        <div className="flex-1 bg-pasteboard" />
        <Skeleton className="w-72 rounded-none" />
      </div>
    </div>
  );
}

// The editor touches IndexedDB and (from Phase 2) Konva, so it is client-only.
const EditorLoader = dynamic(() => import("./editor-loader").then((m) => m.EditorLoader), {
  ssr: false,
  loading: () => <EditorSkeleton />,
});

export function EditorEntry({ id }: { id: string }) {
  return <EditorLoader id={useRouteId(id, "design")} />;
}

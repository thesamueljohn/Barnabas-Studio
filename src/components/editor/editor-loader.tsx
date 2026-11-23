"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileWarning, SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DocumentError } from "@/lib/document/migrations";
import { useActiveEditor } from "@/lib/editor/active";
import { createEditorStore, type EditorStore } from "@/lib/editor/store";
import { useAssets } from "@/lib/assets/store";
import { useBrandKit } from "@/lib/brand/store";
import { getProjectRepository, getThumbnailRepository } from "@/lib/persistence";
import { startThumbnailSync } from "@/lib/export/thumbnails";
import { EditorSkeleton } from "./editor-entry";
import { EditorProvider } from "./editor-context";
import { EditorShell } from "./editor-shell";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string; corrupted: boolean }
  | { status: "ready"; store: EditorStore };

/** Re-mounts per design id so each load starts from a clean "loading" state. */
export function EditorLoader({ id }: { id: string }) {
  return <LoadedEditor key={id} id={id} />;
}

function LoadedEditor({ id }: { id: string }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    let store: EditorStore | null = null;
    let stopThumbs: (() => void) | null = null;
    const repo = getProjectRepository();

    const flush = () => void store?.getState().flush();
    const onVisibility = () => document.visibilityState === "hidden" && flush();

    // The Brand Kit only adds swatches and styles; a failure there must not block editing.
    void useBrandKit.getState().load();
    // Load the upload library first so custom fonts are registered before text is measured.
    Promise.all([repo.get(id), useAssets.getState().load()])
      .then(([project]) => {
        if (cancelled) return;
        if (!project) return setState({ status: "missing" });
        store = createEditorStore(project, repo);
        stopThumbs = startThumbnailSync(store, getThumbnailRepository());
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("pagehide", flush);
        useActiveEditor.getState().set(store);
        setState({ status: "ready", store });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: e instanceof Error ? e.message : "Could not open this design.",
          corrupted: e instanceof DocumentError,
        });
      });

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      stopThumbs?.();
      if (store && useActiveEditor.getState().store === store) useActiveEditor.getState().set(null);
      flush();
    };
  }, [id]);

  if (state.status === "loading") return <EditorSkeleton />;
  if (state.status === "missing") {
    return (
      <Notice
        icon={<SearchX className="size-6" />}
        title="Design not found"
        body="It may have been deleted, or it was created in a different browser."
      />
    );
  }
  if (state.status === "error") {
    return (
      <Notice
        icon={<FileWarning className="size-6" />}
        title={state.corrupted ? "This design can’t be opened" : "Couldn’t load the design"}
        body={state.message}
      />
    );
  }
  return (
    <EditorProvider value={state.store}>
      <EditorShell />
    </EditorProvider>
  );
}

function Notice({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div role="alert" className="flex h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">{icon}</div>
      <h1 className="font-heading text-xl font-semibold">{title}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
      <Link href="/" className={buttonVariants({ variant: "default" })}>
        Back to dashboard
      </Link>
    </div>
  );
}

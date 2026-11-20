"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssets } from "@/lib/assets/store";
import { getAssetRepository, type AssetMeta } from "@/lib/persistence";
import { cn } from "@/lib/utils";
import { DND_MIME, type InsertDescriptor } from "@/lib/editor/insert";

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,.svg";

export function AssetThumb({ asset, className }: { asset: AssetMeta; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked = false;
    let objectUrl: string | null = null;
    void getAssetRepository()
      .get(asset.id)
      .then((rec) => {
        if (!rec || revoked) return;
        objectUrl = URL.createObjectURL(rec.blob);
        setUrl(objectUrl);
      });
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset.id]);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- blob: URLs can't go through next/image
    <img src={url} alt={asset.name} draggable={false} className={cn("size-full object-contain", className)} />
  ) : (
    <div className="flex size-full items-center justify-center text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
    </div>
  );
}

/** Upload button that also accepts multiple files. */
export function UploadButton({ onFiles, accept = IMAGE_ACCEPT, children, className }: { onFiles: (files: File[]) => void; accept?: string; children: React.ReactNode; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        hidden
        data-testid="upload-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <Button variant="outline" className={className} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  );
}

export function AssetGrid({
  onPick,
  onDelete,
  draggable,
  emptyHint = "Upload PNG, JPEG, WebP or SVG files to reuse them across designs.",
}: {
  onPick: (asset: AssetMeta) => void;
  onDelete?: (asset: AssetMeta) => void;
  draggable?: boolean;
  emptyHint?: string;
}) {
  const images = useAssets((s) => s.images);
  const status = useAssets((s) => s.status);
  const error = useAssets((s) => s.error);
  const load = useAssets((s) => s.load);

  useEffect(() => {
    if (status === "idle") void load();
  }, [status, load]);

  if (status === "error") {
    return (
      <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
        <div>{error}</div>
        <Button size="sm" variant="outline" className="mt-2" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }
  if (status !== "ready") return <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="aspect-square animate-pulse rounded-lg bg-muted" />)}</div>;
  if (images.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
        <ImagePlus className="mb-2 size-5" />
        {emptyHint}
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-2" data-testid="asset-grid">
      {images.map((a) => (
        <li key={a.id} className="group relative">
          <button
            type="button"
            aria-label={`Use ${a.name}`}
            draggable={draggable}
            onDragStart={(e) => {
              const d: InsertDescriptor = { type: "asset", assetId: a.id, name: a.name, width: a.width ?? 512, height: a.height ?? 512 };
              e.dataTransfer.setData(DND_MIME, JSON.stringify(d));
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => onPick(a)}
            className="aspect-square w-full overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#f3f3f3_0_25%,#fff_0_50%)] bg-[length:12px_12px] p-1 transition outline-none hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <AssetThumb asset={a} />
          </button>
          {onDelete && (
            <button
              type="button"
              aria-label={`Delete ${a.name}`}
              onClick={() => onDelete(a)}
              className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-md bg-card/90 text-muted-foreground opacity-0 shadow-sm transition group-focus-within:opacity-100 group-hover:opacity-100 hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { useAssets } from "@/lib/assets/store";
import { addElements } from "@/lib/editor/actions";
import { placeImage } from "@/lib/editor/images";
import { insertDescriptor } from "@/lib/editor/insert";
import { setPageBackground } from "@/lib/editor/commands/project";
import type { AssetMeta } from "@/lib/persistence";
import { AssetGrid, UploadButton } from "../asset-grid";
import { useEditorStore } from "../editor-context";

export function useImageActions() {
  const store = useEditorStore();
  const addImages = useAssets((s) => s.addImages);

  const place = (a: AssetMeta, options: { fullBleed?: boolean } = {}) =>
    options.fullBleed
      ? insertDescriptor(store, { type: "asset", assetId: a.id, name: a.name, width: a.width ?? 512, height: a.height ?? 512, ...options })
      : void placeImage(store, a);

  const setBackground = (a: AssetMeta) => {
    const s = store.getState();
    s.dispatch(setPageBackground(s.activePageId, { kind: "image", assetId: a.id }));
  };

  /** Import files, then run `then` on each newly imported asset. */
  const importThen = async (files: File[], then: (a: AssetMeta) => void) => {
    const added = await addImages(files);
    added.forEach(then);
    if (added.length) toast.success(added.length === 1 ? `Added “${added[0]!.name}”.` : `Added ${added.length} images.`);
  };

  return { place, setBackground, importThen, addElements };
}

export function UploadsPanel() {
  const { place } = useImageActions();
  const remove = useAssets((s) => s.remove);
  const addImages = useAssets((s) => s.addImages);
  const [over, setOver] = useState(false);

  return (
    <div
      className="grid gap-4"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          void addImages(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <UploadButton onFiles={(files) => void addImages(files)} className="w-full">
        <Upload /> Upload images
      </UploadButton>
      <p className="text-xs text-muted-foreground">PNG, JPEG, WebP or SVG, up to 25 MB. Drop files here too. Large photos are resized to 4096 px.</p>
      <div className={over ? "rounded-lg ring-2 ring-primary/50" : undefined}>
        <AssetGrid draggable onPick={(a) => place(a)} onDelete={(a) => void remove(a)} />
      </div>
      <p className="text-[11px] text-muted-foreground">Click an image to add it (or to fill a selected frame), or drag it onto the canvas or onto a frame. You can also paste or drop image files. Deleting a file here makes any design using it show “Image unavailable”.</p>
    </div>
  );
}

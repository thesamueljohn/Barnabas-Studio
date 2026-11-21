"use client";

import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAssets } from "@/lib/assets/store";
import { fillShapeWithImage } from "@/lib/editor/commands/elements";
import { AssetGrid, UploadButton } from "../asset-grid";
import type { LineElement, ShapeElement } from "@/lib/document/schema";
import { Switch } from "@/components/ui/switch";
import { patchSelection } from "@/lib/editor/actions";
import { useEditorStore } from "../editor-context";
import { ColorField, Section, SliderField } from "./fields";

export function ShapeSection({ element }: { element: ShapeElement }) {
  const store = useEditorStore();
  const patch = (p: Partial<ShapeElement>, key: string) => patchSelection(store, p, `${key}:${element.id}`);
  const maxRadius = Math.floor(Math.min(element.width, element.height) / 2);
  const [pickOpen, setPickOpen] = useState(false);
  const addImages = useAssets((s) => s.addImages);
  const fill = (asset: { id: string; name: string }) => {
    const s = store.getState();
    s.dispatch(fillShapeWithImage(s.activePageId, element.id, { assetId: asset.id, name: asset.name }));
    setPickOpen(false);
  };
  return (
    <Section title={element.frame ? "Photo frame" : "Shape"}>
      <Button variant="outline" size="sm" disabled={element.locked} onClick={() => setPickOpen(true)}>
        <ImagePlus /> Fill with image
      </Button>
      <Dialog open={pickOpen} onOpenChange={setPickOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Fill with image</DialogTitle>
            <DialogDescription>The shape becomes a picture of the same size. Your original upload isn’t changed.</DialogDescription>
          </DialogHeader>
          <UploadButton
            onFiles={async (files) => {
              const [first] = await addImages(files.slice(0, 1));
              if (first) fill(first);
            }}
          >
            Upload a new image
          </UploadButton>
          <div className="max-h-72 overflow-y-auto">
            <AssetGrid onPick={fill} />
          </div>
        </DialogContent>
      </Dialog>
      <ColorField label="Fill" value={element.fill} onChange={(fill) => patch({ fill }, "fill")} />
      <ColorField label="Border colour" value={element.stroke} onChange={(stroke) => patch({ stroke }, "stroke")} />
      <SliderField label="Border width" value={element.strokeWidth} min={0} max={40} onChange={(strokeWidth) => patch({ strokeWidth }, "sw")} format={(n) => `${n}px`} />
      {element.shape === "rect" && (
        <SliderField label="Corner radius" value={Math.min(element.cornerRadius, maxRadius)} min={0} max={Math.max(1, maxRadius)} onChange={(cornerRadius) => patch({ cornerRadius }, "cr")} format={(n) => `${n}px`} />
      )}
    </Section>
  );
}

export function LineSection({ element }: { element: LineElement }) {
  const store = useEditorStore();
  const patch = (p: Partial<LineElement>, key: string) => patchSelection(store, p, `${key}:${element.id}`);
  return (
    <Section title="Line">
      <ColorField label="Colour" value={element.stroke} onChange={(stroke) => patch({ stroke }, "stroke")} />
      {/* Height tracks thickness so the transform box hugs the line. */}
      <SliderField label="Thickness" value={element.strokeWidth} min={1} max={60} onChange={(strokeWidth) => patch({ strokeWidth, height: strokeWidth }, "sw")} format={(n) => `${n}px`} />
      <label className="flex items-center justify-between text-sm">
        Arrow head
        <Switch aria-label="Arrow head" checked={element.arrowHead} onCheckedChange={(arrowHead) => patch({ arrowHead }, "ah")} />
      </label>
    </Section>
  );
}

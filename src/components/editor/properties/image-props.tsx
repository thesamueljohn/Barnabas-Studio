"use client";

import { useState } from "react";
import { Crop, Replace } from "lucide-react";
import { loadAssetImage } from "@/lib/assets/imageCache";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAssets } from "@/lib/assets/store";
import type { ImageElement } from "@/lib/document/schema";
import { patchSelection } from "@/lib/editor/actions";
import { AssetGrid, UploadButton } from "../asset-grid";
import { useEditorStore } from "../editor-context";
import { BackgroundSection } from "./background-section";
import { NumberField, Section, Segmented, SliderField } from "./fields";

type FrameKind = "rect" | "rounded" | "circle" | "ellipse";

export function ImageSection({ element }: { element: ImageElement }) {
  const store = useEditorStore();
  const addImages = useAssets((s) => s.addImages);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const patch = (p: Partial<ImageElement>, key?: string) => patchSelection(store, p, key && `${key}:${element.id}`);
  const fit = element.fit ?? "cover";
  const zoomable = fit !== "stretch";
  const round = element.frame === "ellipse";
  const frameKind: FrameKind = round ? (Math.abs(element.width - element.height) < 1 ? "circle" : "ellipse") : (element.cornerRadius ?? 0) > 0 ? "rounded" : "rect";

  function setFrameShape(kind: FrameKind) {
    const side = Math.min(element.width, element.height);
    if (kind === "rect") patch({ frame: "rect", cornerRadius: 0 });
    else if (kind === "rounded") patch({ frame: "rect", cornerRadius: Math.round(side * 0.12) });
    else if (kind === "ellipse") patch({ frame: "ellipse", cornerRadius: 0, lockAspect: false, ...(Math.abs(element.width - element.height) < 1 ? { height: Math.round(element.width * 0.75) } : {}) }); // a square one would still read as a circle
    else patch({ frame: "ellipse", cornerRadius: 0, width: side, height: side, lockAspect: true });
  }

  /** Undo cropping, zooming and the frame's squashed proportions: the picture as uploaded, at the current width. */
  async function restoreOriginal() {
    const loaded = await loadAssetImage(element.assetId);
    patch({
      crop: undefined,
      fit: "cover",
      zoom: 1,
      focusX: 0.5,
      focusY: 0.5,
      ...(loaded ? { height: Math.max(1, Math.round((element.width * loaded.height) / loaded.width * 100) / 100) } : {}),
    });
  }

  return (
    <>
      <Section title="Image">
        <Button variant="outline" onClick={() => setReplaceOpen(true)}>
          <Replace /> Replace image
        </Button>
        <Dialog open={replaceOpen} onOpenChange={setReplaceOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Replace image</DialogTitle>
              <DialogDescription>The frame, position and styling stay the same.</DialogDescription>
            </DialogHeader>
            <UploadButton
              onFiles={async (files) => {
                const [first] = await addImages(files.slice(0, 1));
                if (first) {
                  patch({ assetId: first.id });
                  setReplaceOpen(false);
                }
              }}
            >
              Upload a new image
            </UploadButton>
            <div className="max-h-72 overflow-y-auto">
              <AssetGrid
                onPick={(a) => {
                  patch({ assetId: a.id });
                  setReplaceOpen(false);
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      </Section>

      <Section title="Crop & frame">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => store.getState().setCropping(element.id)}>
            <Crop /> Crop
          </Button>
          <Button variant="ghost" size="sm" disabled={!element.crop} onClick={() => patch({ crop: undefined, fit: "cover", zoom: 1, focusX: 0.5, focusY: 0.5 })}>
            Reset crop
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void restoreOriginal()}>
            Restore original
          </Button>
        </div>
        <Segmented
          label="Frame shape"
          value={frameKind}
          onChange={setFrameShape}
          options={[
            { value: "rect", label: "Rect", title: "Rectangle frame" },
            { value: "rounded", label: "Rounded", title: "Rounded rectangle frame" },
            { value: "circle", label: "Circle", title: "Circle frame" },
            { value: "ellipse", label: "Oval", title: "Ellipse frame" },
          ]}
        />
      </Section>

      <Section title="Fit & zoom">
        <Segmented
          label="Fit"
          value={fit}
          onChange={(v) => patch({ fit: v, ...(v === "stretch" ? { zoom: 1, focusX: 0.5, focusY: 0.5 } : {}) })}
          options={[
            { value: "cover", label: "Fill", title: "Fill frame (crop overflow)" },
            { value: "contain", label: "Fit", title: "Fit inside frame" },
            { value: "stretch", label: "Stretch", title: "Stretch to frame" },
          ]}
        />
        {zoomable && (
          <>
            <SliderField label="Zoom" value={element.zoom ?? 1} min={1} max={4} step={0.05} format={(n) => `${n.toFixed(2)}×`} onChange={(zoom) => patch({ zoom }, "zoom")} />
            <SliderField label="Pan horizontally" value={Math.round((element.focusX ?? 0.5) * 100)} min={0} max={100} format={(n) => `${n}%`} onChange={(n) => patch({ focusX: n / 100 }, "fx")} />
            <SliderField label="Pan vertically" value={Math.round((element.focusY ?? 0.5) * 100)} min={0} max={100} format={(n) => `${n}%`} onChange={(n) => patch({ focusY: n / 100 }, "fy")} />
          </>
        )}
        <NumberField label="Corner radius" value={element.cornerRadius ?? 0} min={0} suffix="px" onCommit={(cornerRadius) => patch({ cornerRadius })} />
      </Section>

      <BackgroundSection element={element} />

      <Section title="Filters">
        <SliderField label="Brightness" value={Math.round((element.brightness ?? 0) * 100)} min={-100} max={100} format={(n) => `${n}`} onChange={(n) => patch({ brightness: n / 100 }, "br")} />
        <SliderField label="Contrast" value={element.contrast ?? 0} min={-100} max={100} onChange={(contrast) => patch({ contrast }, "co")} />
        <SliderField label="Blur" value={element.blur ?? 0} min={0} max={40} onChange={(blur) => patch({ blur }, "bl")} />
        <label className="flex items-center justify-between text-sm">
          Black &amp; white
          <Switch aria-label="Black and white" checked={Boolean(element.grayscale)} onCheckedChange={(grayscale) => patch({ grayscale })} />
        </label>
      </Section>
    </>
  );
}

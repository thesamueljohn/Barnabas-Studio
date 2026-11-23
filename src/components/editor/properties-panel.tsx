"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { setPageBackground } from "@/lib/editor/commands/project";
import { selectActivePage } from "@/lib/editor/selectors";
import { useAssets } from "@/lib/assets/store";
import { useEditor, useEditorStore } from "./editor-context";
import { ArrangeSection } from "./properties/arrange";
import { ColorField, Section } from "./properties/fields";
import { ImageSection } from "./properties/image-props";
import { LayersPanel } from "./properties/layers-panel";
import { OpacitySection, PositionSection } from "./properties/position";
import { LineSection, ShapeSection } from "./properties/shape-props";
import { TextSection } from "./properties/text-props";
import { useSelectedElements } from "./use-selection";

function PageSection() {
  const store = useEditorStore();
  const page = useEditor(selectActivePage);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const images = useAssets((s) => s.images);
  const color = page.background.kind === "color" ? page.background.color : "#ffffff";
  const bgAsset = page.background.kind === "image" ? images.find((a) => a.id === (page.background as { assetId: string }).assetId) : null;

  return (
    <>
      <Section title="Page">
        <ColorField
          label="Background colour"
          value={color}
          onChange={(hex) => store.getState().dispatch(setPageBackground(page.id, { kind: "color", color: hex }), { coalesceKey: `bg:${page.id}` })}
        />
        {page.background.kind === "image" && (
          <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
            <span className="truncate">Image: {bgAsset?.name ?? "unavailable"}</span>
            <Button size="icon-xs" variant="ghost" aria-label="Remove background image" onClick={() => store.getState().dispatch(setPageBackground(page.id, { kind: "color", color: "#ffffff" }))}>
              <X />
            </Button>
          </div>
        )}
        <p className="text-sm text-muted-foreground tabular-nums">
          Canvas {width} × {height} px
        </p>
      </Section>
      <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">Select an element to edit it, or drag on empty space to select several. Double-click text to type.</p>
    </>
  );
}

function ElementSections() {
  const elements = useSelectedElements();
  const first = elements[0];
  if (!first) return <PageSection />;
  const single = elements.length === 1 ? first : null;
  const sameType = elements.every((e) => e.type === first.type);

  return (
    <>
      <ArrangeSection elements={elements} />
      {single && <PositionSection element={single} />}
      {single?.type === "text" && <TextSection element={single} />}
      {single?.type === "shape" && <ShapeSection element={single} />}
      {single?.type === "line" && <LineSection element={single} />}
      {single?.type === "image" && <ImageSection element={single} />}
      {!single && sameType && <p className="py-3 text-xs text-muted-foreground">Select a single element to edit its style.</p>}
      <OpacitySection elements={elements} />
    </>
  );
}

export function PropertiesPanel({ width }: { width: number }) {
  const store = useEditorStore();
  const count = useEditor((s) => s.selectedIds.length);
  const tab = useEditor((s) => s.inspectorTab);
  return (
    <aside aria-label="Properties" style={{ width }} className="hidden shrink-0 overflow-y-auto border-l bg-card p-4 lg:block">
      <Tabs value={tab} onValueChange={(v) => store.getState().setInspectorTab(v as "design" | "layers")}>
        <TabsList className="w-full">
          <TabsTrigger value="design">{count ? "Design" : "Page"}</TabsTrigger>
          <TabsTrigger value="layers">Layers</TabsTrigger>
        </TabsList>
        <TabsContent value="design" className="mt-3">
          <ElementSections />
        </TabsContent>
        <TabsContent value="layers" className="mt-3">
          <LayersPanel />
        </TabsContent>
      </Tabs>
    </aside>
  );
}

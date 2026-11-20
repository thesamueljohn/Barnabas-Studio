"use client";

import type { LineElement, ShapeElement } from "@/lib/document/schema";
import { Switch } from "@/components/ui/switch";
import { patchSelection } from "@/lib/editor/actions";
import { useEditorStore } from "../editor-context";
import { ColorField, Section, SliderField } from "./fields";

export function ShapeSection({ element }: { element: ShapeElement }) {
  const store = useEditorStore();
  const patch = (p: Partial<ShapeElement>, key: string) => patchSelection(store, p, `${key}:${element.id}`);
  const maxRadius = Math.floor(Math.min(element.width, element.height) / 2);
  return (
    <Section title="Shape">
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

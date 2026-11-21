"use client";

import type { DesignElement } from "@/lib/document/schema";
import { patchSelection } from "@/lib/editor/actions";
import { Link2, Link2Off } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { hasFreeHeight, isAspectLocked, resizePatch } from "@/lib/editor/aspect";
import { useEditorStore } from "../editor-context";
import { NumberField, Section, SliderField } from "./fields";

export function PositionSection({ element }: { element: DesignElement }) {
  const store = useEditorStore();
  const key = `pos:${element.id}`;
  // Text and lines size themselves vertically from their content / stroke.
  const autoHeight = !hasFreeHeight(element);
  const locked = isAspectLocked(element);

  return (
    <Section title="Position & size">
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="X" value={element.x} suffix="px" onCommit={(x) => patchSelection(store, { x }, key)} />
        <NumberField label="Y" value={element.y} suffix="px" onCommit={(y) => patchSelection(store, { y }, key)} />
        <NumberField label="Width" value={element.width} min={1} suffix="px" onCommit={(width) => patchSelection(store, (el) => resizePatch(el, { width }), key)} />
        {autoHeight ? (
          <NumberField label="Height" value={element.height} suffix="px" onCommit={() => undefined} mixed={false} />
        ) : (
          <NumberField label="Height" value={element.height} min={1} suffix="px" onCommit={(height) => patchSelection(store, (el) => resizePatch(el, { height }), key)} />
        )}
        <NumberField label="Rotation" value={element.rotation} min={-360} max={360} suffix="°" onCommit={(rotation) => patchSelection(store, { rotation }, key)} />
      </div>
      {!autoHeight && (
        <label className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-1.5">
            {locked ? <Link2 className="size-4" aria-hidden /> : <Link2Off className="size-4 text-muted-foreground" aria-hidden />} Lock aspect ratio
          </span>
          <Switch aria-label="Lock aspect ratio" checked={locked} onCheckedChange={(lockAspect) => patchSelection(store, { lockAspect })} />
        </label>
      )}
    </Section>
  );
}

export function OpacitySection({ elements }: { elements: DesignElement[] }) {
  const store = useEditorStore();
  const value = elements[0]?.opacity ?? 1;
  return (
    <Section title="Appearance">
      <SliderField
        label="Opacity"
        value={Math.round(value * 100)}
        min={0}
        max={100}
        format={(n) => `${n}%`}
        onChange={(n) => patchSelection(store, { opacity: n / 100 }, `opacity:${elements.map((e) => e.id).join(",")}`)}
      />
    </Section>
  );
}

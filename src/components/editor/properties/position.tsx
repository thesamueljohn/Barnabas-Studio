"use client";

import type { DesignElement } from "@/lib/document/schema";
import { patchSelection } from "@/lib/editor/actions";
import { useEditorStore } from "../editor-context";
import { NumberField, Section, SliderField } from "./fields";

export function PositionSection({ element }: { element: DesignElement }) {
  const store = useEditorStore();
  const key = `pos:${element.id}`;
  // Text and lines size themselves vertically from their content / stroke.
  const autoHeight = element.type === "text" || element.type === "line";

  return (
    <Section title="Position & size">
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="X" value={element.x} suffix="px" onCommit={(x) => patchSelection(store, { x }, key)} />
        <NumberField label="Y" value={element.y} suffix="px" onCommit={(y) => patchSelection(store, { y }, key)} />
        <NumberField label="Width" value={element.width} min={1} suffix="px" onCommit={(width) => patchSelection(store, { width }, key)} />
        {autoHeight ? (
          <NumberField label="Height" value={element.height} suffix="px" onCommit={() => undefined} mixed={false} />
        ) : (
          <NumberField label="Height" value={element.height} min={1} suffix="px" onCommit={(height) => patchSelection(store, { height }, key)} />
        )}
        <NumberField label="Rotation" value={element.rotation} min={-360} max={360} suffix="°" onCommit={(rotation) => patchSelection(store, { rotation }, key)} />
      </div>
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

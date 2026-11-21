"use client";

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Eraser, Italic, TriangleAlert, Underline } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeOverflow, textOverflow } from "@/lib/text/overflow";
import { runsOf } from "@/lib/text/runs";
import { Switch } from "@/components/ui/switch";
import type { TextElement } from "@/lib/document/schema";
import { patchSelection } from "@/lib/editor/actions";
import { useEditor, useEditorStore } from "../editor-context";
import { IconAction } from "../icon-action";
import { FontSelect } from "./font-select";
import { ColorField, NativeSelect, NumberField, Section, Segmented, SliderField } from "./fields";

const WEIGHTS = [
  { value: 300, label: "Light" },
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Extra bold" },
];

const DEFAULT_SHADOW = { color: "#000000", blur: 12, offsetX: 0, offsetY: 4, opacity: 0.35 };

export function TextSection({ element }: { element: TextElement }) {
  const store = useEditorStore();
  const patch = (p: Partial<TextElement>, key?: string) => patchSelection(store, p, key && `${key}:${element.id}`);
  const shadow = element.shadow;
  const pageWidth = useEditor((s) => s.project.width);
  const pageHeight = useEditor((s) => s.project.height);
  const overflow = textOverflow(element, { width: pageWidth, height: pageHeight });

  return (
    <>
      <Section title="Text">
        <FontSelect value={element.fontFamily} onChange={(fontFamily) => patch({ fontFamily })} />
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Font size" value={element.fontSize} min={4} max={1000} suffix="px" onCommit={(fontSize) => patch({ fontSize }, "fs")} />
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>Weight</span>
            <NativeSelect label="Weight" value={String(element.fontWeight)} onChange={(v) => patch({ fontWeight: Number(v) })}>
              {WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </NativeSelect>
          </label>
        </div>
        <div className="flex items-center gap-1">
          <IconAction label="Bold" pressed={element.fontWeight >= 700} onClick={() => patch({ fontWeight: element.fontWeight >= 700 ? 400 : 700 })}><Bold /></IconAction>
          <IconAction label="Italic" pressed={element.italic} onClick={() => patch({ italic: !element.italic })}><Italic /></IconAction>
          <IconAction label="Underline" pressed={element.underline} onClick={() => patch({ underline: !element.underline })}><Underline /></IconAction>
          <div className="ml-auto w-36">
            <Segmented
              label="Alignment"
              value={element.align}
              onChange={(align) => patch({ align })}
              options={[
                { value: "left", title: "Align text left", label: <AlignLeft className="size-3.5" /> },
                { value: "center", title: "Align text center", label: <AlignCenter className="size-3.5" /> },
                { value: "right", title: "Align text right", label: <AlignRight className="size-3.5" /> },
                { value: "justify", title: "Justify text", label: <AlignJustify className="size-3.5" /> },
              ]}
            />
          </div>
        </div>
        <ColorField label="Text colour" value={element.color} onChange={(color) => patch({ color }, "color")} />
        <p className="text-[11px] leading-relaxed text-muted-foreground">To style just one word, double-click the text, select the word and use the formatting bar.</p>
        {element.runs && runsOf(element) && (
          <Button variant="outline" size="sm" onClick={() => patch({ runs: undefined })}>
            <Eraser /> Clear partial formatting
          </Button>
        )}
        {overflow && (
          <div role="alert" data-testid="text-overflow" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>{describeOverflow(overflow)}</span>
          </div>
        )}
      </Section>

      <Section title="Spacing">
        <SliderField label="Line spacing" value={element.lineHeight} min={0.8} max={2.5} step={0.05} format={(n) => n.toFixed(2)} onChange={(lineHeight) => patch({ lineHeight }, "lh")} />
        <SliderField label="Letter spacing" value={element.letterSpacing} min={-5} max={40} step={0.5} format={(n) => `${n}px`} onChange={(letterSpacing) => patch({ letterSpacing }, "ls")} />
      </Section>

      <Section title="Effects">
        <label className="flex items-center justify-between text-sm">
          Shadow
          <Switch aria-label="Shadow" checked={Boolean(shadow)} onCheckedChange={(on) => patch({ shadow: on ? DEFAULT_SHADOW : undefined })} />
        </label>
        {shadow && (
          <div className="grid gap-3">
            <ColorField label="Shadow colour" value={shadow.color} onChange={(color) => patch({ shadow: { ...shadow, color } }, "shc")} />
            <SliderField label="Blur" value={shadow.blur} min={0} max={60} onChange={(blur) => patch({ shadow: { ...shadow, blur } }, "shb")} />
            <SliderField label="Offset" value={shadow.offsetY} min={-40} max={40} onChange={(offsetY) => patch({ shadow: { ...shadow, offsetY, offsetX: Math.round(offsetY / 2) } }, "sho")} />
            <SliderField label="Shadow opacity" value={Math.round(shadow.opacity * 100)} min={0} max={100} format={(n) => `${n}%`} onChange={(n) => patch({ shadow: { ...shadow, opacity: n / 100 } }, "shop")} />
          </div>
        )}
      </Section>
    </>
  );
}

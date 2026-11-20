"use client";

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, Underline } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useAssets } from "@/lib/assets/store";
import type { TextElement } from "@/lib/document/schema";
import { patchSelection } from "@/lib/editor/actions";
import { FONT_CATALOG } from "@/lib/fonts/catalog";
import { SYSTEM_FONTS } from "@/lib/fonts/registry";
import { useEditorStore } from "../editor-context";
import { IconAction } from "../icon-action";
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
  const customFonts = useAssets((s) => s.fonts);
  const patch = (p: Partial<TextElement>, key?: string) => patchSelection(store, p, key && `${key}:${element.id}`);
  const shadow = element.shadow;
  const fontKnown = FONT_CATALOG.some((f) => f.label === element.fontFamily) || (SYSTEM_FONTS as readonly string[]).includes(element.fontFamily) || customFonts.some((f) => f.name === element.fontFamily);

  return (
    <>
      <Section title="Text">
        <NativeSelect label="Font" value={element.fontFamily} onChange={(fontFamily) => patch({ fontFamily })}>
          {!fontKnown && <option value={element.fontFamily}>{element.fontFamily} (unavailable)</option>}
          {(["sans", "serif", "display", "script"] as const).map((cat) => (
            <optgroup key={cat} label={cat[0]!.toUpperCase() + cat.slice(1)}>
              {FONT_CATALOG.filter((f) => f.category === cat).map((f) => (
                <option key={f.label} value={f.label}>{f.label}</option>
              ))}
            </optgroup>
          ))}
          <optgroup label="System">
            {SYSTEM_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
          </optgroup>
          {customFonts.length > 0 && (
            <optgroup label="Your fonts">
              {customFonts.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
            </optgroup>
          )}
        </NativeSelect>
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

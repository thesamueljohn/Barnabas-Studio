"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setPageBackground } from "@/lib/editor/commands/project";
import { useEditor, useEditorStore } from "./editor-context";

const HEX = /^#([0-9a-fA-F]{6})$/;

function ColorField({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  // `draft` holds in-progress typing; null means "show the committed value".
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;

  function commitText() {
    const normalized = text.startsWith("#") ? text : `#${text}`;
    if (HEX.test(normalized)) onChange(normalized.toLowerCase());
    setDraft(null);
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label="Background colour picker"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
      />
      <Input
        aria-label="Background colour hex"
        value={text}
        maxLength={7}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitText}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="font-mono uppercase"
      />
    </div>
  );
}

export function PropertiesPanel() {
  const store = useEditorStore();
  const page = useEditor((s) => s.project.pages.find((p) => p.id === s.activePageId) ?? s.project.pages[0]!);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const color = page.background.kind === "color" ? page.background.color : "#ffffff";

  return (
    <aside aria-label="Properties" className="hidden w-72 shrink-0 overflow-y-auto border-l bg-card p-4 lg:block">
      <h2 className="font-heading text-lg font-semibold">Page</h2>
      <div className="mt-4 grid gap-4">
        <div className="grid gap-1.5">
          <Label>Background</Label>
          <ColorField
            value={color}
            onChange={(hex) =>
              store.getState().dispatch(setPageBackground(page.id, { kind: "color", color: hex }), {
                coalesceKey: `bg:${page.id}`,
              })
            }
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Canvas size</Label>
          <p className="text-sm text-muted-foreground tabular-nums">
            {width} × {height} px
          </p>
        </div>
      </div>
      <p className="mt-6 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
        Select an element to edit its text, fill, position and more. Element editing arrives in Phase 2.
      </p>
    </aside>
  );
}

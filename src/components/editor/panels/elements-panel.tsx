"use client";

import { ArrowRight, Circle, Minus, RectangleHorizontal, Square, SquareRoundCorner } from "lucide-react";
import { DND_MIME, insertDescriptor, type InsertDescriptor } from "@/lib/editor/insert";
import { useEditorStore } from "../editor-context";

const ITEMS: { label: string; icon: React.ReactNode; descriptor: InsertDescriptor }[] = [
  { label: "Rectangle", icon: <Square />, descriptor: { type: "shape", preset: "rect" } },
  { label: "Rounded rectangle", icon: <SquareRoundCorner />, descriptor: { type: "shape", preset: "rounded" } },
  { label: "Circle", icon: <Circle />, descriptor: { type: "shape", preset: "circle" } },
  { label: "Ellipse", icon: <RectangleHorizontal className="scale-y-75" />, descriptor: { type: "shape", preset: "ellipse" } },
  { label: "Line", icon: <Minus />, descriptor: { type: "line", arrow: false } },
  { label: "Arrow", icon: <ArrowRight />, descriptor: { type: "line", arrow: true } },
];

export function PaletteButton({ label, icon, descriptor }: { label: string; icon?: React.ReactNode; descriptor: InsertDescriptor }) {
  const store = useEditorStore();
  return (
    <button
      type="button"
      draggable
      aria-label={`Add ${label}`}
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_MIME, JSON.stringify(descriptor));
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => insertDescriptor(store, descriptor)}
      className="flex aspect-square flex-col items-center justify-center gap-2 rounded-lg border bg-card text-xs text-muted-foreground transition outline-none hover:border-primary/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-6"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

const FRAMES: { label: string; icon: React.ReactNode; descriptor: InsertDescriptor }[] = [
  { label: "Photo frame", icon: <Square />, descriptor: { type: "frame", preset: "rect" } },
  { label: "Rounded photo frame", icon: <SquareRoundCorner />, descriptor: { type: "frame", preset: "rounded" } },
  { label: "Round photo frame", icon: <Circle />, descriptor: { type: "frame", preset: "circle" } },
  { label: "Oval photo frame", icon: <RectangleHorizontal className="scale-y-75" />, descriptor: { type: "frame", preset: "ellipse" } },
];

export function ElementsPanel() {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Click to add, or drag onto the canvas.</p>
      <div className="grid grid-cols-3 gap-2">
        {ITEMS.map((i) => (
          <PaletteButton key={i.label} {...i} />
        ))}
      </div>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Photo frames</h3>
      <p className="-mt-2 text-xs text-muted-foreground">Add a frame, then drop an image on it (or select it and click an upload) to fill it.</p>
      <div className="grid grid-cols-2 gap-2">
        {FRAMES.map((i) => (
          <PaletteButton key={i.label} {...i} />
        ))}
      </div>
    </div>
  );
}

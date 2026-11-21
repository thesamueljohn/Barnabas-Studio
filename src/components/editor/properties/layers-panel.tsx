"use client";

import { useState } from "react";
import { Eye, EyeOff, Group, GripVertical, Image as ImageIcon, Lock, LockOpen, Minus, Pencil, Shapes, Type } from "lucide-react";
import { renameLayer } from "@/lib/editor/actions";
import { moveLayerToIndex, updateElements } from "@/lib/editor/commands/elements";
import { selectActivePage } from "@/lib/editor/selectors";
import type { DesignElement } from "@/lib/document/schema";
import { cn } from "@/lib/utils";
import { useEditor, useEditorStore } from "../editor-context";

const ICONS = { text: Type, shape: Shapes, line: Minus, image: ImageIcon } as const;

function label(el: DesignElement): string {
  if (el.layerName) return el.layerName;
  if (el.type === "text") return el.text.replace(/\s+/g, " ").trim().slice(0, 32) || "Text";
  return el.name;
}

/** Top-most layer first. Drag rows to reorder; eye/lock toggles per layer. */
export function LayersPanel() {
  const store = useEditorStore();
  const page = useEditor(selectActivePage);
  const selected = useEditor((s) => s.selectedIds);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const rows = [...page.elements].reverse();

  if (rows.length === 0) {
    return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No layers yet. Add text, shapes or images from the left.</p>;
  }

  return (
    <ul aria-label="Layers" className="grid gap-1" data-testid="layers">
      {rows.map((el, rowIndex) => {
        const Icon = ICONS[el.type];
        const arrayIndex = page.elements.length - 1 - rowIndex;
        const isSelected = selected.includes(el.id);
        return (
          <li
            key={el.id}
            data-testid="layer-row"
            draggable
            onDragStart={(e) => {
              setDragId(el.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              setOverIndex(arrayIndex);
            }}
            onDragEnd={() => {
              setDragId(null);
              setOverIndex(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId) {
                const s = store.getState();
                s.dispatch(moveLayerToIndex(s.activePageId, dragId, arrayIndex));
              }
              setDragId(null);
              setOverIndex(null);
            }}
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-1.5 py-1 text-sm transition",
              isSelected ? "border-primary/50 bg-accent" : "border-transparent hover:bg-muted",
              overIndex === arrayIndex && dragId !== el.id && "border-primary border-dashed",
              el.hidden && "opacity-50",
            )}
          >
            <GripVertical className="size-3.5 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
            {renamingId === el.id ? (
              <input
                autoFocus
                aria-label={`Name of layer ${label(el)}`}
                defaultValue={el.layerName ?? (el.type === "text" ? "" : el.name)}
                placeholder={el.type === "text" ? "Layer name" : undefined}
                maxLength={80}
                onFocus={(e) => e.currentTarget.select()}
                onBlur={(e) => {
                  renameLayer(store, el.id, e.currentTarget.value);
                  setRenamingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    e.currentTarget.value = el.layerName ?? "";
                    setRenamingId(null);
                  }
                }}
                className="h-7 min-w-0 flex-1 rounded-md border border-input bg-card px-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            ) : (
            <button
              type="button"
              aria-label={`Select layer ${label(el)}`}
              aria-pressed={isSelected}
              onClick={(e) => {
                const s = store.getState();
                s.select(e.shiftKey ? [...new Set([...s.selectedIds, el.id])] : [el.id]);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 rounded text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate" onDoubleClick={() => setRenamingId(el.id)}>{label(el)}</span>
              {el.groupId && <Group className="size-3.5 shrink-0 text-primary" aria-label="In a group" data-testid="layer-group-icon" />}
            </button>
            )}
            <button
              type="button"
              aria-label={`Rename layer ${label(el)}`}
              onClick={() => setRenamingId(el.id)}
              className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={el.locked ? `Unlock ${label(el)}` : `Lock ${label(el)}`}
              onClick={() => {
                const s = store.getState();
                s.dispatch(updateElements(s.activePageId, [el.id], { locked: !el.locked }));
              }}
              className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              {el.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
            </button>
            <button
              type="button"
              aria-label={el.hidden ? `Show ${label(el)}` : `Hide ${label(el)}`}
              onClick={() => {
                const s = store.getState();
                s.dispatch(updateElements(s.activePageId, [el.id], { hidden: !el.hidden }));
              }}
              className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              {el.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

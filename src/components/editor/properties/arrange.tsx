"use client";

import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignHorizontalSpaceBetween,
  AlignVerticalSpaceBetween,
  AlignStartVertical,
  PaintBucket,
  Paintbrush,
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Copy,
  Eye,
  Group,
  Ungroup,
  EyeOff,
  Lock,
  LockOpen,
  Trash2,
} from "lucide-react";
import type { DesignElement } from "@/lib/document/schema";
import { alignSelection, copyStyle, deleteSelection, distributeSelection, pasteStyle, duplicateSelection, groupSelection, patchSelection, reorderSelection, ungroupSelection } from "@/lib/editor/actions";
import { useEditor, useEditorStore } from "../editor-context";
import { IconAction } from "../icon-action";
import { Section } from "./fields";

export function ArrangeSection({ elements }: { elements: DesignElement[] }) {
  const store = useEditorStore();
  const locked = elements.every((e) => e.locked);
  const hidden = elements.every((e) => e.hidden);
  const multi = elements.length > 1;
  const styleCopied = useEditor((s) => s.styleClipboard !== null);

  return (
    <Section title={multi ? `Arrange · ${elements.length} selected` : "Arrange"}>
      <div className="flex flex-wrap gap-0.5" role="group" aria-label="Align">
        <IconAction label={multi ? "Align left" : "Align to page left"} onClick={() => alignSelection(store, "left")}><AlignStartVertical /></IconAction>
        <IconAction label={multi ? "Align center" : "Center horizontally on page"} onClick={() => alignSelection(store, "center")}><AlignCenterVertical /></IconAction>
        <IconAction label={multi ? "Align right" : "Align to page right"} onClick={() => alignSelection(store, "right")}><AlignEndVertical /></IconAction>
        <span className="mx-1 w-px bg-border" />
        <IconAction label="Distribute horizontally" disabled={elements.filter((e) => !e.locked && !e.hidden).length < 3} onClick={() => distributeSelection(store, "h")}><AlignHorizontalSpaceBetween /></IconAction>
        <IconAction label="Distribute vertically" disabled={elements.filter((e) => !e.locked && !e.hidden).length < 3} onClick={() => distributeSelection(store, "v")}><AlignVerticalSpaceBetween /></IconAction>
        <span className="mx-1 w-px bg-border" />
        <IconAction label={multi ? "Align top" : "Align to page top"} onClick={() => alignSelection(store, "top")}><AlignStartHorizontal /></IconAction>
        <IconAction label={multi ? "Align middle" : "Center vertically on page"} onClick={() => alignSelection(store, "middle")}><AlignCenterHorizontal /></IconAction>
        <IconAction label={multi ? "Align bottom" : "Align to page bottom"} onClick={() => alignSelection(store, "bottom")}><AlignEndHorizontal /></IconAction>
      </div>
      <div className="flex flex-wrap gap-0.5" role="group" aria-label="Layer order">
        <IconAction label="Bring forward" shortcut="Ctrl+]" onClick={() => reorderSelection(store, "forward")}><ArrowUp /></IconAction>
        <IconAction label="Send backward" shortcut="Ctrl+[" onClick={() => reorderSelection(store, "backward")}><ArrowDown /></IconAction>
        <IconAction label="Bring to front" shortcut="Ctrl+Shift+]" onClick={() => reorderSelection(store, "front")}><ChevronsUp /></IconAction>
        <IconAction label="Send to back" shortcut="Ctrl+Shift+[" onClick={() => reorderSelection(store, "back")}><ChevronsDown /></IconAction>
        <span className="mx-1 w-px bg-border" />
        <IconAction label="Group" shortcut="Ctrl+G" disabled={elements.filter((e) => !e.locked).length < 2} onClick={() => groupSelection(store)}><Group /></IconAction>
        <IconAction label="Ungroup" shortcut="Ctrl+Shift+G" disabled={!elements.some((e) => e.groupId)} onClick={() => ungroupSelection(store)}><Ungroup /></IconAction>
        <IconAction label="Copy style" disabled={multi} onClick={() => copyStyle(store)}><Paintbrush /></IconAction>
        <IconAction label="Paste style" disabled={!styleCopied} onClick={() => pasteStyle(store)}><PaintBucket /></IconAction>
        <IconAction label="Duplicate" shortcut="Ctrl+D" onClick={() => duplicateSelection(store)}><Copy /></IconAction>
        <IconAction label={locked ? "Unlock" : "Lock"} pressed={locked} onClick={() => patchSelection(store, { locked: !locked })}>{locked ? <Lock /> : <LockOpen />}</IconAction>
        <IconAction label={hidden ? "Show" : "Hide"} pressed={hidden} onClick={() => patchSelection(store, { hidden: !hidden })}>{hidden ? <EyeOff /> : <Eye />}</IconAction>
        <IconAction label="Delete" shortcut="Del" onClick={() => deleteSelection(store)}><Trash2 /></IconAction>
      </div>
    </Section>
  );
}

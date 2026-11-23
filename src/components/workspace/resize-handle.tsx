"use client";

import { useRef } from "react";
import { PANEL_LIMITS } from "@/lib/workspace/model";
import { cn } from "@/lib/utils";

/**
 * Draggable divider between a side panel and the canvas. Pointer drag, arrow keys (Shift = bigger steps),
 * double-click to reset. `side` is the side of the handle the panel is on, which decides which way growing goes.
 */
export function ResizeHandle({ label, value, side, onChange }: { label: string; value: number; side: "left" | "right"; onChange: (width: number) => void }) {
  const drag = useRef<{ x: number; start: number } | null>(null);
  const sign = side === "left" ? 1 : -1;

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={PANEL_LIMITS.min}
      aria-valuemax={PANEL_LIMITS.max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, start: value };
      }}
      onPointerMove={(e) => {
        if (drag.current) onChange(drag.current.start + sign * (e.clientX - drag.current.x));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => onChange(PANEL_LIMITS.default)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
        const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
        if (e.key === grow) onChange(value + step);
        else if (e.key === shrink) onChange(value - step);
        else if (e.key === "Home") onChange(PANEL_LIMITS.min);
        else if (e.key === "End") onChange(PANEL_LIMITS.max);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
      className={cn("group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none outline-none")}
    >
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border transition-colors group-hover:bg-primary group-focus-visible:w-0.5 group-focus-visible:bg-primary" />
    </div>
  );
}

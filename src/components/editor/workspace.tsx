"use client";

import { useEffect, useRef } from "react";
import { CanvasStage, STAGE_PAD } from "@/components/canvas/canvas-stage";
import { MAX_ZOOM, MIN_ZOOM } from "@/lib/editor/store";
import { useEditor, useEditorStore } from "./editor-context";

export function Workspace() {
  const store = useEditorStore();
  const ref = useRef<HTMLDivElement>(null);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);

  // Fit-to-screen: recompute whenever the pasteboard or canvas size changes.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const availW = Math.max(1, el.clientWidth - STAGE_PAD * 2);
      const availH = Math.max(1, el.clientHeight - STAGE_PAD * 2);
      const fit = Math.min(availW / width, availH / height, 1);
      store.getState().setFitZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [store, width, height]);

  // Ctrl/Cmd + wheel zooms the canvas. Needs a non-passive listener to cancel browser zoom.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const s = store.getState();
      const current = s.zoomMode === "fit" ? s.fitZoom : s.zoom;
      s.setZoom(current * Math.exp(-e.deltaY * 0.002));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [store]);

  return (
    <main ref={ref} aria-label="Canvas" className="relative flex-1 overflow-auto bg-pasteboard">
      <div className="flex min-h-full min-w-full items-center justify-center">
        <div className="shrink-0">
          <CanvasStage />
        </div>
      </div>
    </main>
  );
}

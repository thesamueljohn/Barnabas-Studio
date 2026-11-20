"use client";

import { useEffect, useRef } from "react";
import { MAX_ZOOM, MIN_ZOOM } from "@/lib/editor/store";
import { useEditor, useEditorStore } from "./editor-context";

const PADDING = 48;

export function Workspace() {
  const store = useEditorStore();
  const ref = useRef<HTMLDivElement>(null);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const zoom = useEditor((s) => (s.zoomMode === "fit" ? s.fitZoom : s.zoom));
  const page = useEditor((s) => s.project.pages.find((p) => p.id === s.activePageId) ?? s.project.pages[0]!);

  // Fit-to-screen: recompute whenever the pasteboard or canvas size changes.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const availW = Math.max(1, el.clientWidth - PADDING * 2);
      const availH = Math.max(1, el.clientHeight - PADDING * 2);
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

  const bg = page.background.kind === "color" ? page.background.color : "#ffffff";

  return (
    <main ref={ref} aria-label="Canvas" className="relative flex-1 overflow-auto bg-pasteboard">
      <div className="flex min-h-full min-w-full items-center justify-center" style={{ padding: PADDING }}>
        <div className="shrink-0">
          {/* Phase 1 renders the page frame only; Phase 2 mounts the Konva stage here. */}
          <div
            data-testid="page-frame"
            data-bg={bg}
            style={{ width: width * zoom, height: height * zoom, backgroundColor: bg }}
            className="shadow-[0_1px_3px_rgb(0_0_0/0.12),0_8px_30px_rgb(0_0_0/0.08)] ring-1 ring-black/5"
          />
        </div>
      </div>
    </main>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CanvasStage, STAGE_PAD } from "@/components/canvas/canvas-stage";
import { MAX_ZOOM, MIN_ZOOM } from "@/lib/editor/store";
import { useEditor, useEditorStore } from "./editor-context";
import { ContextMenu } from "./context-menu";
import { isTextEntry } from "./use-editor-shortcuts";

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

  // Space+drag pans. Holding Space never reaches text fields or focused controls; the drag is handled in the
  // capture phase so Konva doesn't also start moving or marquee-selecting.
  useEffect(() => {
    const main = ref.current;
    if (!main) return;
    let held = false;
    let panning: { x: number; y: number; left: number; top: number } | null = null;
    const setCursor = (c: string) => (main.style.cursor = c);

    const ownsSpace = (t: EventTarget | null) => t === document.body || (t instanceof Node && main.contains(t));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.isComposing || isTextEntry(e.target) || !ownsSpace(e.target) || document.querySelector('[role="dialog"]')) return;
      e.preventDefault(); // also stops Space from scrolling the page
      if (!held) {
        held = true;
        setCursor("grab");
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      held = false;
      if (!panning) setCursor("");
    };
    const onDown = (e: MouseEvent) => {
      if (!held || e.button !== 0 || !main.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      panning = { x: e.clientX, y: e.clientY, left: main.scrollLeft, top: main.scrollTop };
      setCursor("grabbing");
    };
    const onMove = (e: MouseEvent) => {
      if (!panning) return;
      main.scrollLeft = panning.left - (e.clientX - panning.x);
      main.scrollTop = panning.top - (e.clientY - panning.y);
    };
    const onUp = () => {
      if (!panning) return;
      panning = null;
      setCursor(held ? "grab" : "");
    };
    const onBlur = () => {
      held = false;
      panning = null;
      setCursor("");
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => {
    setMenuAt(null);
    // Return focus to the canvas so shortcuts keep working after the menu closes.
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    <main
      ref={ref}
      aria-label="Canvas"
      tabIndex={-1}
      className="relative flex-1 overflow-auto bg-pasteboard outline-none"
      onContextMenu={(e) => {
        if (isTextEntry(e.target)) return; // keep the native menu in the text editor
        e.preventDefault();
        setMenuAt({ x: e.clientX, y: e.clientY });
      }}
    >
      <div className="flex min-h-full min-w-full items-center justify-center">
        <div className="shrink-0">
          <CanvasStage />
        </div>
      </div>
      {menuAt && <ContextMenu key={`${menuAt.x},${menuAt.y}`} at={menuAt} onClose={closeMenu} />}
    </main>
  );
}

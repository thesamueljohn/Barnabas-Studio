"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type Konva from "konva";
import { Layer, Stage, Transformer } from "react-konva";
import { useAssetImages } from "@/hooks/use-asset-images";
import { useFontsVersion } from "@/hooks/use-fonts-ready";
import { boxesIntersect, normalizeBox, rotatedBounds, unionBox, type Box } from "@/lib/canvas/geometry";
import { ROTATION_SNAPS } from "@/lib/canvas/nodeConfig";
import { snapAxisValue, snapMove, type SnapSettings } from "@/lib/canvas/snapping";
import { constrainAxis, hitStack, nextInStack, restrictSnap } from "@/lib/canvas/hit";
import { cloneElements } from "@/lib/document/elements";
import { expandToGroups } from "@/lib/editor/groups";
import { isAspectLocked } from "@/lib/editor/aspect";
import { placeImage } from "@/lib/editor/images";
import { importImageFiles } from "@/lib/editor/images-import";
import { insertCopiesBelow, removeElements, updateElements, updateElementsEach } from "@/lib/editor/commands/elements";
import { DND_MIME, insertDescriptor, type InsertDescriptor } from "@/lib/editor/insert";
import { getActivePage, selectActivePage, zoomOf } from "@/lib/editor/selectors";
import type { DesignElement, ImageElement, TextElement } from "@/lib/document/schema";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isTextEntry } from "@/components/editor/use-editor-shortcuts";
import { CropLayer, type CropApi } from "./crop-layer";
import { useEditor, useEditorStore } from "@/components/editor/editor-context";
import type { ElementHandlers } from "./element-node";
import { GuideOverlay } from "./guides";
import { PageScene } from "./page-scene";
import { TextEditor } from "./text-editor";

/** Pasteboard margin (screen px) around the page so edge handles stay reachable. */
export const STAGE_PAD = 56;

const round2 = (n: number) => Math.round(n * 100) / 100;
const normalizeAngle = (a: number) => round2(((a % 360) + 360) % 360);

interface DragItem {
  el: DesignElement;
  x: number;
  y: number;
}

export function CanvasStage() {
  const store = useEditorStore();
  const page = useEditor(selectActivePage);
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const zoom = useEditor(zoomOf);
  const selectedIds = useEditor((s) => s.selectedIds);
  const editingTextId = useEditor((s) => s.editingTextId);
  const croppingId = useEditor((s) => s.croppingId);
  const images = useAssetImages(page);
  const fontsVersion = useFontsVersion(page);

  const stageRef = useRef<Konva.Stage>(null);
  const overlayRef = useRef<Konva.Layer>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const nodes = useRef(new Map<string, Konva.Group>());
  const guides = useRef<GuideOverlay | null>(null);
  const drag = useRef<{ items: DragItem[]; others: Box[]; axis: "x" | "y" | null; ghosts: Konva.Group[] } | null>(null);
  const pickedUnderneath = useRef(false);
  const pendingShiftRemove = useRef<string[] | null>(null);
  const resize = useRef<{ others: Box[]; moving: Box } | null>(null);
  const marquee = useRef<{ origin: { x: number; y: number }; additive: boolean; base: string[] } | null>(null);
  const measureQueue = useRef(new Map<string, number>());
  const cropApi = useRef<CropApi | null>(null);
  const dragDepth = useRef(0);
  const [dropActive, setDropActive] = useState(false);

  // Handlers read the live page from the store instead of closing over render-time values.
  const currentPage = useCallback(() => {
    const s = store.getState();
    return getActivePage(s.project, s.activePageId);
  }, [store]);

  const snapSettings = useCallback((): SnapSettings => {
    const s = store.getState();
    return { enabled: s.snap.enabled, threshold: s.snap.thresholdPx / zoomOf(s), margin: s.snap.margin };
  }, [store]);
  const canvasSize = useCallback(() => {
    const { project } = store.getState();
    return { width: project.width, height: project.height };
  }, [store]);

  // Overlay (guides + marquee) lives for the lifetime of the stage.
  useEffect(() => {
    const layer = overlayRef.current;
    if (!layer) return;
    const overlay = new GuideOverlay(layer);
    guides.current = overlay;
    return () => {
      overlay.destroy();
      guides.current = null;
    };
  }, []);

  // ---- Element handlers (stable identity; all state is read lazily from the store) ----------
  const handlers = useMemo<ElementHandlers>(() => {
    const othersBoxes = (excluded: ReadonlySet<string>) =>
      currentPage().elements.filter((e) => !e.hidden && !excluded.has(e.id)).map(rotatedBounds);

    return {
      registerNode: (id, node) => {
        if (node) nodes.current.set(id, node);
        else nodes.current.delete(id);
      },

      onPointerDown: (el, e) => {
        const s = store.getState();
        const page = currentPage();
        const evt = e.evt;
        const shift = evt.shiftKey;
        const mod = evt.ctrlKey || evt.metaKey;
        pickedUnderneath.current = false;
        pendingShiftRemove.current = null;
        if (shift) {
          // Shift+click adds/removes the element (its whole group, unless that group is being edited).
          if (el.locked) return;
          const unit = s.enteredGroupId && s.enteredGroupId === el.groupId ? [el.id] : expandToGroups(page, [el.id]);
          const sel = new Set(s.selectedIds.filter((id) => !page.elements.find((x) => x.id === id)?.locked));
          if (unit.every((id) => sel.has(id))) {
            // Already selected: Shift+drag should move it, so removal waits for the button release (a click, not a drag).
            pendingShiftRemove.current = unit;
          } else {
            for (const id of unit) sel.add(id);
            s.select([...sel]);
          }
        } else if (mod) {
          // Ctrl/Cmd+click picks what is underneath, one step deeper on every click (individual elements, never groups).
          const p = e.target.getStage()?.getRelativePointerPosition();
          const next = p ? nextInStack(hitStack(page.elements, p), s.selectedIds) : undefined;
          pickedUnderneath.current = true;
          s.select(next ? [next.id] : []);
        } else if (!s.selectedIds.includes(el.id)) {
          s.select(s.enteredGroupId && s.enteredGroupId === el.groupId ? [el.id] : expandToGroups(page, [el.id]));
        }
      },

      onDragStart: (el, e) => {
        // A Ctrl/Cmd+click is a selection gesture only; don't also drag the object that was on top.
        if (pickedUnderneath.current) {
          nodes.current.get(el.id)?.stopDrag();
          return;
        }
        pendingShiftRemove.current = null; // it was a drag, not a click
        guides.current?.hideHover();
        const s = store.getState();
        const ids = new Set(s.selectedIds.includes(el.id) ? s.selectedIds : [el.id]);
        const items = currentPage().elements.filter((x) => ids.has(x.id) && !x.locked).map((x) => ({ el: x, x: x.x, y: x.y }));
        // Alt+drag: leave visual copies behind (imperative, no React state); real copies are created once on drop.
        const ghosts: Konva.Group[] = [];
        if (e.evt.altKey) {
          for (const i of items) {
            const n = nodes.current.get(i.el.id);
            const parent = n?.getParent();
            if (!n || !parent) continue;
            const g = n.clone({ id: "", draggable: false, listening: false, x: i.x, y: i.y });
            parent.add(g);
            g.zIndex(n.zIndex());
            ghosts.push(g);
          }
        }
        drag.current = { items, others: othersBoxes(ids), axis: null, ghosts };
      },

      onDragMove: (el, e) => {
        const ctx = drag.current;
        const node = nodes.current.get(el.id);
        const lead = ctx?.items.find((i) => i.el.id === el.id);
        if (!ctx || !node || !lead) return;
        let dx = node.x() - lead.x;
        let dy = node.y() - lead.y;
        // Shift+drag constrains to the dominant axis; releasing Shift frees it again.
        if (e.evt.shiftKey) {
          const c = constrainAxis(dx, dy, ctx.axis, 4 / zoomOf(store.getState()));
          ctx.axis = c.axis;
          dx = c.dx;
          dy = c.dy;
        } else ctx.axis = null;
        // Snap on the union of the rotated bounds of everything being dragged.
        const moving = unionBox(ctx.items.map((i) => rotatedBounds({ ...i.el, x: i.x + dx, y: i.y + dy })))!;
        const snap = restrictSnap(snapMove(moving, ctx.others, canvasSize(), snapSettings()), ctx.axis);
        const fdx = dx + snap.dx;
        const fdy = dy + snap.dy;
        for (const i of ctx.items) nodes.current.get(i.el.id)?.position({ x: i.x + fdx, y: i.y + fdy });
        const snapped = { ...moving, x: moving.x + snap.dx, y: moving.y + snap.dy };
        guides.current?.show(snap, { text: `${Math.round(snapped.x)}, ${Math.round(snapped.y)}`, box: snapped }, zoomOf(store.getState()));
      },

      onDragEnd: () => {
        const ctx = drag.current;
        drag.current = null;
        guides.current?.clear();
        if (!ctx) return;
        for (const g of ctx.ghosts) g.destroy();
        const patches = new Map<string, Partial<DesignElement>>();
        for (const i of ctx.items) {
          const n = nodes.current.get(i.el.id);
          if (n) patches.set(i.el.id, { x: round2(n.x()), y: round2(n.y()) });
        }
        const s = store.getState();
        const move = updateElementsEach(s.activePageId, patches);
        const moved = ctx.items.some((i) => patches.get(i.el.id)?.x !== i.x || patches.get(i.el.id)?.y !== i.y);
        if (ctx.ghosts.length > 0 && moved) {
          // One undo step: copies appear where the originals were, originals land where they were dropped.
          const copies = cloneElements(ctx.items.map((i) => i.el));
          const pairs = ctx.items.map((i, k) => [i.el.id, copies[k]!] as const);
          s.dispatch((project) => move(insertCopiesBelow(s.activePageId, pairs)(project)));
        } else s.dispatch(move);
      },

      onHover: (el, e) => {
        const s = store.getState();
        const container = e?.target.getStage()?.container();
        if (container) container.style.cursor = !el ? "" : el.locked ? "not-allowed" : "move";
        // No outline while dragging, marquee-selecting, typing or cropping, nor over what is already selected.
        if (!el || drag.current || marquee.current || s.editingTextId || s.croppingId || s.selectedIds.includes(el.id)) guides.current?.hideHover();
        else guides.current?.showHover(el, el.locked);
      },

      onDoubleClick: (el) => {
        const s = store.getState();
        // Double-clicking into a group lets its members be picked individually.
        if (el.groupId && s.enteredGroupId !== el.groupId) {
          s.setEnteredGroup(el.groupId);
          s.select([el.id]);
        }
        if (el.type === "text" && !el.locked) s.setEditingText(el.id);
        // Double-clicking an image enters crop mode (once it is no longer inside an unopened group).
        else if (el.type === "image" && !el.locked && (!el.groupId || s.enteredGroupId === el.groupId)) s.setCropping(el.id);
      },

      // Text height is derived from layout. Batch measurements into one silent (no-undo) update.
      onMeasure: (id, h) => {
        const q = measureQueue.current;
        if (q.size === 0) {
          queueMicrotask(() => {
            const patches = new Map<string, Partial<DesignElement>>();
            for (const [pid, ph] of q) patches.set(pid, { height: Math.max(1, round2(ph)) });
            q.clear();
            const s = store.getState();
            s.dispatch(updateElementsEach(s.activePageId, patches), { history: false });
          });
        }
        q.set(id, h);
      },
    };
  }, [store, snapSettings, canvasSize, currentPage]);

  // ---- Transformer wiring ------------------------------------------------------------------
  const selectedEls = useMemo(() => {
    const set = new Set(selectedIds);
    return page.elements.filter((e) => set.has(e.id));
  }, [page.elements, selectedIds]);
  const onlyLocked = selectedEls.length > 0 && selectedEls.every((e) => e.locked);
  const allText = selectedEls.length > 0 && selectedEls.every((e) => e.type === "text");
  const allLines = selectedEls.length > 0 && selectedEls.every((e) => e.type === "line");

  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const picked = editingTextId || croppingId ? [] : selectedEls.map((e) => nodes.current.get(e.id)).filter((n): n is Konva.Group => Boolean(n));
    tr.nodes(picked);
    tr.getLayer()?.batchDraw();
  }, [selectedEls, editingTextId, croppingId, page.elements]);

  const enabledAnchors = allLines
    ? ["middle-left", "middle-right"]
    : allText
      ? ["top-left", "top-right", "bottom-left", "bottom-right", "middle-left", "middle-right"]
      : undefined;

  const stageToDoc = useCallback((abs: { x: number; y: number }) => {
    const z = zoomOf(store.getState());
    return { x: (abs.x - STAGE_PAD) / z, y: (abs.y - STAGE_PAD) / z };
  }, [store]);
  const docToStage = useCallback((p: { x: number; y: number }) => {
    const z = zoomOf(store.getState());
    return { x: p.x * z + STAGE_PAD, y: p.y * z + STAGE_PAD };
  }, [store]);

  const onTransformStart = () => {
    const ids = new Set(selectedEls.map((e) => e.id));
    resize.current = {
      others: currentPage().elements.filter((e) => !e.hidden && !ids.has(e.id)).map(rotatedBounds),
      moving: unionBox(selectedEls.map(rotatedBounds)) ?? { x: 0, y: 0, width: 1, height: 1 },
    };
  };

  /** Snap the dragged edge while resizing unrotated selections (rotated ones resize freely). */
  const anchorDragBound = useCallback(
    (_old: { x: number; y: number }, pos: { x: number; y: number }) => {
      const tr = trRef.current;
      const ctx = resize.current;
      const anchor = tr?.getActiveAnchor();
      if (!tr || !ctx || !anchor || anchor === "rotater" || Math.abs(tr.rotation()) > 0.01) return pos;
      const settings = snapSettings();
      if (!settings.enabled) return pos;
      const doc = stageToDoc(pos);
      const next = { ...pos };
      const shown = [];
      if (/left|right/.test(anchor)) {
        const r = snapAxisValue("x", doc.x, ctx.moving, ctx.others, canvasSize(), settings);
        if (r) {
          next.x = docToStage({ x: r.value, y: 0 }).x;
          shown.push(r.guide);
        }
      }
      if (/top|bottom/.test(anchor)) {
        const r = snapAxisValue("y", doc.y, ctx.moving, ctx.others, canvasSize(), settings);
        if (r) {
          next.y = docToStage({ x: 0, y: r.value }).y;
          shown.push(r.guide);
        }
      }
      guides.current?.show({ guides: shown, spacing: [] }, null, zoomOf(store.getState()));
      return next;
    },
    [snapSettings, stageToDoc, docToStage, canvasSize, store],
  );

  const onTransform = () => {
    const tr = trRef.current;
    if (!tr) return;
    const anchor = tr.getActiveAnchor();
    // Text reflows when dragged from a side handle instead of stretching its glyphs.
    if (allText && (anchor === "middle-left" || anchor === "middle-right")) {
      for (const node of tr.nodes()) {
        const child = (node as Konva.Group).findOne<Konva.Text>("Text") ?? (node as Konva.Group).findOne<Konva.Shape>(".rich-text");
        const sx = node.scaleX();
        if (child && sx !== 1) {
          child.width(Math.max(20, child.width() * sx));
          node.scaleX(1);
        }
      }
    }
    // Live size readout, in document units (client rects are in absolute stage pixels).
    const rects = tr.nodes().map((n) => n.getClientRect({ skipShadow: true, skipStroke: true }));
    const union = unionBox(rects);
    if (union) {
      const z = zoomOf(store.getState());
      const origin = stageToDoc({ x: union.x, y: union.y });
      const doc = { x: origin.x, y: origin.y, width: union.width / z, height: union.height / z };
      guides.current?.show({ guides: [], spacing: [] }, { text: `${Math.round(doc.width)} × ${Math.round(doc.height)}`, box: doc }, z);
    }
  };

  const onTransformEnd = () => {
    const tr = trRef.current;
    resize.current = null;
    guides.current?.clear();
    if (!tr) return;
    const patches = new Map<string, Partial<DesignElement>>();
    for (const node of tr.nodes()) {
      const el = currentPage().elements.find((e) => e.id === node.id());
      if (!el) continue;
      const sx = Math.abs(node.scaleX());
      const sy = Math.abs(node.scaleY());
      const base = { x: round2(node.x()), y: round2(node.y()), rotation: normalizeAngle(node.rotation()) };
      let patch: Partial<DesignElement>;
      if (el.type === "text") {
        const child = (node as Konva.Group).findOne<Konva.Text>("Text") ?? (node as Konva.Group).findOne<Konva.Shape>(".rich-text");
        patch = { ...base, width: round2(Math.max(20, (child?.width() ?? el.width) * sx)), fontSize: round2(Math.max(6, el.fontSize * sy)) };
      } else if (el.type === "line") {
        patch = { ...base, width: round2(Math.max(8, el.width * sx)) };
      } else {
        patch = { ...base, width: round2(Math.max(4, el.width * sx)), height: round2(Math.max(4, el.height * sy)) };
      }
      node.scale({ x: 1, y: 1 });
      patches.set(el.id, patch);
    }
    const s = store.getState();
    s.dispatch(updateElementsEach(s.activePageId, patches));
  };

  const finishCrop = useCallback(() => {
    const s = store.getState();
    const id = s.croppingId;
    if (!id) return;
    const result = cropApi.current?.commit();
    if (!result) {
      toast.info("Keep part of the picture inside the frame to crop.");
      return;
    }
    const { fit, crop, x, y, width, height } = result;
    s.dispatch(updateElements(s.activePageId, [id], { crop, x, y, width, height, fit, zoom: 1, focusX: 0.5, focusY: 0.5 } as Partial<DesignElement>));
    s.setCropping(null);
  }, [store]);

  // Enter applies the crop. (Escape is the global "deselect", which also leaves crop mode without applying.)
  useEffect(() => {
    if (!croppingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !isTextEntry(e.target)) {
        e.preventDefault();
        finishCrop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [croppingId, finishCrop]);

  // ---- Marquee selection + click-to-deselect -----------------------------------------------
  const onStageDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = e.target.getStage();
    const isBackground = e.target === stage || e.target.name() === "page-bg";
    if (!stage || !isBackground) return;
    if (store.getState().croppingId) {
      // Clicking outside the picture applies the crop (Escape cancels).
      finishCrop();
      return;
    }
    const p = stage.getRelativePointerPosition();
    if (!p) return;
    const additive = "shiftKey" in e.evt && e.evt.shiftKey;
    const s = store.getState();
    marquee.current = { origin: p, additive, base: additive ? s.selectedIds : [] };
    if (!additive) s.select([]);
  };

  useEffect(() => {
    function move() {
      const m = marquee.current;
      const stage = stageRef.current;
      const p = stage?.getRelativePointerPosition();
      if (!m || !p) return;
      const box = normalizeBox(m.origin.x, m.origin.y, p.x, p.y);
      if (box.width < 3 && box.height < 3) return;
      guides.current?.showMarquee(box);
      const page = currentPage();
      const hits = page.elements.filter((el) => !el.hidden && !el.locked && boxesIntersect(rotatedBounds(el), box)).map((el) => el.id);
      const entered = store.getState().enteredGroupId;
      // Touching part of a group selects all of it, unless that group is open for editing.
      const unlocked = new Set(page.elements.filter((e) => !e.locked).map((e) => e.id));
      const expanded = (entered ? hits : expandToGroups(page, hits)).filter((id) => unlocked.has(id));
      store.getState().select([...new Set([...m.base, ...expanded])]);
    }
    function up() {
      const remove = pendingShiftRemove.current;
      pendingShiftRemove.current = null;
      if (remove) {
        const s = store.getState();
        const gone = new Set(remove);
        s.select(s.selectedIds.filter((id) => !gone.has(id)));
      }
      if (marquee.current) {
        marquee.current = null;
        guides.current?.hideMarquee();
      }
    }
    // Stage coordinates follow the pointer; window listeners keep working if the cursor leaves the canvas.
    window.addEventListener("mouseup", up);
    window.addEventListener("touchend", up);
    stageRef.current?.on("mousemove touchmove", move);
    const stage = stageRef.current;
    return () => {
      window.removeEventListener("mouseup", up);
      window.removeEventListener("touchend", up);
      stage?.off("mousemove touchmove", move);
    };
  }, [store, currentPage]);

  // ---- Drop: panel items and OS image files ------------------------------------------------
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const at = stageToDoc({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    const payload = e.dataTransfer.getData(DND_MIME);
    if (payload) {
      try {
        const d = JSON.parse(payload) as InsertDescriptor;
        // An uploaded image dropped on a shape or photo frame fills it.
        if (d.type === "asset" && !d.fullBleed) placeImage(store, { id: d.assetId, name: d.name, width: d.width, height: d.height }, at);
        else insertDescriptor(store, d, at);
      } catch {
        /* ignore malformed payloads */
      }
      return;
    }
    // Image files dragged in from the desktop.
    const files = Array.from(e.dataTransfer.files);
    if (files.length) void importImageFiles(store, files, at);
  };

  const cropEl = croppingId ? (page.elements.find((e) => e.id === croppingId && e.type === "image") as ImageElement | undefined) : undefined;
  const cropImage = cropEl ? images.get(cropEl.assetId) : undefined;
  const editing = editingTextId ? (page.elements.find((e) => e.id === editingTextId) as TextElement | undefined) : undefined;
  const stageW = width * zoom + STAGE_PAD * 2;
  const stageH = height * zoom + STAGE_PAD * 2;

  return (
    <div
      className="relative"
      style={{ width: stageW, height: stageH }}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes(DND_MIME) && !e.dataTransfer.types.includes("Files")) return;
        dragDepth.current++;
        setDropActive(true);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDropActive(false);
      }}
      onDragOver={(e) => (e.dataTransfer.types.includes(DND_MIME) || e.dataTransfer.types.includes("Files")) && e.preventDefault()}
      onDrop={(e) => {
        dragDepth.current = 0;
        setDropActive(false);
        onDrop(e);
      }}
    >
      <div
        aria-hidden
        data-testid="page-frame"
        data-bg={page.background.kind === "color" ? page.background.color : "image"}
        className="pointer-events-none absolute bg-white shadow-[0_1px_3px_rgb(0_0_0/0.12),0_8px_30px_rgb(0_0_0/0.08)]"
        style={{ left: STAGE_PAD, top: STAGE_PAD, width: width * zoom, height: height * zoom }}
      />
      {dropActive && (
        <div
          aria-hidden
          data-testid="drop-indicator"
          className="pointer-events-none absolute z-10 flex items-start justify-center rounded-sm ring-2 ring-primary/70 ring-offset-2 ring-offset-transparent"
          style={{ left: STAGE_PAD, top: STAGE_PAD, width: width * zoom, height: height * zoom, background: "rgba(47,111,94,0.06)" }}
        >
          <span className="mt-3 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground shadow">Drop to add to this page</span>
        </div>
      )}
      <Stage
        ref={stageRef}
        width={stageW}
        height={stageH}
        x={STAGE_PAD}
        y={STAGE_PAD}
        scaleX={zoom}
        scaleY={zoom}
        onMouseDown={onStageDown}
        onTouchStart={onStageDown}
        data-testid="canvas-stage"
      >
        <PageScene page={page} width={width} height={height} images={images} handlers={handlers} editingTextId={editingTextId ?? croppingId} fontsVersion={fontsVersion} />
        <Layer ref={overlayRef}>
          <Transformer
            ref={trRef}
            flipEnabled={false}
            keepRatio={allText || (selectedEls.length > 0 && selectedEls.every(isAspectLocked))}
            ignoreStroke
            rotateEnabled={!onlyLocked}
            resizeEnabled={!onlyLocked}
            enabledAnchors={enabledAnchors}
            borderStroke="#2f6f5e"
            borderStrokeWidth={1.5}
            anchorStroke="#2f6f5e"
            anchorFill="#ffffff"
            anchorSize={12}
            anchorStrokeWidth={1.5}
            anchorCornerRadius={3}
            rotateAnchorOffset={26}
            rotationSnaps={ROTATION_SNAPS}
            rotationSnapTolerance={4}
            boundBoxFunc={(oldBox, newBox) => (newBox.width < 10 || newBox.height < 4 ? oldBox : newBox)}
            anchorDragBoundFunc={anchorDragBound}
            onTransformStart={onTransformStart}
            onTransform={onTransform}
            onTransformEnd={onTransformEnd}
          />
        </Layer>
        {cropEl && cropImage && <CropLayer key={cropEl.id} el={cropEl} image={cropImage} apiRef={cropApi} />}
      </Stage>
      {cropEl && cropImage && (
        <div role="toolbar" aria-label="Crop" className="absolute top-2 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border bg-card p-1 text-sm shadow-md">
          <span className="hidden px-2 text-xs text-muted-foreground md:inline">Drag the picture to move it. Drag the handles to crop.</span>
          <Button size="sm" variant="ghost" onClick={() => cropApi.current?.reset()}>
            Reset
          </Button>
          <Button size="sm" variant="outline" onClick={() => store.getState().setCropping(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={finishCrop}>
            Done
          </Button>
        </div>
      )}
      {editing && (
        <TextEditor
          key={editing.id}
          el={editing}
          zoom={zoom}
          pad={STAGE_PAD}
          onCommit={({ text, runs }) => {
            const s = store.getState();
            s.setEditingText(null);
            if (text.trim() === "") s.dispatch(removeElements(s.activePageId, [editing.id]));
            // Leaving without changing anything must not create an undo step.
            else if (text !== editing.text || JSON.stringify(runs ?? null) !== JSON.stringify(editing.runs ?? null)) s.dispatch(updateElements(s.activePageId, [editing.id], { text, runs }));
          }}
        />
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type Konva from "konva";
import { Group, Image as KImage, Layer, Rect, Transformer } from "react-konva";
import type { LoadedImage } from "@/lib/assets/imageCache";
import { applyCrop, fullImageRect, type AppliedCrop, type Rect as Box } from "@/lib/canvas/crop";
import { computeImageDraw } from "@/lib/canvas/imageFit";
import type { ImageElement } from "@/lib/document/schema";
import { isAspectLocked } from "@/lib/editor/aspect";

export interface CropResult extends AppliedCrop {
  fit: "cover" | "stretch";
}

/** Imperative handle so the toolbar and keyboard (outside the Konva tree) can finish or reset a crop. */
export interface CropApi {
  /** Returns null (and does nothing) when the window doesn't overlap the image enough. */
  commit: () => CropResult | null;
  reset: () => void;
}

const MIN = 8;

/**
 * Crop mode for one image. The whole picture is shown dimmed; the bright window is the crop. Drag the
 * picture to reposition it under the window, drag the window's handles to resize it. Nothing is written
 * until the caller commits; the asset is never touched.
 */
export function CropLayer({ el, image, apiRef }: { el: ImageElement; image: LoadedImage; apiRef: MutableRefObject<CropApi | null> }) {
  const start = useMemo(() => {
    const draw = computeImageDraw({
      frameWidth: el.width,
      frameHeight: el.height,
      naturalWidth: image.width,
      naturalHeight: image.height,
      fit: el.fit,
      zoom: el.zoom,
      focusX: el.focusX,
      focusY: el.focusY,
      crop: el.crop,
    });
    const full = fullImageRect(draw, image);
    const uniform = Math.abs(draw.dw / draw.sw - draw.dh / draw.sh) < 1e-3;
    return { full, win: { x: draw.dx, y: draw.dy, width: draw.dw, height: draw.dh } as Box, fit: (uniform ? "cover" : "stretch") as "cover" | "stretch" };
    // Fixed for the lifetime of this crop session (keyed by element id by the caller).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [pos, setPos] = useState({ x: start.full.x, y: start.full.y });
  const [win, setWin] = useState<Box>(start.win);
  const rectRef = useRef<Konva.Rect>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const live = useRef({ pos, win });

  useEffect(() => {
    live.current = { pos, win };
  }, [pos, win]);

  useEffect(() => {
    trRef.current?.nodes(rectRef.current ? [rectRef.current] : []);
    trRef.current?.getLayer()?.batchDraw();
  }, []);

  useEffect(() => {
    apiRef.current = {
      commit: () => {
        const { pos: p, win: w } = live.current;
        const applied = applyCrop(el, { x: p.x, y: p.y, width: start.full.width, height: start.full.height }, w);
        return applied ? { ...applied, fit: start.fit } : null;
      },
      reset: () => {
        setWin({ x: live.current.pos.x, y: live.current.pos.y, width: start.full.width, height: start.full.height });
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, el, start]);

  const imageProps = { image: image.image, width: start.full.width, height: start.full.height };

  return (
    <Layer>
      <Group x={el.x} y={el.y} rotation={el.rotation}>
        <KImage
          {...imageProps}
          x={pos.x}
          y={pos.y}
          opacity={0.4}
          draggable
          name="crop-image"
          onDragMove={(e) => setPos({ x: e.target.x(), y: e.target.y() })}
          onDragEnd={(e) => setPos({ x: e.target.x(), y: e.target.y() })}
        />
        <Group clipX={win.x} clipY={win.y} clipWidth={win.width} clipHeight={win.height} listening={false}>
          <KImage {...imageProps} x={pos.x} y={pos.y} listening={false} />
        </Group>
        <Rect
          ref={rectRef}
          x={win.x}
          y={win.y}
          width={win.width}
          height={win.height}
          stroke="#ffffff"
          strokeWidth={1.5}
          listening={false}
          onTransformEnd={() => {
            const r = rectRef.current;
            if (!r) return;
            const next = { x: r.x(), y: r.y(), width: Math.max(MIN, r.width() * r.scaleX()), height: Math.max(MIN, r.height() * r.scaleY()) };
            r.scale({ x: 1, y: 1 });
            setWin(next);
          }}
        />
      </Group>
      <Transformer
        ref={trRef}
        rotateEnabled={false}
        flipEnabled={false}
        keepRatio={isAspectLocked(el)}
        ignoreStroke
        borderStroke="#2f6f5e"
        borderStrokeWidth={1.5}
        anchorStroke="#2f6f5e"
        anchorFill="#ffffff"
        anchorSize={11}
        anchorCornerRadius={3}
        boundBoxFunc={(oldBox, newBox) => (newBox.width < MIN || newBox.height < MIN ? oldBox : newBox)}
      />
    </Layer>
  );
}

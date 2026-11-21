"use client";

import { memo, useLayoutEffect, useRef } from "react";
import Konva from "konva";
import { Arrow, Ellipse, Group, Image as KImage, Line, Rect, Text } from "react-konva";
import { computeImageDraw } from "@/lib/canvas/imageFit";
import { runsOf } from "@/lib/text/runs";
import { RichTextContent } from "./rich-text";
import { arrowHead, shapeStroke, textConfig } from "@/lib/canvas/nodeConfig";
import type { LoadedImage } from "@/lib/assets/imageCache";
import type { DesignElement, ImageElement, TextElement } from "@/lib/document/schema";

/** Event handlers for the live editor. Stable identity (kept in a ref by the stage). */
export interface ElementHandlers {
  onPointerDown: (el: DesignElement, e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onDragStart: (el: DesignElement, e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragMove: (el: DesignElement, e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd: (el: DesignElement) => void;
  onDoubleClick: (el: DesignElement) => void;
  /** Pointer entered (el) or left (null) an element. */
  onHover: (el: DesignElement | null, e?: Konva.KonvaEventObject<MouseEvent>) => void;
  onMeasure: (id: string, height: number) => void;
  registerNode: (id: string, node: Konva.Group | null) => void;
}

export interface ElementNodeProps {
  el: DesignElement;
  /** undefined = still loading, null = missing/corrupted. Only used by image elements. */
  image?: LoadedImage | null;
  /** Interactive (live editor) vs. static (export/thumbnail). */
  handlers?: ElementHandlers;
  /** Text is being edited in the HTML overlay, so hide the canvas copy. */
  editing?: boolean;
  /** Changes when fonts finish loading so text re-measures. */
  fontsVersion?: number;
}

function PlainText({ el, handlers, fontsVersion }: { el: TextElement; handlers?: ElementHandlers; fontsVersion: number }) {
  const ref = useRef<Konva.Text>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.clearCache?.();
    const h = node.height();
    if (handlers && Math.abs(h - el.height) > 0.5) handlers.onMeasure(el.id, h);
  }, [handlers, el.id, el.height, el.text, el.width, el.fontSize, el.fontFamily, el.fontWeight, el.italic, el.underline, el.lineHeight, el.letterSpacing, fontsVersion]);
  return <Text ref={ref} {...textConfig(el)} />;
}

function TextContent({ el, handlers, fontsVersion }: { el: TextElement; handlers?: ElementHandlers; fontsVersion: number }) {
  const runs = runsOf(el);
  return runs ? <RichTextContent el={el} runs={runs} handlers={handlers} fontsVersion={fontsVersion} /> : <PlainText el={el} handlers={handlers} fontsVersion={fontsVersion} />;
}

function ImageContent({ el, image }: { el: ImageElement; image?: LoadedImage | null }) {
  const ref = useRef<Konva.Image>(null);
  const filtered = Boolean(el.brightness || el.contrast || el.blur || el.grayscale);

  const draw = image
    ? computeImageDraw({
        frameWidth: el.width,
        frameHeight: el.height,
        naturalWidth: image.width,
        naturalHeight: image.height,
        fit: el.fit,
        zoom: el.zoom,
        focusX: el.focusX,
        focusY: el.focusY,
        crop: el.crop,
      })
    : null;

  // Konva filters operate on a cached bitmap; re-cache whenever geometry or filter values change.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (filtered) node.cache({ pixelRatio: 1 });
    else node.clearCache();
    node.getLayer()?.batchDraw();
  }, [filtered, image, el.width, el.height, el.fit, el.zoom, el.focusX, el.focusY, el.crop, el.brightness, el.contrast, el.blur, el.grayscale]);

  if (image === undefined) return <Rect width={el.width} height={el.height} fill="#ececec" listening={false} />;
  if (image === null || !draw) {
    const fontSize = Math.max(10, Math.min(28, el.width / 9));
    return (
      <>
        <Rect width={el.width} height={el.height} fill="#f1f1f1" stroke="#b8b8b8" strokeWidth={2} dash={[10, 8]} />
        <Text width={el.width} height={el.height} text="Image unavailable" align="center" verticalAlign="middle" fontSize={fontSize} fill="#8a8a8a" />
      </>
    );
  }

  const filters = [
    ...(el.grayscale ? [Konva.Filters.Grayscale] : []),
    ...(el.brightness ? [Konva.Filters.Brighten] : []),
    ...(el.contrast ? [Konva.Filters.Contrast] : []),
    ...(el.blur ? [Konva.Filters.Blur] : []),
  ];
  const content = (
    <KImage
      ref={ref}
      image={image.image}
      x={draw.dx}
      y={draw.dy}
      width={draw.dw}
      height={draw.dh}
      crop={{ x: draw.sx, y: draw.sy, width: draw.sw, height: draw.sh }}
      filters={filters}
      brightness={el.brightness ?? 0}
      contrast={el.contrast ?? 0}
      blurRadius={el.blur ?? 0}
    />
  );
  const radius = Math.min(el.cornerRadius ?? 0, el.width / 2, el.height / 2);
  const ellipse = el.frame === "ellipse";
  if (radius <= 0 && !ellipse) return content;
  return (
    <Group
      clipFunc={(ctx) => {
        ctx.beginPath();
        if (ellipse) ctx.ellipse(el.width / 2, el.height / 2, el.width / 2, el.height / 2, 0, 0, Math.PI * 2);
        else ctx.roundRect(0, 0, el.width, el.height, radius);
        ctx.closePath();
      }}
    >
      {content}
    </Group>
  );
}

function Content({ el, image, handlers, fontsVersion }: { el: DesignElement; image?: LoadedImage | null; handlers?: ElementHandlers; fontsVersion: number }) {
  switch (el.type) {
    case "text":
      return <TextContent el={el} handlers={handlers} fontsVersion={fontsVersion} />;
    case "shape": {
      const stroke = shapeStroke(el);
      return el.shape === "ellipse" ? (
        <Ellipse x={el.width / 2} y={el.height / 2} radiusX={el.width / 2} radiusY={el.height / 2} fill={el.fill} {...stroke} />
      ) : (
        <Rect width={el.width} height={el.height} fill={el.fill} cornerRadius={Math.min(el.cornerRadius, el.width / 2, el.height / 2)} {...stroke} />
      );
    }
    case "line": {
      const points = [0, el.height / 2, el.width, el.height / 2];
      return (
        <>
          {/* Transparent frame: gives the line a stable bounding box and an easy-to-grab hit area. */}
          <Rect width={el.width} height={Math.max(el.height, 14)} y={Math.min(0, (el.height - 14) / 2)} fill="transparent" />
          {el.arrowHead ? (
            <Arrow points={points} stroke={el.stroke} fill={el.stroke} strokeWidth={el.strokeWidth} pointerLength={arrowHead(el.strokeWidth)} pointerWidth={arrowHead(el.strokeWidth)} lineCap="round" />
          ) : (
            <Line points={points} stroke={el.stroke} strokeWidth={el.strokeWidth} lineCap="round" />
          )}
        </>
      );
    }
    case "image":
      return <ImageContent el={el} image={image} />;
  }
}

/**
 * One design element as a Konva group. The group carries position/rotation/opacity (and thus the
 * transform box); its single child draws the content at the origin. Memoised on element identity:
 * commands keep untouched elements referentially equal, so only changed elements re-render.
 */
export const ElementNode = memo(function ElementNode({ el, image, handlers, editing = false, fontsVersion = 0 }: ElementNodeProps) {
  const interactive = Boolean(handlers);
  return (
    <Group
      ref={(node) => handlers?.registerNode(el.id, node)}
      id={el.id}
      name="element"
      x={el.x}
      y={el.y}
      rotation={el.rotation}
      opacity={el.opacity}
      visible={!el.hidden && !editing}
      listening={interactive}
      draggable={interactive && !el.locked}
      onMouseDown={handlers ? (e) => handlers.onPointerDown(el, e) : undefined}
      onTouchStart={handlers ? (e) => handlers.onPointerDown(el, e) : undefined}
      onDragStart={handlers ? (e) => handlers.onDragStart(el, e) : undefined}
      onDragMove={handlers ? (e) => handlers.onDragMove(el, e) : undefined}
      onDragEnd={handlers ? () => handlers.onDragEnd(el) : undefined}
      onMouseEnter={handlers ? (e) => handlers.onHover(el, e) : undefined}
      onMouseLeave={handlers ? (e) => handlers.onHover(null, e) : undefined}
      onDblClick={handlers ? () => handlers.onDoubleClick(el) : undefined}
      onDblTap={handlers ? () => handlers.onDoubleClick(el) : undefined}
    >
      <Content el={el} image={image} handlers={handlers} fontsVersion={fontsVersion} />
    </Group>
  );
});

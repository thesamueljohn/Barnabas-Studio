"use client";

import { Image as KImage, Layer, Rect } from "react-konva";
import { computeImageDraw } from "@/lib/canvas/imageFit";
import type { Page } from "@/lib/document/schema";
import type { ImageLookup } from "@/hooks/use-asset-images";
import { ElementNode, type ElementHandlers } from "./element-node";

interface PageSceneProps {
  page: Page;
  width: number;
  height: number;
  images: ImageLookup;
  handlers?: ElementHandlers;
  editingTextId?: string | null;
  fontsVersion?: number;
  /** Skip the page background so the export has transparency (colour backgrounds only). */
  transparent?: boolean;
}

/**
 * The page content as a clipped Konva layer. Shared by the live editor, thumbnails and export so
 * every output is rendered by the same code.
 */
export function PageScene({ page, width, height, images, handlers, editingTextId, fontsVersion, transparent }: PageSceneProps) {
  const bg = page.background;
  const bgImage = bg.kind === "image" ? images.get(bg.assetId) : undefined;
  const bgDraw = bgImage ? computeImageDraw({ frameWidth: width, frameHeight: height, naturalWidth: bgImage.width, naturalHeight: bgImage.height, fit: "cover" }) : null;

  return (
    <Layer clipX={0} clipY={0} clipWidth={width} clipHeight={height} listening={Boolean(handlers)}>
      {bg.kind === "color" && !transparent && <Rect name="page-bg" width={width} height={height} fill={bg.color} />}
      {bg.kind === "image" && (
        <>
          <Rect name="page-bg" width={width} height={height} fill="#ffffff" />
          {bgImage && bgDraw && (
            <KImage
              name="page-bg"
              image={bgImage.image}
              x={bgDraw.dx}
              y={bgDraw.dy}
              width={bgDraw.dw}
              height={bgDraw.dh}
              crop={{ x: bgDraw.sx, y: bgDraw.sy, width: bgDraw.sw, height: bgDraw.sh }}
            />
          )}
        </>
      )}
      {page.elements.map((el) => (
        <ElementNode
          key={el.id}
          el={el}
          image={el.type === "image" ? images.get(el.assetId) : undefined}
          handlers={handlers}
          editing={editingTextId === el.id}
          fontsVersion={fontsVersion}
        />
      ))}
    </Layer>
  );
}

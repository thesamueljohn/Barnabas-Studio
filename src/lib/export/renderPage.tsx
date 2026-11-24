import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Stage } from "react-konva";
import type Konva from "konva";
import { PageScene } from "@/components/canvas/page-scene";
import { fontUsesOf } from "@/hooks/use-fonts-ready";
import { assetIdsOf, type ImageLookup } from "@/hooks/use-asset-images";
import { loadAssetImage } from "@/lib/assets/imageCache";
import type { Project } from "@/lib/document/schema";
import { ensureFontsLoaded } from "@/lib/fonts/registry";
import { ExportError, assertExportable, type ExportFormat } from "./limits";

export { ExportError, assertExportable, exportDimensions, type ExportFormat } from "./limits";

export interface RenderOptions {
  format: ExportFormat;
  /** Pixel ratio relative to the design size (1 = design pixels). */
  scale: number;
  /** PNG and WebP: omit the page's background colour. */
  transparent?: boolean;
  /** JPEG and WebP quality 0..1. */
  quality?: number;
}

const MIME: Record<ExportFormat, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Render one page to an image using the same PageScene as the live editor, on a detached stage.
 * Waits for fonts and images first, and never includes editor chrome (selection, guides, handles).
 */
export async function renderPageToBlob(project: Project, pageIndex: number, options: RenderOptions): Promise<Blob> {
  const page = project.pages[pageIndex];
  if (!page) throw new ExportError(`Page ${pageIndex + 1} doesn't exist.`);
  assertExportable(project, options.scale);

  const ids = assetIdsOf(page);
  const loaded = await Promise.all(ids.map(async (id) => [id, await loadAssetImage(id)] as const));
  const images: ImageLookup = new Map(loaded);
  await ensureFontsLoaded(fontUsesOf(page));

  const container = document.createElement("div");
  container.style.cssText = `position:fixed;left:-100000px;top:0;width:${project.width}px;height:${project.height}px;pointer-events:none`;
  document.body.appendChild(container);
  const root = createRoot(container);
  let stage: Konva.Stage | null = null;

  try {
    const transparent = options.format !== "jpeg" && Boolean(options.transparent);
    flushSync(() =>
      root.render(
        <Stage width={project.width} height={project.height} listening={false} ref={(s) => { stage = s; }}>
          <PageScene page={page} width={project.width} height={project.height} images={images} fontsVersion={1} transparent={transparent} />
        </Stage>,
      ),
    );
    await tick(); // let layout effects (filter caching) settle
    if (!stage) throw new ExportError("Couldn't prepare the canvas.");
    const s = stage as Konva.Stage;
    s.draw();

    const canvas = s.toCanvas({ pixelRatio: options.scale });
    const mime = MIME[options.format];
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, options.quality ?? 0.92));
    if (!blob) throw new ExportError("The browser couldn't encode the image (it may be too large).");
    // Browsers silently fall back to PNG for formats they can't encode; never hand that back under another name.
    if (blob.type !== mime) throw new ExportError(`This browser can't create ${options.format.toUpperCase()} images. Choose PNG or JPEG instead.`);
    return blob;
  } finally {
    root.unmount();
    (stage as Konva.Stage | null)?.destroy();
    container.remove();
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

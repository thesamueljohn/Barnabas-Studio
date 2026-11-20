export interface ImageFrameParams {
  frameWidth: number;
  frameHeight: number;
  naturalWidth: number;
  naturalHeight: number;
  fit?: "cover" | "contain" | "stretch";
  zoom?: number;
  focusX?: number;
  focusY?: number;
}

export interface ImageDraw {
  /** Source rectangle in natural pixels. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Destination rectangle inside the frame, in document units. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Where to draw an image inside its frame. "cover" crops the overflow (zoom/focus pan the crop),
 * "contain" letterboxes, "stretch" distorts to fill. Pure so it can be unit-tested and shared by the
 * live canvas and the export renderer.
 */
export function computeImageDraw(p: ImageFrameParams): ImageDraw {
  const { frameWidth: fw, frameHeight: fh, naturalWidth: nw, naturalHeight: nh } = p;
  const fit = p.fit ?? "cover";
  const zoom = Math.max(1, p.zoom ?? 1);
  const fx = clamp01(p.focusX ?? 0.5);
  const fy = clamp01(p.focusY ?? 0.5);

  if (fit === "stretch") return { sx: 0, sy: 0, sw: nw, sh: nh, dx: 0, dy: 0, dw: fw, dh: fh };

  if (fit === "contain" && zoom === 1) {
    const scale = Math.min(fw / nw, fh / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    return { sx: 0, sy: 0, sw: nw, sh: nh, dx: (fw - dw) / 2, dy: (fh - dh) / 2, dw, dh };
  }

  // cover (and contain+zoom, which behaves as cover from the contained size): fill the frame,
  // then show a window of the source whose size shrinks with zoom.
  const baseScale = fit === "contain" ? Math.min(fw / nw, fh / nh) : Math.max(fw / nw, fh / nh);
  const scale = baseScale * zoom;
  const sw = Math.min(nw, fw / scale);
  const sh = Math.min(nh, fh / scale);
  const sx = (nw - sw) * fx;
  const sy = (nh - sh) * fy;
  const dw = sw * scale;
  const dh = sh * scale;
  return { sx, sy, sw, sh, dx: (fw - dw) / 2, dy: (fh - dh) / 2, dw, dh };
}

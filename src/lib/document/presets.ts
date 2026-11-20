export interface CanvasPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  kind: "design" | "carousel";
  hint: string;
}

export const CANVAS_PRESETS: readonly CanvasPreset[] = [
  { id: "ig-post", label: "Instagram Post", width: 1080, height: 1080, kind: "design", hint: "1080 × 1080" },
  { id: "ig-portrait", label: "Instagram Portrait", width: 1080, height: 1350, kind: "design", hint: "1080 × 1350" },
  { id: "story", label: "Story / Reel", width: 1080, height: 1920, kind: "design", hint: "1080 × 1920" },
  { id: "presentation", label: "Presentation", width: 1920, height: 1080, kind: "design", hint: "1920 × 1080" },
  { id: "carousel-square", label: "Carousel · Square", width: 1080, height: 1080, kind: "carousel", hint: "1080 × 1080" },
  { id: "carousel-portrait", label: "Carousel · Portrait", width: 1080, height: 1350, kind: "carousel", hint: "1080 × 1350" },
] as const;

export const MIN_CANVAS = 16;
export const MAX_CANVAS = 8000;

export function clampCanvasSize(value: number): number {
  if (!Number.isFinite(value)) return 1080;
  return Math.min(MAX_CANVAS, Math.max(MIN_CANVAS, Math.round(value)));
}

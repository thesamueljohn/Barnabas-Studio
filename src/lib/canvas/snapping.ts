import { bottom, centerX, centerY, right, type Box } from "./geometry";

/** All distances are in canvas (document) units, never screen pixels. */
export interface SnapSettings {
  enabled: boolean;
  /** Snap distance in canvas units. Callers pass `screenPx / zoom` so the feel is zoom-independent. */
  threshold: number;
  /** Safe margin from each canvas edge, in canvas units. 0 disables margin guides. */
  margin: number;
}

export interface CanvasSize {
  width: number;
  height: number;
}

export interface Guide {
  /** "v" = vertical line at x = position; "h" = horizontal line at y = position. */
  orientation: "v" | "h";
  position: number;
  from: number;
  to: number;
  kind: "center" | "edge" | "margin";
}

/** A measured gap between two boxes, drawn as a spacing indicator. */
export interface SpacingMarker {
  orientation: "h" | "v";
  /** Start/end along the axis of measurement. */
  from: number;
  to: number;
  /** Position on the cross axis where the marker is drawn. */
  at: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: Guide[];
  spacing: SpacingMarker[];
}

export const NO_SNAP: SnapResult = { dx: 0, dy: 0, guides: [], spacing: [] };
const EPS = 0.01;

interface Target {
  value: number;
  kind: Guide["kind"];
  /** Extent of the target along the guide's axis (for drawing). */
  from: number;
  to: number;
}

function axisTargets(axis: "x" | "y", others: readonly Box[], canvas: CanvasSize, margin: number): Target[] {
  const size = axis === "x" ? canvas.width : canvas.height;
  const cross = axis === "x" ? canvas.height : canvas.width;
  const targets: Target[] = [
    { value: 0, kind: "edge", from: 0, to: cross },
    { value: size / 2, kind: "center", from: 0, to: cross },
    { value: size, kind: "edge", from: 0, to: cross },
  ];
  if (margin > 0 && margin * 2 < size) {
    targets.push({ value: margin, kind: "margin", from: 0, to: cross });
    targets.push({ value: size - margin, kind: "margin", from: 0, to: cross });
  }
  for (const o of others) {
    const start = axis === "x" ? o.x : o.y;
    const length = axis === "x" ? o.width : o.height;
    const crossStart = axis === "x" ? o.y : o.x;
    const crossLength = axis === "x" ? o.height : o.width;
    const extent = { from: crossStart, to: crossStart + crossLength };
    targets.push({ value: start, kind: "edge", ...extent });
    targets.push({ value: start + length / 2, kind: "center", ...extent });
    targets.push({ value: start + length, kind: "edge", ...extent });
  }
  return targets;
}

interface AxisSnap {
  delta: number;
  guides: Guide[];
}

/** Find the smallest adjustment that aligns any of `points` to any target within the threshold. */
function bestAxisSnap(
  axis: "x" | "y",
  points: readonly number[],
  targets: readonly Target[],
  moving: Box,
  threshold: number,
): AxisSnap | null {
  let best: number | null = null;
  for (const p of points) {
    for (const t of targets) {
      const d = t.value - p;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best) - EPS)) best = d;
    }
  }
  if (best === null) return null;

  // Collect every guide that coincides with the chosen adjustment.
  const guides: Guide[] = [];
  const mFrom = axis === "x" ? moving.y : moving.x;
  const mTo = axis === "x" ? bottom(moving) : right(moving);
  for (const p of points) {
    for (const t of targets) {
      if (Math.abs(t.value - (p + best)) > EPS) continue;
      const from = Math.min(mFrom, t.from);
      const to = Math.max(mTo, t.to);
      const position = t.value;
      const orientation = axis === "x" ? "v" : "h";
      const dupe = guides.find((g) => g.orientation === orientation && Math.abs(g.position - position) < EPS);
      if (dupe) {
        dupe.from = Math.min(dupe.from, from);
        dupe.to = Math.max(dupe.to, to);
      } else guides.push({ orientation, position, from, to, kind: t.kind });
    }
  }
  return { delta: best, guides };
}

const overlapsRange = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && a1 > b0;

interface SpacingSnap {
  delta: number;
  markers: SpacingMarker[];
}

/**
 * Equal-spacing snaps along one axis. Considers only boxes that overlap the moving box on the
 * cross axis (they are visually "in the same row/column").
 *  - centre between two boxes (equal gaps either side)
 *  - repeat the gap of an existing pair (place beyond either end)
 */
function spacingSnap(axis: "x" | "y", moving: Box, others: readonly Box[], threshold: number): SpacingSnap | null {
  const along = (b: Box) => (axis === "x" ? { start: b.x, end: right(b) } : { start: b.y, end: bottom(b) });
  const crossRange = (b: Box) => (axis === "x" ? { start: b.y, end: bottom(b) } : { start: b.x, end: right(b) });
  const mSize = axis === "x" ? moving.width : moving.height;
  const mStart = axis === "x" ? moving.x : moving.y;
  const mCross = crossRange(moving);

  const row = others
    .filter((o) => overlapsRange(crossRange(o).start, crossRange(o).end, mCross.start, mCross.end))
    .sort((a, b) => along(a).start - along(b).start);
  if (row.length < 2) return null;

  const crossMid = (mCross.start + mCross.end) / 2;
  type Candidate = { start: number; markers: SpacingMarker[] };
  const candidates: Candidate[] = [];
  const marker = (from: number, to: number): SpacingMarker => ({
    orientation: axis === "x" ? "h" : "v",
    from,
    to,
    at: crossMid,
  });

  for (let i = 0; i < row.length - 1; i++) {
    const a = along(row[i]!);
    const b = along(row[i + 1]!);
    const gap = b.start - a.end;
    if (gap < 0) continue;

    // Centre between A and B.
    const space = gap - mSize;
    if (space >= 0) {
      const start = a.end + space / 2;
      candidates.push({ start, markers: [marker(a.end, start), marker(start + mSize, b.start)] });
    }
    // Repeat the A–B gap after B and before A.
    candidates.push({ start: b.end + gap, markers: [marker(a.end, b.start), marker(b.end, b.end + gap)] });
    candidates.push({
      start: a.start - gap - mSize,
      markers: [marker(a.start - gap, a.start), marker(a.end, b.start)],
    });
  }

  let best: Candidate | null = null;
  for (const c of candidates) {
    const d = c.start - mStart;
    if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best.start - mStart))) best = c;
  }
  return best ? { delta: best.start - mStart, markers: best.markers } : null;
}

/**
 * Snap a moving axis-aligned box (callers pass the rotated element's AABB) against the canvas
 * (edges, centre lines, safe margins) and other elements (edges, centres, equal spacing).
 */
export function snapMove(
  moving: Box,
  others: readonly Box[],
  canvas: CanvasSize,
  settings: SnapSettings,
): SnapResult {
  if (!settings.enabled) return NO_SNAP;
  const { threshold, margin } = settings;

  const xTargets = axisTargets("x", others, canvas, margin);
  const yTargets = axisTargets("y", others, canvas, margin);
  const xSnap = bestAxisSnap("x", [moving.x, centerX(moving), right(moving)], xTargets, moving, threshold);
  const ySnap = bestAxisSnap("y", [moving.y, centerY(moving), bottom(moving)], yTargets, moving, threshold);

  let dx = xSnap?.delta ?? 0;
  let dy = ySnap?.delta ?? 0;
  const guides = [...(xSnap?.guides ?? []), ...(ySnap?.guides ?? [])];
  const spacing: SpacingMarker[] = [];

  // Spacing competes with alignment: only used when it is closer (or alignment found nothing).
  const afterY = { ...moving, y: moving.y + dy };
  const sx = spacingSnap("x", afterY, others, threshold);
  if (sx && (!xSnap || Math.abs(sx.delta) < Math.abs(xSnap.delta) - EPS)) {
    dx = sx.delta;
    spacing.push(...sx.markers);
    guides.splice(0, guides.length, ...guides.filter((g) => g.orientation !== "v"));
  }
  const afterX = { ...moving, x: moving.x + dx };
  const sy = spacingSnap("y", afterX, others, threshold);
  if (sy && (!ySnap || Math.abs(sy.delta) < Math.abs(ySnap.delta) - EPS)) {
    dy = sy.delta;
    spacing.push(...sy.markers);
    guides.splice(0, guides.length, ...guides.filter((g) => g.orientation !== "h"));
  }

  return { dx, dy, guides, spacing };
}

/** Snap a single coordinate (e.g. a dragged edge) on one axis. `moving` supplies the guide's extent. */
export function snapAxisValue(
  axis: "x" | "y",
  value: number,
  moving: Box,
  others: readonly Box[],
  canvas: CanvasSize,
  settings: SnapSettings,
): { value: number; guide: Guide } | null {
  if (!settings.enabled) return null;
  const targets = axisTargets(axis, others, canvas, settings.margin);
  const snap = bestAxisSnap(axis, [value], targets, moving, settings.threshold);
  return snap && snap.guides[0] ? { value: value + snap.delta, guide: snap.guides[0] } : null;
}

export interface ResizeEdges {
  left?: boolean;
  right?: boolean;
  top?: boolean;
  bottom?: boolean;
}

export interface ResizeSnapResult {
  box: Box;
  guides: Guide[];
}

/**
 * Snap the dragged edges of an axis-aligned (unrotated) box. Only the edges being dragged move;
 * the opposite edges stay fixed. Rotated elements are not edge-snapped while resizing.
 */
export function snapResize(
  box: Box,
  edges: ResizeEdges,
  others: readonly Box[],
  canvas: CanvasSize,
  settings: SnapSettings,
  minSize = 1,
): ResizeSnapResult {
  if (!settings.enabled) return { box, guides: [] };
  let { x, y, width, height } = box;
  const guides: Guide[] = [];
  const snapEdge = (axis: "x" | "y", value: number) => snapAxisValue(axis, value, box, others, canvas, settings);

  if (edges.left) {
    const s = snapEdge("x", x);
    if (s && width + (x - s.value) >= minSize) {
      width += x - s.value;
      x = s.value;
      guides.push(s.guide);
    }
  }
  if (edges.right) {
    const s = snapEdge("x", x + width);
    if (s && s.value - x >= minSize) {
      width = s.value - x;
      guides.push(s.guide);
    }
  }
  if (edges.top) {
    const s = snapEdge("y", y);
    if (s && height + (y - s.value) >= minSize) {
      height += y - s.value;
      y = s.value;
      guides.push(s.guide);
    }
  }
  if (edges.bottom) {
    const s = snapEdge("y", y + height);
    if (s && s.value - y >= minSize) {
      height = s.value - y;
      guides.push(s.guide);
    }
  }
  return { box: { x, y, width, height }, guides };
}

/** Pure maths around the segmentation network: no DOM, no ONNX, so it is unit-testable. */

const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

/**
 * RGBA pixels (size × size) → the network's input tensor data (1×3×size×size, channel-first).
 * Mirrors the reference preprocessing: scale by the image's brightest value, then ImageNet mean/std.
 * Alpha is ignored; fully transparent pixels count as black.
 */
export function preprocess(rgba: Uint8ClampedArray | Uint8Array, size: number): Float32Array {
  const n = size * size;
  if (rgba.length < n * 4) throw new RangeError("Pixel data is smaller than the expected input size.");
  let max = 0;
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3]! / 255;
    for (let c = 0; c < 3; c++) max = Math.max(max, rgba[i * 4 + c]! * a);
  }
  const scale = max > 0 ? 1 / max : 1;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3]! / 255;
    for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c]! * a * scale - MEAN[c]!) / STD[c]!;
  }
  return out;
}

/**
 * The network's saliency map → alpha values 0..255. The map is stretched to its own min..max (the
 * reference post-processing), so soft areas keep partial transparency. A flat map (nothing found, or
 * everything found) is returned as all-opaque rather than dividing by zero.
 */
export function toAlpha(map: Float32Array): Uint8ClampedArray {
  let min = Infinity;
  let max = -Infinity;
  for (const v of map) {
    if (Number.isNaN(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const out = new Uint8ClampedArray(map.length);
  const range = max - min;
  if (!Number.isFinite(range) || range < 1e-6) return out.fill(255);
  for (let i = 0; i < map.length; i++) out[i] = Math.round(((Number.isNaN(map[i]!) ? min : map[i]!) - min) / range * 255);
  return out;
}

/** Fraction of pixels that are mostly opaque; used to warn when almost nothing (or everything) was kept. */
export function keptFraction(alpha: Uint8ClampedArray): number {
  if (alpha.length === 0) return 0;
  let kept = 0;
  for (const a of alpha) if (a >= 128) kept++;
  return kept / alpha.length;
}

/** RGBA mask pixels (black, alpha = mask) for a size × size canvas. */
export function alphaToRgba(alpha: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(alpha.length * 4);
  for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i]!;
  return out;
}

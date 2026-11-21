/**
 * Everything the background remover loads, all served from this app's own origin and verified by hash.
 * Bump `MODEL_VERSION` (and the file name) when the model changes; the cache is keyed by URL.
 */
export const MODEL_VERSION = 1;
export const MODEL_NAME = "U²-Net (u2netp)";
export const MODEL_INPUT_SIZE = 320;

export interface RuntimeFile {
  id: "model" | "ort" | "wasm";
  url: string;
  sha256: string;
  bytes: number;
  label: string;
}

export const RUNTIME_FILES: readonly RuntimeFile[] = [
  { id: "model", url: "/models/u2netp-1.onnx", sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8", bytes: 4_574_861, label: "segmentation model" },
  // Keep these two hashes in sync with scripts/vendor-ort.mjs.
  { id: "ort", url: "/vendor/ort/ort.wasm.bundle.min.mjs", sha256: "51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd", bytes: 77_024, label: "runtime" },
  { id: "wasm", url: "/vendor/ort/ort-wasm-simd-threaded.wasm", sha256: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d", bytes: 14_848_852, label: "runtime engine" },
];

export const CACHE_NAME = `barnabas-bgremoval-v${MODEL_VERSION}`;

/** Largest picture we will process (pixels). Matches the 4096 px upload cap. */
export const MAX_PIXELS = 4096 * 4096;

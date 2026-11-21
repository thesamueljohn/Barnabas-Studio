"use client";

import { alphaToRgba, keptFraction, preprocess, toAlpha } from "./pipeline";
import { CACHE_NAME, MAX_PIXELS, MODEL_INPUT_SIZE, RUNTIME_FILES, type RuntimeFile } from "./manifest";
import { WORKER_SOURCE } from "./worker-source";

export type RemovalErrorCode = "unsupported" | "download" | "integrity" | "model" | "inference" | "too-large" | "cancelled" | "output";

export class BackgroundRemovalError extends Error {
  constructor(
    readonly code: RemovalErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "BackgroundRemovalError";
  }
}

export type RemovalStage =
  | { stage: "download"; label: string; done: number; total: number }
  | { stage: "load" }
  | { stage: "analyze" }
  | { stage: "apply" }
  | { stage: "encode" };

export interface RemovalResult {
  /** The picture with its background made transparent (PNG, same pixel size as the input). */
  blob: Blob;
  /** Fraction of pixels kept (mostly opaque). Near 0 or 1 means the result is probably not useful. */
  kept: number;
}

/** Can this browser run the model at all? The rest of the editor never depends on it. */
export function supportStatus(): { ok: true } | { ok: false; reason: string } {
  if (typeof Worker === "undefined") return { ok: false, reason: "This browser can't run background tasks (Web Workers)." };
  if (typeof WebAssembly === "undefined") return { ok: false, reason: "This browser doesn't support WebAssembly." };
  if (typeof crypto === "undefined" || !crypto.subtle) return { ok: false, reason: "Secure browser features are unavailable (the page must be served over HTTPS or localhost)." };
  return { ok: true };
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (buf: ArrayBuffer) => hex(await crypto.subtle.digest("SHA-256", buf));

const cancelled = () => new BackgroundRemovalError("cancelled", "Cancelled.");
const throwIfAborted = (signal?: AbortSignal) => {
  if (signal?.aborted) throw cancelled();
};

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

/**
 * One runtime file, cache first. The first use downloads it from this app's own server and stores it in the
 * browser's Cache API; afterwards no network is needed. Every file is checked against its expected hash, and a
 * corrupted cache entry is dropped and fetched again.
 */
async function loadFile(file: RuntimeFile, onStage: (s: RemovalStage) => void, signal?: AbortSignal): Promise<ArrayBuffer> {
  const cache = await openCache();
  const hit = await cache?.match(file.url).catch(() => undefined);
  if (hit) {
    const buf = await hit.arrayBuffer();
    if ((await sha256(buf)) === file.sha256) return buf;
    await cache?.delete(file.url);
  }

  let response: Response;
  try {
    response = await fetch(file.url, { signal });
  } catch {
    if (signal?.aborted) throw cancelled();
    throw new BackgroundRemovalError("download", `Couldn't download the ${file.label}. Check your connection and try again; it only needs to be downloaded once.`);
  }
  if (!response.ok || !response.body) throw new BackgroundRemovalError("download", `The ${file.label} isn't available (HTTP ${response.status}).`);

  const total = Number(response.headers.get("content-length")) || file.bytes;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let done = 0;
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      if (signal?.aborted) throw cancelled();
      throw new BackgroundRemovalError("download", `The download of the ${file.label} was interrupted.`);
    }
    if (chunk.done) break;
    chunks.push(chunk.value);
    done += chunk.value.length;
    onStage({ stage: "download", label: file.label, done, total });
  }
  const bytes = new Uint8Array(done);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  const buf = bytes.buffer;
  if ((await sha256(buf)) !== file.sha256) throw new BackgroundRemovalError("integrity", `The ${file.label} didn't match its expected checksum, so it was not used.`);
  await cache?.put(file.url, new Response(buf.slice(0), { headers: { "content-type": "application/octet-stream" } })).catch(() => undefined);
  return buf;
}

/** True when every runtime file is already stored locally (so the feature works with no network). */
export async function isInstalledOffline(): Promise<boolean> {
  const cache = await openCache();
  if (!cache) return false;
  for (const f of RUNTIME_FILES) if (!(await cache.match(f.url).catch(() => undefined))) return false;
  return true;
}

export async function clearInstalledModel(): Promise<void> {
  disposeRunner();
  if (typeof caches !== "undefined") await caches.delete(CACHE_NAME);
}

// ---- the worker -------------------------------------------------------------------------------

interface Runner {
  worker: Worker;
  urls: string[];
  nextId: number;
}

let runner: Promise<Runner> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
const IDLE_MS = 2 * 60_000;

export function disposeRunner(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  const current = runner;
  runner = null;
  void current?.then((r) => {
    r.worker.terminate();
    r.urls.forEach((u) => URL.revokeObjectURL(u));
  }).catch(() => undefined);
}

async function startRunner(onStage: (s: RemovalStage) => void, signal?: AbortSignal): Promise<Runner> {
  const buffers = new Map<string, ArrayBuffer>();
  for (const file of RUNTIME_FILES) {
    throwIfAborted(signal);
    buffers.set(file.id, await loadFile(file, onStage, signal));
  }
  throwIfAborted(signal);
  onStage({ stage: "load" });

  const ortUrl = URL.createObjectURL(new Blob([buffers.get("ort")!], { type: "text/javascript" }));
  const workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE.replace("%ORT_URL%", ortUrl)], { type: "text/javascript" }));
  const urls = [ortUrl, workerUrl];
  const worker = new Worker(workerUrl, { type: "module" });

  await new Promise<void>((resolve, reject) => {
    const fail = (message: string) => {
      worker.terminate();
      urls.forEach((u) => URL.revokeObjectURL(u));
      reject(new BackgroundRemovalError("model", message));
    };
    worker.onerror = (e) => fail(e.message || "The background-removal engine failed to start.");
    worker.onmessage = (e: MessageEvent<{ type: string; message?: string }>) => {
      if (e.data.type === "ready") resolve();
      else if (e.data.type === "error") fail(e.data.message ?? "The model failed to load.");
    };
    const wasm = buffers.get("wasm")!;
    const model = buffers.get("model")!;
    worker.postMessage({ type: "init", wasm, model }, [wasm, model]);
  });
  worker.onerror = null;
  return { worker, urls, nextId: 1 };
}

function getRunner(onStage: (s: RemovalStage) => void, signal?: AbortSignal): Promise<Runner> {
  if (!runner) {
    const attempt = startRunner(onStage, signal);
    runner = attempt;
    attempt.catch(() => {
      if (runner === attempt) runner = null; // allow a retry after a failure
    });
  }
  return runner;
}

function infer(r: Runner, input: Float32Array, signal?: AbortSignal): Promise<Float32Array> {
  const id = r.nextId++;
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      // Inference can't be interrupted, so stop the whole worker; the next run restarts it.
      disposeRunner();
      reject(cancelled());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    r.worker.onmessage = (e: MessageEvent<{ type: string; id?: number; output?: Float32Array; message?: string }>) => {
      if (e.data.id !== id) return;
      signal?.removeEventListener("abort", onAbort);
      if (e.data.type === "result" && e.data.output) resolve(e.data.output);
      else reject(new BackgroundRemovalError("inference", e.data.message ?? "The model couldn't process this picture."));
    };
    r.worker.postMessage({ type: "run", id, input, size: MODEL_INPUT_SIZE }, [input.buffer]);
  });
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Remove the background of an already-decoded picture, entirely on this device.
 * The picture is shrunk to the network's input size for analysis; the resulting mask is stretched back over
 * the ORIGINAL pixels, so colours and resolution are untouched and only the transparency is new.
 */
export async function removeBackground(
  source: { image: CanvasImageSource; width: number; height: number },
  options: { signal?: AbortSignal; onStage?: (s: RemovalStage) => void } = {},
): Promise<RemovalResult> {
  const { signal, onStage = () => undefined } = options;
  const support = supportStatus();
  if (!support.ok) throw new BackgroundRemovalError("unsupported", support.reason);
  if (source.width * source.height > MAX_PIXELS) {
    throw new BackgroundRemovalError("too-large", `This picture is larger than ${Math.round(Math.sqrt(MAX_PIXELS))} × ${Math.round(Math.sqrt(MAX_PIXELS))} px, which is more than the browser can safely process.`);
  }
  throwIfAborted(signal);

  const r = await getRunner(onStage, signal);
  throwIfAborted(signal);
  if (idleTimer) clearTimeout(idleTimer);

  onStage({ stage: "analyze" });
  const small = canvasOf(MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
  const sctx = small.getContext("2d", { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(source.image, 0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
  const input = preprocess(sctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE).data, MODEL_INPUT_SIZE);
  let output: Float32Array;
  try {
    output = await infer(r, input, signal);
  } finally {
    idleTimer = setTimeout(disposeRunner, IDLE_MS);
  }
  if (output.length !== MODEL_INPUT_SIZE * MODEL_INPUT_SIZE) throw new BackgroundRemovalError("output", "The model returned an unexpected result.");
  const alpha = toAlpha(output);

  throwIfAborted(signal);
  onStage({ stage: "apply" });
  await tick();
  const mask = canvasOf(MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
  mask.getContext("2d")!.putImageData(new ImageData(alphaToRgba(alpha) as Uint8ClampedArray<ArrayBuffer>, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE), 0, 0);
  const out = canvasOf(source.width, source.height);
  const ctx = out.getContext("2d")!;
  ctx.drawImage(source.image, 0, 0, source.width, source.height);
  ctx.globalCompositeOperation = "destination-in"; // keep the original pixels only where the mask is opaque
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, 0, 0, source.width, source.height);

  throwIfAborted(signal);
  onStage({ stage: "encode" });
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
  if (!blob) throw new BackgroundRemovalError("output", "The browser couldn't save the result (the picture may be too large).");
  return { blob, kept: keptFraction(alpha) };
}

// Test seam: browser tests set `window.__BARNABAS_E2E__` before the page loads so they can force the
// worker to be rebuilt (proving the next run is served from the local cache). Does nothing otherwise.
if (typeof window !== "undefined" && (window as unknown as { __BARNABAS_E2E__?: boolean }).__BARNABAS_E2E__) {
  (window as unknown as { __barnabasBg?: { dispose: () => void } }).__barnabasBg = { dispose: disposeRunner };
}

/**
 * The inference worker, as source text. It is turned into a Blob so the whole runtime can come from the
 * offline cache rather than the network, and so no bundler has to understand ONNX Runtime's loader.
 * `%ORT_URL%` is replaced with a blob: URL of the cached ONNX Runtime module.
 *
 * Protocol (all messages are plain objects):
 *   → { type: "init", wasm: ArrayBuffer, model: ArrayBuffer }      ← { type: "ready" } | { type: "error", message }
 *   → { type: "run", id, input: Float32Array, size }               ← { type: "result", id, output } | { type: "error", id, message }
 */
export const WORKER_SOURCE = `
import * as ort from "%ORT_URL%";
let session = null;
self.onmessage = async (event) => {
  const m = event.data;
  try {
    if (m.type === "init") {
      ort.env.wasm.numThreads = 1;      // multi-threading needs cross-origin isolation; 320x320 doesn't need it
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmBinary = m.wasm;  // never fetch the engine over the network
      session = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      self.postMessage({ type: "ready" });
    } else if (m.type === "run") {
      if (!session) throw new Error("The model is not loaded.");
      const input = new ort.Tensor("float32", m.input, [1, 3, m.size, m.size]);
      const outputs = await session.run({ [session.inputNames[0]]: input });
      const first = outputs[session.outputNames[0]];
      const data = new Float32Array(first.data);
      self.postMessage({ type: "result", id: m.id, output: data }, [data.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: "error", id: m.id, message: String((error && error.message) || error) });
  }
};
`;

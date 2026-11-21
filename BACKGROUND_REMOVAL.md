# Offline background removal

Select a picture → **Background → Remove background**. The model runs in a Web Worker on your device. Pictures are never uploaded, and after the first use (a one-time ≈19 MB copy of the model and its engine from this app's own server) it works with no internet connection.

## What was chosen, and why

| Piece | Choice | Licence | Notes |
|---|---|---|---|
| Model | **U²-Net, "u2netp" variant** (4.7 MB), ONNX | Apache-2.0 (U-2-Net repository). See caveat below | Small enough to ship in the repo and cache on a phone. Salient-object segmentation: good with one clear subject (people, products, animals). |
| Runtime | **ONNX Runtime Web 1.31.1**, WebAssembly build | MIT | Copied from `node_modules` to `public/vendor/ort` by `scripts/vendor-ort.mjs` (hash-checked). Served by this app, never from a CDN. |
| Execution | WebAssembly on 1 thread | n/a | Works everywhere and needs no cross-origin isolation. |

### Options evaluated
| Option | Verdict |
|---|---|
| `@imgly/background-removal` | **Rejected.** Its licence is "SEE LICENSE IN LICENSE.md" (copyleft/commercial dual licence, AGPL-family), which would put source-disclosure obligations on this app. Its model weights are also a separate licensing question. |
| RMBG-1.4 / RMBG-2.0 (Bria) | **Rejected.** Better quality, but the weights are under a non-commercial licence. |
| BiRefNet, IS-Net (full size) | Not chosen: 170–900 MB downloads. Better edges, but too heavy to ship or cache by default. A realistic upgrade path (add a second, optional model). |
| MODNet | Portrait-only. |
| Transformers.js (Apache-2.0) | Capable runner, but pulls a large dependency and a remote model hub by default; ONNX Runtime Web alone is enough. |
| WebGPU execution | **Not implemented.** For a 320×320 network on WASM the run takes well under a second, so WebGPU would add a larger engine file and a second code path for little gain. |

### Licence caveat for the model weights
The U-2-Net repository is Apache-2.0 and distributes these weights, but it has no separate weight licence or model card, and the network was trained on the DUTS-TR dataset whose terms are academic. The ONNX file is the copy published in the MIT-licensed rembg release assets. For commercial use, review this yourself. Details and the file hash are in `public/models/NOTICE.md`; the licence text is `public/models/LICENSE-U-2-Net.txt`.

## How it works
1. The original upload's pixels are read (never the already-processed copy, so re-running is idempotent).
2. They are shrunk to 320×320, normalised, and sent to the worker (`lib/bgremoval/pipeline.ts`, `worker-source.ts`).
3. The network returns a saliency map, stretched to 0–255 as the alpha mask (soft areas stay partly transparent).
4. The mask is stretched over the **original-resolution** pixels with `destination-in` compositing, so colours and size are untouched; only transparency is new.
5. The result is saved as a new PNG asset (`name (no background)`) with the same pixel size, and the element's `assetId` is swapped (frame, crop, filters unchanged) with `bgRemoved.originalAssetId` recording the original. One undo step. **Restore original image** swaps back.

## Offline behaviour
- Three same-origin files are needed: the model (`/models/u2netp-1.onnx`), the engine (`/vendor/ort/ort-wasm-simd-threaded.wasm`) and the runtime module (`/vendor/ort/ort.wasm.bundle.min.mjs`).
- On first use each is downloaded, **checked against a SHA-256 hash** (a mismatch is rejected and not cached), and stored in the browser's Cache API (`barnabas-bgremoval-v1`, versioned by `MODEL_VERSION`).
- Later runs read only from that cache and hand the bytes to the worker directly (the worker is built from a Blob), so no network request is made. A test blocks the network, rebuilds the worker, and still gets a result.
- The app *shell* itself is not yet cached for offline reload (Phase 6, service worker). Until then, "offline" means: once the editor is open, background removal keeps working with the network gone.

## Limits and honest caveats
- It is a small model. Edges are slightly soft (the mask is 320 px stretched over the picture), hair and fine detail are approximate, and busy scenes with several similar subjects can be wrong. Tested by eye on three stock photos (animal, person, product) plus a synthetic shape; results were good for the first two and decent for the third (it kept a kettle and dripper but left some wisps and a base). **It is not perfect segmentation.** Use Compare and Restore original.
- It cuts out the most prominent subject; it can't choose which of several objects to keep.
- Maximum 4096 × 4096 px (the upload cap). Processing takes roughly 1–3 s in a production build once loaded, longer on first use.
- The editor never depends on it: where Web Workers/WebAssembly/`crypto.subtle` are missing, the button is disabled with an explanation.
- Cancel stops the worker; the next run restarts it (about a second of model loading).
- The processed copy stays in your uploads library after you restore the original (delete it there if you don't want it).

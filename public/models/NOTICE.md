# Background-removal model

- **Model:** U²-Net, the small "u2netp" variant (4.7 MB), exported to ONNX.
- **Original work:** Xuebin Qin et al., "U²-Net: Going Deeper with Nested U-Structure for Salient Object Detection", Pattern Recognition 2020. Repository: https://github.com/xuebinqin/U-2-Net (Apache License 2.0, see `LICENSE-U-2-Net.txt`).
- **ONNX file:** `u2netp.onnx` as published in the rembg v0.0.0 release assets (https://github.com/danielgatis/rembg, MIT licence). SHA-256 `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`. Renamed `u2netp-1.onnx`; the number is this app's model version.
- **Licence caveat:** the U-2-Net repository is Apache-2.0 and distributes these weights, but it has no separate model-weight licence or model card. The network was trained on the DUTS-TR dataset, whose terms are academic. If you ship this commercially, review that yourself.
- **Runtime:** ONNX Runtime Web (MIT), copied from `node_modules` into `public/vendor/ort` by `scripts/vendor-ort.mjs`.
- The model runs entirely in the browser; images are never uploaded.

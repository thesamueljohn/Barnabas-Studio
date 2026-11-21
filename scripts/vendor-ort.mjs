// Copies the ONNX Runtime Web files the background remover needs from node_modules into public/vendor/ort,
// so the app serves its own runtime (no CDN, nothing fetched from a third party at run time).
// The files are .gitignored; this runs on install, before dev and before build. It fails loudly if the
// installed runtime differs from the version the app was built and tested against.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "onnxruntime-web", "dist");
const to = join(root, "public", "vendor", "ort");

// Keep in sync with src/lib/bgremoval/manifest.ts
const FILES = {
  "ort.wasm.bundle.min.mjs": "51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd",
  "ort-wasm-simd-threaded.wasm": "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d",
};

if (!existsSync(from)) {
  console.warn("[vendor-ort] onnxruntime-web is not installed yet; skipping (background removal will be unavailable).");
  process.exit(0);
}
mkdirSync(to, { recursive: true });
for (const [name, sha] of Object.entries(FILES)) {
  const actual = createHash("sha256").update(readFileSync(join(from, name))).digest("hex");
  if (actual !== sha) {
    console.error(`[vendor-ort] ${name} has an unexpected hash (${actual}). The installed onnxruntime-web differs from the tested version; update the hashes in scripts/vendor-ort.mjs and src/lib/bgremoval/manifest.ts after re-testing.`);
    process.exit(1);
  }
  copyFileSync(join(from, name), join(to, name));
}
console.log("[vendor-ort] runtime files copied to public/vendor/ort");

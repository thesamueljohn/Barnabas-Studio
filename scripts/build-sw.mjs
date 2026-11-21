// Generates public/sw.js from scripts/sw.template.js after `next build`: stamps the build id and lists every
// file in .next/static so the service worker can precache exactly this build.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Pure: turn a template and build facts into the worker source. Exported for tests. */
export function buildServiceWorker(template, { buildId, assets }) {
  if (!/^[\w-]+$/.test(buildId)) throw new Error(`Unexpected build id: ${buildId}`);
  return template.replace("__BUILD_ID__", buildId).replace("__STATIC_ASSETS__", JSON.stringify([...assets].sort(), null, 1));
}

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (!name.endsWith(".map")) out.push(full);
  }
  return out;
}

export function generate() {
  const staticDir = join(root, ".next", "static");
  const idFile = join(root, ".next", "BUILD_ID");
  if (!existsSync(staticDir) || !existsSync(idFile)) throw new Error("Run `next build` first (.next/static or BUILD_ID is missing).");
  const assets = listFiles(staticDir).map((f) => "/_next/static/" + relative(staticDir, f).split(sep).join("/"));
  const template = readFileSync(join(root, "scripts", "sw.template.js"), "utf8");
  const source = buildServiceWorker(template, { buildId: readFileSync(idFile, "utf8").trim(), assets });
  mkdirSync(join(root, "public"), { recursive: true });
  writeFileSync(join(root, "public", "sw.js"), source);
  return { assets: assets.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { assets } = generate();
  console.log(`[build-sw] public/sw.js generated (${assets} static files precached)`);
}

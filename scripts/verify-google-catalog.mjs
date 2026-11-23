// Dev-only: checks every catalog entry against the live Google Fonts CSS API. Run: node scripts/verify-google-catalog.mjs
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../src/lib/fonts/google/catalog.ts", import.meta.url), "utf8");
const W = { W4: [400, 700], W5: [300, 400, 500, 600, 700], W7: [300, 400, 500, 600, 700, 800] };
const rows = [...src.matchAll(/row\("([^"]+)", "(\w+)", (\[[^\]]*\]|W\d)(?:, (true|false))?\)/g)].map((m) => ({
  family: m[1], weights: m[3].startsWith("W") ? W[m[3]] : JSON.parse(m[3]), italic: m[4] === "true",
}));
const bad = [];
for (const r of rows) {
  const spec = r.italic ? `ital,wght@${[0, 1].flatMap((i) => r.weights.map((w) => `${i},${w}`)).join(";")}` : `wght@${r.weights.join(";")}`;
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(r.family).replace(/%20/g, "+")}:${spec}&display=swap`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 Chrome/120 Safari/537.36" } });
  if (!res.ok) bad.push(`${r.family}: HTTP ${res.status}`);
}
console.log(`${rows.length} entries checked, ${bad.length} failing`);
for (const b of bad) console.log(" ", b);
process.exit(bad.length ? 1 : 0);

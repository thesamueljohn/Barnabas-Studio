// One-off generator (run: node scripts/make-icons.mjs): renders the neutral "B" monogram (public/icon.svg) to the PNG sizes
// that installable web apps need. The PNGs are committed; this is only for regenerating them. No brand artwork is invented.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const svg = readFileSync(join(root, "public", "icon.svg"), "utf8");
const letter = /<text[\s\S]*?<\/text>/.exec(svg)[0];

// "any": the rounded tile. "maskable": full-bleed square with the letter inside the 80% safe zone (the OS applies its own mask).
const any = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 512 512">${svg.replace(/<\/?svg[^>]*>/g, "")}</svg>`;
const maskable = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 512 512"><rect width="512" height="512" fill="#2f6f5e"/><g transform="translate(256 256) scale(0.72) translate(-256 -256)">${letter}</g></svg>`;

const jobs = [
  ["icons/icon-192.png", 192, any],
  ["icons/icon-512.png", 512, any],
  ["icons/maskable-512.png", 512, maskable],
  ["../src/app/apple-icon.png", 180, maskable], // iOS draws its own rounded corners
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, make] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent">${make(size)}</body>`);
  writeFileSync(join(root, "public", file), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
  console.log("wrote", file);
}
await browser.close();

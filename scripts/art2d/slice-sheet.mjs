#!/usr/bin/env node
/**
 * Slices a horizontal 4-frame character sprite sheet into per-frame sprites.
 *
 * usage: node scripts/art2d/slice-sheet.mjs <sheet.png> <outPrefix> [targetH]
 *
 * Finds alpha-column clusters (contiguous non-empty column groups), keeps the
 * 4 largest left-to-right, crops each, scales all frames to the same height
 * (median, or targetH), bottom/feet-anchored, and writes
 * <outPrefix>-0, -0.25, -0.5, -0.75.png/.webp into public/models/art2d/.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "public/models/art2d");
const sharp = (await import(path.join(ROOT, "node_modules/sharp/lib/index.js"))).default;

const [sheet, prefix, targetHArg] = process.argv.slice(2);
if (!sheet || !prefix) {
  console.error("usage: slice-sheet.mjs <sheet.png> <outPrefix> [targetH]");
  process.exit(1);
}

const { data, info } = await sharp(sheet).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const col = new Uint32Array(W);
for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (data[(y * W + x) * 4 + 3] > 8) col[x]++;
// contiguous non-empty column groups (allow 2px gaps inside a cluster)
const clusters = [];
let start = -1, gap = 0;
for (let x = 0; x < W; x++) {
  if (col[x] > 0) {
    if (start < 0) start = x;
    gap = 0;
  } else if (start >= 0 && ++gap > 2) {
    clusters.push([start, x - gap]);
    start = -1;
  }
}
if (start >= 0) clusters.push([start, W - 1]);
// merge tiny noise clusters into neighbours; keep 4 largest by width
clusters.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
const four = clusters.slice(0, 4).sort((a, b) => a[0] - b[0]);
if (four.length < 4) {
  console.error(`only ${four.length} clusters found`);
  process.exit(1);
}
const T = ["0", "0.25", "0.5", "0.75"];
const frames = [];
for (let i = 0; i < 4; i++) {
  const [x0, x1] = four[i];
  const buf = await sharp(sheet).extract({ left: x0, top: 0, width: x1 - x0 + 1, height: H }).png().toBuffer();
  // tight-trim vertically
  const { data: d2, info: i2 } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let y0 = i2.height, y1 = -1;
  for (let y = 0; y < i2.height; y++) for (let x = 0; x < i2.width; x++) if (d2[(y * i2.width + x) * 4 + 3] > 8) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const trimmed = await sharp(buf).extract({ left: 0, top: y0, width: i2.width, height: y1 - y0 + 1 }).png().toBuffer();
  frames.push(trimmed);
}
const hs = await Promise.all(frames.map(async (f) => (await sharp(f).metadata()).height));
const targetH = targetHArg ? +targetHArg : hs.slice().sort((a, b) => a - b)[1];
for (let i = 0; i < 4; i++) {
  const m = await sharp(frames[i]).metadata();
  const w2 = Math.round((m.width * targetH) / m.height);
  const out = await sharp(frames[i]).resize(w2, targetH, { kernel: "lanczos3" }).png().toBuffer();
  const base = path.join(OUT, `${prefix}-${T[i]}`);
  await sharp(out).png().toFile(base + ".png");
  await sharp(out).webp({ quality: 92 }).toFile(base + ".webp");
  console.log(`${prefix}-${T[i]}`, w2 + "x" + targetH);
}

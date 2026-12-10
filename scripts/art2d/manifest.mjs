#!/usr/bin/env node
/**
 * Builds public/models/art2d/manifest.json for the 2D runtime.
 *
 * usage: node scripts/art2d/manifest.mjs <jobs.json>
 *
 * - sprite-kind jobs: re-places the accepted raw generation onto the blockout
 *   canvas (height match + feet anchor — same math as gen.mjs processSprite),
 *   crops to the alpha bbox and writes <id>.png/.webp. The anchor is
 *   re-expressed in the cropped file. Manifest id drops the leading "obj-" so
 *   it matches the sprite names in exterior-layout.json. Idempotent: always
 *   works from the raw file, never the cropped output.
 * - terrain tiles: one entry per terrain-i-j.png in OUT_DIR.
 * - already-cropped frames (boy-*, corgi-*) present in OUT_DIR get
 *   bottom-center anchors.
 * Every entry gets a tight bbox + 16x16 alpha occupancy grid for the
 * occlusion fade.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "public/models/art2d");
const RAW = path.join(ROOT, "2D素材库/raw");
const sharp = (await import(path.join(ROOT, "node_modules/sharp/lib/index.js"))).default;
const OCC = 16;

async function stats(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let i = 0; i < info.width * info.height; i++) {
    if (data[i * 4 + 3] > 8) {
      const x = i % info.width, y = (i / info.width) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const occ = new Array(OCC * OCC).fill(0);
  const cw = info.width / OCC, ch = info.height / OCC;
  for (let gy = 0; gy < OCC; gy++) {
    for (let gx = 0; gx < OCC; gx++) {
      let n = 0, m = 0;
      const xa = Math.floor(gx * cw), xb = Math.max(xa + 1, Math.floor((gx + 1) * cw));
      const ya = Math.floor(gy * ch), yb = Math.max(ya + 1, Math.floor((gy + 1) * ch));
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { m++; if (data[(y * info.width + x) * 4 + 3] > 8) n++; }
      occ[gy * OCC + gx] = Math.round((n / m) * 253);
    }
  }
  return { w: info.width, h: info.height, bbox: x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1], occ };
}

const jobsFile = process.argv[2];
const jobs = jobsFile ? JSON.parse(fs.readFileSync(jobsFile, "utf8")).jobs : [];
const manifest = fs.existsSync(path.join(OUT, "manifest.json"))
  ? JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"))
  : {};

/** pick the best raw attempt: highest bbox-rect overlap vs the blockout */
async function bestRaw(job) {
  const dir = path.join(RAW, job.id);
  if (!fs.existsSync(dir)) return null;
  const blk = job.blockout ? await stats(fs.readFileSync(job.blockout)) : null;
  let best = null, bestOv = -1;
  for (const f of fs.readdirSync(dir)) {
    if (!f.startsWith("raw-")) continue;
    const buf = fs.readFileSync(path.join(dir, f));
    const g = await stats(buf);
    if (!g.bbox || !blk?.bbox) continue;
    const ix = Math.max(0, Math.min(g.bbox[2], blk.bbox[2] * (g.bbox[3] - g.bbox[1]) / (blk.bbox[3] - blk.bbox[1])) - 0); // rect overlap via height-matched aspect
    const ga = (g.bbox[2] - g.bbox[0]) * (g.bbox[3] - g.bbox[1]);
    const ba = (blk.bbox[2] - blk.bbox[0]) * (blk.bbox[3] - blk.bbox[1]);
    const ar = (g.bbox[2] - g.bbox[0]) / (g.bbox[3] - g.bbox[1]);
    const br = (blk.bbox[2] - blk.bbox[0]) / (blk.bbox[3] - blk.bbox[1]);
    const ov = Math.min(ar, br) / Math.max(ar, br) * Math.min(ga, ba) / Math.max(ga, ba);
    void ix;
    if (ov > bestOv) { bestOv = ov; best = { f, buf, g }; }
  }
  return best;
}

for (const job of jobs) {
  if (job.kind !== "sprite") continue;
  const dir = path.join(RAW, job.id);
  // honour an explicit choice file (written by the force-accept step)
  let rawFile = fs.existsSync(path.join(dir, "chosen.txt"))
    ? fs.readFileSync(path.join(dir, "chosen.txt"), "utf8").trim()
    : null;
  let rawBuf = null;
  if (rawFile && fs.existsSync(path.join(dir, rawFile))) {
    rawBuf = fs.readFileSync(path.join(dir, rawFile));
  } else {
    const best = await bestRaw(job);
    rawBuf = best?.buf;
  }
  if (!rawBuf) { console.log("skip (no raw)", job.id); continue; }
  const blk = await stats(fs.readFileSync(job.blockout));
  if (!blk.bbox) { console.log("skip (empty blockout)", job.id); continue; }
  const gen = await stats(rawBuf);
  if (!gen.bbox) { console.log("skip (empty raw)", job.id); continue; }
  // place: height match, gen bbox bottom-centre onto the blockout anchor
  const s = (blk.bbox[3] - blk.bbox[1]) / (gen.bbox[3] - gen.bbox[1]);
  const gcx = gen.bbox[0] + (gen.bbox[2] - gen.bbox[0]) / 2;
  const sw = Math.max(1, Math.round(gen.w * s)), sh = Math.max(1, Math.round(gen.h * s));
  const ox = job.anchor[0] - gcx * s, oy = job.anchor[1] - gen.bbox[3] * s;
  const W = blk.w, H = blk.h;
  const resized = await sharp(rawBuf).ensureAlpha().resize(sw, sh, { kernel: "lanczos3" }).raw().toBuffer();
  const placed = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    const syi = (y - oy) | 0;
    if (syi < 0 || syi >= sh) continue;
    for (let x = 0; x < W; x++) {
      const sxi = (x - ox) | 0;
      if (sxi < 0 || sxi >= sw) continue;
      const si = (syi * sw + sxi) * 4, di = (y * W + x) * 4, sa = resized[si + 3] / 255;
      if (!sa) continue;
      placed[di] = resized[si] * sa + placed[di] * (1 - sa);
      placed[di + 1] = resized[si + 1] * sa + placed[di + 1] * (1 - sa);
      placed[di + 2] = resized[si + 2] * sa + placed[di + 2] * (1 - sa);
      placed[di + 3] = Math.max(placed[di + 3], resized[si + 3]);
    }
  }
  const ps = await stats(await sharp(placed, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
  if (!ps.bbox) { console.log("skip (empty placed)", job.id); continue; }
  const w = ps.bbox[2] - ps.bbox[0], h = ps.bbox[3] - ps.bbox[1];
  const cropped = await sharp(placed, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: ps.bbox[0], top: ps.bbox[1], width: w, height: h }).png().toBuffer();
  const base = path.join(OUT, job.id);
  await sharp(cropped).png().toFile(base + ".png");
  await sharp(cropped).webp({ quality: 92 }).toFile(base + ".webp");
  const cs = await stats(cropped);
  const id = job.id.replace(/^obj-/, "");
  // anchor: the blockout anchor point expressed in the cropped file
  manifest[id] = {
    id,
    file: `/models/art2d/${job.id}.webp`,
    w, h,
    anchor: [job.anchor[0] - ps.bbox[0], job.anchor[1] - ps.bbox[1]],
    ppm: 192,
    mirrorable: !id.startsWith("emote-") && id !== "cottage",
    bbox: cs.bbox,
    occ: cs.occ,
  };
  console.log("sprite", id, `${w}x${h}`, "anchor", manifest[id].anchor.map((v) => +v.toFixed(1)).join(","));
}

// terrain tiles
for (const f of fs.readdirSync(OUT)) {
  const m = f.match(/^terrain-(\d+)-(\d+)\.webp$/);
  if (!m) continue;
  const s = await stats(fs.readFileSync(path.join(OUT, f)));
  const id = `terrain-${m[1]}-${m[2]}`;
  manifest[id] = {
    id, file: `/models/art2d/${f}`, w: s.w, h: s.h,
    anchor: [s.w / 2, s.h / 2], ppm: 96, mirrorable: false,
    bbox: s.bbox, occ: s.occ,
  };
}

// sliced character frames already in OUT_DIR (boy-*, corgi-* webp)
for (const f of fs.readdirSync(OUT)) {
  const m = f.match(/^(boy|corgi)-(.+)\.webp$/);
  if (!m) continue;
  const id = `${m[1]}-${m[2]}`;
  if (manifest[id]) continue;
  const s = await stats(fs.readFileSync(path.join(OUT, f)));
  if (!s.bbox) continue;
  manifest[id] = {
    id, file: `/models/art2d/${f}`, w: s.w, h: s.h,
    anchor: [s.w / 2, s.h], ppm: 192, mirrorable: true,
    bbox: s.bbox, occ: s.occ,
  };
}

fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
console.log(`manifest.json: ${Object.keys(manifest).length} entries`);

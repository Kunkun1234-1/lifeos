#!/usr/bin/env node
/**
 * Repacks all outdoor/character sprites cleanly from 2D素材库/raw/
 * without the legacy blockout-canvas top-clipping bug, and rebuilds
 * public/models/art2d/manifest.json with tight alpha bboxes, 16x16 occupancy
 * grids, and accurate bottom-center anchors.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RAW_DIR = path.join(ROOT, "2D素材库/raw");
const MASTERS_DIR = path.join(ROOT, "2D素材库/masters");
const OUT_DIR = path.join(ROOT, "public/models/art2d");
const sharp = (await import(path.join(ROOT, "node_modules/sharp/lib/index.js"))).default;

const OCC = 16;

async function alphaStats(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] > 8) {
      const x = i % w;
      const y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const occ = new Array(OCC * OCC).fill(0);
  const cw = w / OCC;
  const ch = h / OCC;
  for (let gy = 0; gy < OCC; gy++) {
    for (let gx = 0; gx < OCC; gx++) {
      let n = 0;
      let m = 0;
      const xa = Math.floor(gx * cw);
      const xb = Math.max(xa + 1, Math.floor((gx + 1) * cw));
      const ya = Math.floor(gy * ch);
      const yb = Math.max(ya + 1, Math.floor((gy + 1) * ch));
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          m++;
          if (data[(y * w + x) * 4 + 3] > 8) n++;
        }
      }
      occ[gy * OCC + gx] = Math.round((n / m) * 253);
    }
  }
  return { w, h, bbox: x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1], occ };
}

function pickRaw(jobId) {
  const dir = path.join(RAW_DIR, jobId);
  if (!fs.existsSync(dir)) return null;
  const chosenFile = path.join(dir, "chosen.txt");
  if (fs.existsSync(chosenFile)) {
    const f = fs.readFileSync(chosenFile, "utf8").trim();
    if (fs.existsSync(path.join(dir, f))) return path.join(dir, f);
  }
  const raws = fs.readdirSync(dir).filter((f) => /^raw-\d+\.png$/.test(f)).sort();
  if (!raws.length) return null;
  // Prefer raw-1.png (initial cleanest match) unless chosen.txt overrides
  return path.join(dir, raws[0]);
}

// Target output heights (px at 192 px/m) for repacking unclipped sprites from raw.
// Note: exterior-layout.json scales objects to `wh` (in meters), while boy/corgi
// use their native w/ppm, h/ppm directly!
const REPACK_SPECS = [
  // Clipped outdoor objects (repack clean unclipped from raw)
  { jobId: "obj-cottage", id: "cottage", outName: "obj-cottage", targetH: 1440, anchorYFrac: 0.94, mirrorable: false },
  { jobId: "obj-tree-large", id: "tree-large", outName: "obj-tree-large", targetH: 960, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "obj-tree-medium", id: "tree-medium", outName: "obj-tree-medium", targetH: 720, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "obj-tree-small", id: "tree-small", outName: "obj-tree-small", targetH: 480, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "obj-bush-a", id: "bush-a", outName: "obj-bush-a", targetH: 300, anchorYFrac: 0.94, mirrorable: true },
  { jobId: "obj-bush-b", id: "bush-b", outName: "obj-bush-b", targetH: 260, anchorYFrac: 0.94, mirrorable: true },
  { jobId: "obj-lamp-cube", id: "lamp-cube", outName: "obj-lamp-cube", targetH: 260, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "obj-fence-straight", id: "fence-straight", outName: "obj-fence-straight", targetH: 340, anchorYFrac: 0.95, mirrorable: true },
  { jobId: "obj-fence-post", id: "fence-post", outName: "obj-fence-post", targetH: 240, anchorYFrac: 0.95, mirrorable: true },
  { jobId: "obj-rock-a", id: "rock-a", outName: "obj-rock-a", targetH: 220, anchorYFrac: 0.94, mirrorable: true },
  { jobId: "obj-rock-b", id: "rock-b", outName: "obj-rock-b", targetH: 220, anchorYFrac: 0.94, mirrorable: true },
  { jobId: "obj-cloud-a", id: "cloud-a", outName: "obj-cloud-a", targetH: 360, anchorYFrac: 0.5, mirrorable: true },
  { jobId: "obj-dog-ball", id: "dog-ball", outName: "obj-dog-ball", targetH: 140, anchorYFrac: 0.95, mirrorable: true },
  { jobId: "obj-observation-pavilion", id: "observation-pavilion", outName: "obj-observation-pavilion", targetH: 1120, anchorYFrac: 0.94, mirrorable: false },
  // Boy idle (match boy-walk-* height = 380px @ 192 px/m => ~1.98m)
  { jobId: "boy-idle-fl", id: "boy-idle-fl", outName: "boy-idle-fl", targetH: 380, anchorYFrac: 0.98, mirrorable: true },
  { jobId: "boy-idle-bl", id: "boy-idle-bl", outName: "boy-idle-bl", targetH: 380, anchorYFrac: 0.98, mirrorable: true },
  // Corgi poses (match corgi-walk-* height ~167px @ 192 px/m => ~0.87m)
  { jobId: "corgi-idle", id: "corgi-idle", outName: "corgi-idle", targetH: 170, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "corgi-sit", id: "corgi-sit", outName: "corgi-sit", targetH: 168, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "corgi-liedown", id: "corgi-liedown", outName: "corgi-liedown", targetH: 140, anchorYFrac: 0.95, mirrorable: true },
  { jobId: "corgi-sleep", id: "corgi-sleep", outName: "corgi-sleep", targetH: 138, anchorYFrac: 0.95, mirrorable: true },
  { jobId: "corgi-playball", id: "corgi-playball", outName: "corgi-playball", targetH: 172, anchorYFrac: 0.96, mirrorable: true },
  { jobId: "corgi-wag", id: "corgi-wag", outName: "corgi-wag", targetH: 172, anchorYFrac: 0.96, mirrorable: true },
];

const manifestPath = path.join(OUT_DIR, "manifest.json");
const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  : {};

for (const spec of REPACK_SPECS) {
  const rawPath = pickRaw(spec.jobId);
  if (!rawPath) {
    console.log("skip (missing raw):", spec.jobId);
    continue;
  }
  const rawBuf = fs.readFileSync(rawPath);
  const st = await alphaStats(rawBuf);
  if (!st.bbox) {
    console.log("skip (empty alpha):", spec.jobId);
    continue;
  }
  const [x0, y0, x1, y1] = st.bbox;
  const pad = 4;
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const right = Math.min(st.w, x1 + pad);
  const bottom = Math.min(st.h, y1 + pad);
  const cw = right - left;
  const ch = bottom - top;

  const scale = spec.targetH / ch;
  const nw = Math.max(1, Math.round(cw * scale));
  const nh = Math.max(1, Math.round(ch * scale));

  const outPngBuf = await sharp(rawBuf)
    .ensureAlpha()
    .extract({ left, top, width: cw, height: ch })
    .resize(nw, nh, { kernel: "lanczos3" })
    .png()
    .toBuffer();

  fs.mkdirSync(MASTERS_DIR, { recursive: true });
  await sharp(outPngBuf).png().toFile(path.join(MASTERS_DIR, `${spec.outName}.png`));
  await sharp(outPngBuf).webp({ quality: 92 }).toFile(path.join(OUT_DIR, `${spec.outName}.webp`));

  const cs = await alphaStats(outPngBuf);
  const b = cs.bbox || [0, 0, nw, nh];
  const anchorX = (b[0] + b[2]) / 2;
  const anchorY = b[1] + (b[3] - b[1]) * spec.anchorYFrac;

  manifest[spec.id] = {
    id: spec.id,
    file: `/models/art2d/${spec.outName}.webp`,
    w: nw,
    h: nh,
    anchor: [+anchorX.toFixed(1), +anchorY.toFixed(1)],
    ppm: 192,
    mirrorable: spec.mirrorable,
    bbox: b,
    occ: cs.occ,
  };
  console.log(`repacked ${spec.id.padEnd(22)} ${cw}x${ch} -> ${nw}x${nh} anchor=[${anchorX.toFixed(1)},${anchorY.toFixed(1)}]`);
}

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
console.log(`Updated manifest.json (${Object.keys(manifest).length} entries)`);

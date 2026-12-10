#!/usr/bin/env node
/**
 * Slices boy-walk-fl-v2 and boy-walk-bl-v2 (3x2 sheets: 4 walk frames + 1 idle)
 * using a SINGLE shared scale factor per sheet (anchored to the Idle pose height)
 * and head-centered horizontal anchors so the character's head stays rock-solid
 * with zero scale-pump or horizontal jitter across walk cycles.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RAW_CANDIDATES = [
  path.join(ROOT, "2D素材库/raw"),
  path.join(ROOT, "2D素材库/raw"),
];
const RAW_DIR = RAW_CANDIDATES.find((d) => fs.existsSync(d)) || RAW_CANDIDATES[0];
const MASTERS_DIR = fs.existsSync(path.join(ROOT, "2D素材库"))
  ? path.join(ROOT, "2D素材库/masters")
  : path.join(ROOT, "2D素材库/masters");
const OUT_DIR = path.join(ROOT, "public/models/art2d");
const sharp = (await import(path.join(ROOT, "node_modules/sharp/lib/index.js"))).default;

const OCC = 16;
const TARGET_IDLE_H = 380; // @ 192 px/m => ~1.98m tall

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function keySky(rgba, w, h) {
  const tol = 50;
  const softTol = 82;
  const samples = [];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 20));
  for (let x = 0; x < w; x += step) {
    for (const y of [2, h - 3]) {
      const i = (y * w + x) * 4;
      samples.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
    }
  }
  for (let y = 0; y < h; y += step) {
    for (const x of [2, w - 3]) {
      const i = (y * w + x) * 4;
      samples.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
    }
  }
  samples.sort((a, b) => a[2] - b[2]);
  const [bgR, bgG, bgB] = samples[Math.floor(samples.length / 2)] || [143, 193, 240];

  const isBg = (idx) => {
    const r = rgba[idx], g = rgba[idx + 1], b = rgba[idx + 2];
    return colorDist(r, g, b, bgR, bgG, bgB) < tol && b > r + 24 && b > g + 8;
  };

  const visited = new Uint8Array(w * h);
  const bgMask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  const push = (x, y) => {
    const p = y * w + x;
    if (visited[p]) return;
    visited[p] = 1;
    if (isBg(p * 4)) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x + 1 < w) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < h) push(x, y + 1);
  }

  for (let p = 0; p < w * h; p++) {
    if (bgMask[p]) {
      rgba[p * 4 + 3] = 0;
    } else {
      // Remove enclosed sky pockets between legs/arms (safe: navy pants are much darker than sky blue)
      const i = p * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      if (colorDist(r, g, b, bgR, bgG, bgB) < 38 && b > r + 28 && b > g + 10) {
        bgMask[p] = 1;
        rgba[i + 3] = 0;
      }
    }
  }

  // Soft 2-ring edge dehalo
  const ring1 = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (bgMask[p]) continue;
      if (
        bgMask[p - 1] || bgMask[p + 1] || bgMask[p - w] || bgMask[p + w] ||
        bgMask[p - w - 1] || bgMask[p - w + 1] || bgMask[p + w - 1] || bgMask[p + w + 1]
      ) {
        ring1[p] = 1;
      }
    }
  }
  const ring2 = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (bgMask[p] || ring1[p]) continue;
      if (ring1[p - 1] || ring1[p + 1] || ring1[p - w] || ring1[p + w]) ring2[p] = 1;
    }
  }
  for (let p = 0; p < w * h; p++) {
    if (!ring1[p] && !ring2[p]) continue;
    const i = p * 4;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const d = colorDist(r, g, b, bgR, bgG, bgB);
    if (b > r + 14 && b > g + 4 && d < softTol) {
      const t = Math.max(0, Math.min(1, (d - tol * 0.85) / (softTol - tol * 0.85)));
      const a = ring1[p] ? t : Math.max(0.35, t);
      rgba[i + 3] = Math.round(a * 255);
      if (a > 0.08 && a < 0.99) {
        rgba[i] = Math.max(0, Math.min(255, Math.round((r - (1 - a) * bgR) / a)));
        rgba[i + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - a) * bgG) / a)));
        rgba[i + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - a) * bgB) / a)));
      }
    }
  }
  return rgba;
}

function measureCell(rgba, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] > 16) {
      const x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  // Compute horizontal center of mass of the top 42% (head) so anchorX never shifts with leg swing
  const headBottom = y0 + Math.round((y1 - y0) * 0.42);
  let sumX = 0, count = 0;
  for (let y = y0; y <= headBottom; y++) {
    for (let x = x0; x <= x1; x++) {
      if (rgba[(y * w + x) * 4 + 3] > 64) {
        sumX += x;
        count++;
      }
    }
  }
  const headCenterX = count > 0 ? sumX / count : (x0 + x1) / 2;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1, headCenterX };
}

async function computeOcc(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] > 12) {
      const x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const occ = new Array(OCC * OCC).fill(0);
  const cw = w / OCC, ch = h / OCC;
  for (let gy = 0; gy < OCC; gy++) {
    for (let gx = 0; gx < OCC; gx++) {
      let n = 0, m = 0;
      const xa = Math.floor(gx * cw), xb = Math.max(xa + 1, Math.floor((gx + 1) * cw));
      const ya = Math.floor(gy * ch), yb = Math.max(ya + 1, Math.floor((gy + 1) * ch));
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        m++;
        if (data[(y * w + x) * 4 + 3] > 12) n++;
      }
      occ[gy * OCC + gx] = Math.round((n / m) * 253);
    }
  }
  return { w, h, bbox: x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1], occ };
}

async function processDirectionSheet(jobId, dirTag, manifest) {
  const srcPath = path.join(RAW_DIR, jobId, "raw-1.png");
  const meta = await sharp(srcPath).metadata();
  const W = meta.width, H = meta.height;
  const cols = 3, rows = 2;
  const cellW = Math.floor(W / cols), cellH = Math.floor(H / rows);

  // Order: R1C1=0, R1C2=0.25, R1C3=0.5, R2C1=0.75, R2C2=idle
  const ids = [
    `boy-walk-${dirTag}-0`,
    `boy-walk-${dirTag}-0.25`,
    `boy-walk-${dirTag}-0.5`,
    `boy-walk-${dirTag}-0.75`,
    `boy-idle-${dirTag}`,
  ];

  const extracted = [];
  for (let idx = 0; idx < ids.length; idx++) {
    const col = idx % cols, row = Math.floor(idx / cols);
    const left = col * cellW, top = row * cellH;
    const cw = col === cols - 1 ? W - left : cellW;
    const ch = row === rows - 1 ? H - top : cellH;
    const { data, info } = await sharp(srcPath)
      .extract({ left, top, width: cw, height: ch })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    keySky(data, info.width, info.height);
    const m = measureCell(data, info.width, info.height);
    extracted.push({ id: ids[idx], data, w: info.width, h: info.height, m });
  }

  // Lock uniform scale to the Idle frame's height so head & torso never pump-scale!
  const idleM = extracted[4].m;
  const sharedScale = TARGET_IDLE_H / (idleM.y1 - idleM.y0);

  fs.mkdirSync(MASTERS_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const item of extracted) {
    const { id, data, w, h, m } = item;
    const pad = 4;
    const left = Math.max(0, m.x0 - pad);
    const top = Math.max(0, m.y0 - pad);
    const right = Math.min(w, m.x1 + pad);
    const bottom = Math.min(h, m.y1 + pad);
    const cw = right - left;
    const ch = bottom - top;

    const nw = Math.max(1, Math.round(cw * sharedScale));
    const nh = Math.max(1, Math.round(ch * sharedScale));

    const pngBuf = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
      .extract({ left, top, width: cw, height: ch })
      .resize(nw, nh, { kernel: "lanczos3" })
      .png()
      .toBuffer();

    await sharp(pngBuf).png().toFile(path.join(MASTERS_DIR, `${id}.png`));
    await sharp(pngBuf).webp({ quality: 92 }).toFile(path.join(OUT_DIR, `${id}.webp`));

    const st = await computeOcc(pngBuf);
    const anchorX = (m.headCenterX - left) * sharedScale;
    const anchorY = (m.y1 - top) * sharedScale - 4;

    manifest[id] = {
      id,
      file: `/models/art2d/${id}.webp`,
      w: nw,
      h: nh,
      anchor: [+anchorX.toFixed(1), +anchorY.toFixed(1)],
      ppm: 192,
      mirrorable: true,
      bbox: st.bbox,
      occ: st.occ,
    };
    console.log(`sliced ${id.padEnd(20)} ${cw}x${ch} -> ${nw}x${nh} anchor=[${anchorX.toFixed(1)},${anchorY.toFixed(1)}]`);
  }
}

const manifestPath = path.join(OUT_DIR, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

await processDirectionSheet("boy-walk-fl-v2", "fl", manifest);
await processDirectionSheet("boy-walk-bl-v2", "bl", manifest);

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
console.log("Updated manifest.json with clean v2 boy walk & idle sprites!");

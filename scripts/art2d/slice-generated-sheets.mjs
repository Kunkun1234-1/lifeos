#!/usr/bin/env node
/**
 * Extracts clean transparent PNG masters and WebP runtime sprites from the
 * generated room cutaways, boy activity poses, and furniture sprite sheets.
 *
 * Uses exterior border BFS flood-fill + anti-aliased sky-blue dehalo so
 * interior blue details (windows, blue rug squares, water bowls, blue mecha
 * parts, yoga mat) remain 100% opaque while exterior edges have zero fringe.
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

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Removes sky-blue background via exterior BFS flood-fill + edge dehalo.
 */
function keyExteriorSky(rgba, w, h, opts = {}) {
  const tol = opts.tol ?? 44;
  const softTol = opts.softTol ?? 74;

  // Sample background RGB from border corners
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
  const med = samples[Math.floor(samples.length / 2)] || [143, 193, 240];
  const [bgR, bgG, bgB] = med;

  const isBgLike = (idx) => {
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const d = colorDist(r, g, b, bgR, bgG, bgB);
    // Require blue-dominant sky hue so warm/neutral objects never bleed
    return d < tol && b > r + 22 && b > g + 6;
  };

  const visited = new Uint8Array(w * h);
  const bgMask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const push = (x, y) => {
    const p = y * w + x;
    if (visited[p]) return;
    visited[p] = 1;
    if (isBgLike(p * 4)) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x + 1 < w) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < h) push(x, y + 1);
  }

  // Zero out exterior bg pixels
  for (let p = 0; p < w * h; p++) {
    if (bgMask[p]) {
      rgba[p * 4 + 3] = 0;
    }
  }

  // Optional enclosed sky-pocket removal (e.g. gap between boy's legs/arms)
  if (opts.removeInteriorSky) {
    for (let p = 0; p < w * h; p++) {
      if (bgMask[p]) continue;
      const i = p * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const d = colorDist(r, g, b, bgR, bgG, bgB);
      if (d < 34 && b > r + 30 && b > g + 12) {
        bgMask[p] = 1;
        rgba[i + 3] = 0;
      }
    }
  }

  // Soft 2-ring edge dehalo for pixels touching transparent exterior
  const edgeRing = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (bgMask[p]) continue;
      if (
        bgMask[p - 1] ||
        bgMask[p + 1] ||
        bgMask[p - w] ||
        bgMask[p + w] ||
        bgMask[p - w - 1] ||
        bgMask[p - w + 1] ||
        bgMask[p + w - 1] ||
        bgMask[p + w + 1]
      ) {
        edgeRing[p] = 1;
      }
    }
  }
  // Second outer ring
  const edgeRing2 = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (bgMask[p] || edgeRing[p]) continue;
      if (edgeRing[p - 1] || edgeRing[p + 1] || edgeRing[p - w] || edgeRing[p + w]) {
        edgeRing2[p] = 1;
      }
    }
  }

  for (let p = 0; p < w * h; p++) {
    if (!edgeRing[p] && !edgeRing2[p]) continue;
    const i = p * 4;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const d = colorDist(r, g, b, bgR, bgG, bgB);
    const blueTint = b > r + 14 && b > g + 4;
    if (blueTint && d < softTol) {
      const t = Math.max(0, Math.min(1, (d - tol * 0.85) / (softTol - tol * 0.85)));
      const a = edgeRing[p] ? t : Math.max(0.35, t);
      rgba[i + 3] = Math.round(a * 255);
      if (a > 0.08 && a < 0.99) {
        // Decontaminate sky-blue fringe
        rgba[i] = Math.max(0, Math.min(255, Math.round((r - (1 - a) * bgR) / a)));
        rgba[i + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - a) * bgG) / a)));
        rgba[i + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - a) * bgB) / a)));
      }
    }
  }

  // Remove tiny isolated speckles (< 25 px) left over
  const compVisited = new Uint8Array(w * h);
  const compQueue = new Int32Array(w * h);
  const compPixels = [];
  for (let p = 0; p < w * h; p++) {
    if (compVisited[p] || rgba[p * 4 + 3] <= 12) continue;
    let ch = 0;
    let ct = 0;
    compVisited[p] = 1;
    compQueue[ct++] = p;
    compPixels.length = 0;
    while (ch < ct) {
      const cur = compQueue[ch++];
      compPixels.push(cur);
      const x = cur % w;
      const y = (cur / w) | 0;
      const neighbors = [];
      if (x > 0) neighbors.push(cur - 1);
      if (x + 1 < w) neighbors.push(cur + 1);
      if (y > 0) neighbors.push(cur - w);
      if (y + 1 < h) neighbors.push(cur + w);
      for (const np of neighbors) {
        if (!compVisited[np] && rgba[np * 4 + 3] > 12) {
          compVisited[np] = 1;
          compQueue[ct++] = np;
        }
      }
    }
    if (compPixels.length < 30) {
      for (const sp of compPixels) rgba[sp * 4 + 3] = 0;
    }
  }

  return rgba;
}

async function computeStats(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] > 12) {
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
          if (data[(y * w + x) * 4 + 3] > 12) n++;
        }
      }
      occ[gy * OCC + gx] = Math.round((n / m) * 253);
    }
  }
  return { w, h, bbox: x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1], occ };
}

async function exportSpriteFromBuffer(rgba, w, h, spec, manifest) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] > 12) {
      const x = i % w;
      const y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) {
    console.warn("EMPTY sprite:", spec.id);
    return;
  }
  const pad = 4;
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const right = Math.min(w, x1 + 1 + pad);
  const bottom = Math.min(h, y1 + 1 + pad);
  const cw = right - left;
  const ch = bottom - top;

  const targetH = spec.targetH;
  const targetW = spec.targetW;
  let nw, nh;
  if (targetW && !targetH) {
    const s = targetW / cw;
    nw = Math.round(cw * s);
    nh = Math.round(ch * s);
  } else {
    const s = (targetH || 300) / ch;
    nw = Math.max(1, Math.round(cw * s));
    nh = Math.max(1, Math.round(ch * s));
  }

  const outPng = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left, top, width: cw, height: ch })
    .resize(nw, nh, { kernel: "lanczos3" })
    .png()
    .toBuffer();

  fs.mkdirSync(MASTERS_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fileBase = spec.fileBase || spec.id;
  await sharp(outPng).png().toFile(path.join(MASTERS_DIR, `${fileBase}.png`));
  await sharp(outPng).webp({ quality: 92 }).toFile(path.join(OUT_DIR, `${fileBase}.webp`));

  const st = await computeStats(outPng);
  const b = st.bbox || [0, 0, nw, nh];
  const anchorX = (b[0] + b[2]) / 2;
  const anchorY = b[1] + (b[3] - b[1]) * (spec.anchorYFrac ?? 0.92);

  manifest[spec.id] = {
    id: spec.id,
    file: `/models/art2d/${fileBase}.webp`,
    w: nw,
    h: nh,
    anchor: [+anchorX.toFixed(1), +anchorY.toFixed(1)],
    ppm: spec.ppm ?? 192,
    mirrorable: spec.mirrorable ?? true,
    bbox: b,
    occ: st.occ,
  };
  console.log(`exported ${spec.id.padEnd(24)} ${cw}x${ch} -> ${nw}x${nh} anchor=[${anchorX.toFixed(1)},${anchorY.toFixed(1)}]`);
}

async function processSingle(jobId, spec, manifest) {
  const srcPath = path.join(RAW_DIR, jobId, "raw-1.png");
  if (!fs.existsSync(srcPath)) {
    console.log("missing single:", srcPath);
    return;
  }
  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  keyExteriorSky(data, info.width, info.height, spec.keyOpts);
  await exportSpriteFromBuffer(data, info.width, info.height, spec, manifest);
}

async function processGridSheet(jobId, cols, rows, cells, manifest) {
  const srcPath = path.join(RAW_DIR, jobId, "raw-1.png");
  if (!fs.existsSync(srcPath)) {
    console.log("missing sheet:", srcPath);
    return;
  }
  const meta = await sharp(srcPath).metadata();
  const W = meta.width;
  const H = meta.height;
  const cellW = Math.floor(W / cols);
  const cellH = Math.floor(H / rows);

  for (let idx = 0; idx < cells.length; idx++) {
    const spec = cells[idx];
    if (!spec) continue;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const left = col * cellW;
    const top = row * cellH;
    const cw = col === cols - 1 ? W - left : cellW;
    const ch = row === rows - 1 ? H - top : cellH;

    const { data, info } = await sharp(srcPath)
      .extract({ left, top, width: cw, height: ch })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    keyExteriorSky(data, info.width, info.height, spec.keyOpts);
    await exportSpriteFromBuffer(data, info.width, info.height, spec, manifest);
  }
}

const manifestPath = path.join(OUT_DIR, "manifest.json");
const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  : {};

// 1. Interior Cutaway Rooms (1F & Loft)
await processSingle("room-ground", {
  id: "room-ground",
  fileBase: "room-ground",
  targetW: 1280,
  ppm: 96,
  anchorYFrac: 0.5,
  mirrorable: false,
  keyOpts: { tol: 56, softTol: 92 },
}, manifest);

await processSingle("room-loft", {
  id: "room-loft",
  fileBase: "room-loft",
  targetW: 1280,
  ppm: 96,
  anchorYFrac: 0.5,
  mirrorable: false,
  keyOpts: { tol: 56, softTol: 92 },
}, manifest);

// 2. Boy Activity Poses (2x2)
await processGridSheet("boy-activities-sheet", 2, 2, [
  { id: "boy-sit-desk", fileBase: "boy-sit-desk", targetH: 310, anchorYFrac: 0.94, mirrorable: true, keyOpts: { tol: 52, softTol: 82, removeInteriorSky: true } },
  { id: "boy-read-sofa", fileBase: "boy-read-sofa", targetH: 300, anchorYFrac: 0.94, mirrorable: true, keyOpts: { tol: 52, softTol: 82, removeInteriorSky: true } },
  { id: "boy-sleep-bed", fileBase: "boy-sleep-bed", targetH: 200, anchorYFrac: 0.88, mirrorable: true, keyOpts: { tol: 52, softTol: 82, removeInteriorSky: true } },
  { id: "boy-workout", fileBase: "boy-workout", targetH: 220, anchorYFrac: 0.92, mirrorable: true, keyOpts: { tol: 52, softTol: 82, removeInteriorSky: true } },
], manifest);

// 3. Furniture Sheet 1: Core Interior + Yoga Mat (3x2)
await processGridSheet("furniture-sheet-1", 3, 2, [
  { id: "desk", fileBase: "furn-desk", targetH: 360, anchorYFrac: 0.86 },
  { id: "small-table", fileBase: "furn-small-table", targetH: 290, anchorYFrac: 0.88 },
  { id: "bookshelf", fileBase: "furn-bookshelf", targetH: 460, anchorYFrac: 0.90 },
  { id: "sofa", fileBase: "furn-sofa", targetH: 340, anchorYFrac: 0.84 },
  { id: "bed", fileBase: "furn-bed", targetH: 360, anchorYFrac: 0.84 },
  { id: "yoga-mat", fileBase: "furn-yoga-mat", targetH: 200, anchorYFrac: 0.72, keyOpts: { tol: 32, softTol: 54 } },
], manifest);

// 4. Furniture Sheet 2: Rugs, Plants, Lamps (3x2)
await processGridSheet("furniture-sheet-2", 3, 2, [
  { id: "checker-rug", fileBase: "furn-checker-rug", targetH: 260, anchorYFrac: 0.55 },
  { id: "round-rug", fileBase: "furn-round-rug", targetH: 250, anchorYFrac: 0.55 },
  { id: "potted-tree", fileBase: "furn-potted-tree", targetH: 340, anchorYFrac: 0.92 },
  { id: "monstera", fileBase: "furn-monstera", targetH: 300, anchorYFrac: 0.92 },
  { id: "cube-lamp-small", fileBase: "furn-cube-lamp-small", targetH: 170, anchorYFrac: 0.88 },
  { id: "floor-lamp", fileBase: "furn-floor-lamp", targetH: 380, anchorYFrac: 0.95 },
], manifest);

// 5. Furniture Sheet 3: Wall Hangings & Pet Items (3x2)
await processGridSheet("furniture-sheet-3", 3, 2, [
  { id: "wall-board", fileBase: "furn-wall-board", targetH: 250, anchorYFrac: 0.55 },
  { id: "picture-frame", fileBase: "furn-picture-frame", targetH: 230, anchorYFrac: 0.55 },
  { id: "pixel-clock", fileBase: "furn-pixel-clock", targetH: 170, anchorYFrac: 0.55 },
  { id: "photo-grid", fileBase: "furn-photo-grid", targetH: 250, anchorYFrac: 0.55 },
  { id: "corgi-cushion", fileBase: "furn-corgi-cushion", targetH: 180, anchorYFrac: 0.84 },
  { id: "dog-bowl", fileBase: "furn-dog-bowl", targetH: 140, anchorYFrac: 0.86 },
], manifest);

// 6. Furniture Sheet 4: Tabletop Collectibles (3x2)
await processGridSheet("furniture-sheet-4", 3, 2, [
  { id: "book-stack", fileBase: "furn-book-stack", targetH: 150, anchorYFrac: 0.84 },
  { id: "gramophone", fileBase: "furn-gramophone", targetH: 180, anchorYFrac: 0.88 },
  { id: "gold-bank", fileBase: "furn-gold-bank", targetH: 160, anchorYFrac: 0.88 },
  { id: "bonsai", fileBase: "furn-bonsai", targetH: 180, anchorYFrac: 0.88 },
  { id: "coffee-set", fileBase: "furn-coffee-set", targetH: 140, anchorYFrac: 0.84 },
  { id: "mecha-figure", fileBase: "furn-mecha-figure", targetH: 180, anchorYFrac: 0.90 },
], manifest);

// 7. Furniture Sheet 5: Trophy, Pillow & Outdoor Shop Props (3x2, last empty)
await processGridSheet("furniture-sheet-5", 3, 2, [
  { id: "trophy", fileBase: "furn-trophy", targetH: 180, anchorYFrac: 0.90 },
  { id: "cat-pillow", fileBase: "furn-cat-pillow", targetH: 150, anchorYFrac: 0.84 },
  { id: "garden-fountain", fileBase: "furn-garden-fountain", targetH: 290, anchorYFrac: 0.88 },
  { id: "flower-rack", fileBase: "furn-flower-rack", targetH: 290, anchorYFrac: 0.88 },
  { id: "telescope", fileBase: "furn-telescope", targetH: 310, anchorYFrac: 0.94 },
  null,
], manifest);

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
console.log(`Updated manifest.json (${Object.keys(manifest).length} total entries)`);

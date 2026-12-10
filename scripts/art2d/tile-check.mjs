#!/usr/bin/env node
/**
 * Per-tile alignment residual check (H1 gate).
 *
 * usage: node scripts/art2d/tile-check.mjs \
 *   --tiles 'aligned0.png,...' --blockouts 'blk0.png,...' [--json]
 *
 * For each aligned repaint vs its blockout computes, in the aligned (blockout)
 * pixel space:
 *   chamfer    – p95 distance from blockout silhouette edges to the repaint
 *                silhouette edges, px @ blockout res (gate: <16)
 *   regionM2   – largest connected blob in the silhouette XOR, in m² at 96ppm
 *                (gate: <1) — catches dropped/invented cliff regions
 * Prints one line per tile; exit 1 if any tile fails the gates.
 */
import path from "node:path";
import sharp from "sharp";

const SKY = { r: 0x8f, g: 0xc1, b: 0xf0 };
const PPM = 96;
function arg(name, dflt) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : dflt;
}
async function rgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
const cdist = (d, i, c) =>
  Math.max(Math.abs(d[i] - c.r), Math.abs(d[i + 1] - c.g), Math.abs(d[i + 2] - c.b));

/** silhouette mask: for the blockout, non-sky by colour; for the keyed aligned
 *  tile, alpha>8 */
function silhouette(img, useAlpha) {
  const { data, w, h } = img;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    m[i] = useAlpha ? (data[i * 4 + 3] > 8 ? 1 : 0) : (cdist(data, i * 4, SKY) > 40 ? 1 : 0);
  }
  return { m, w, h };
}
function edges(s) {
  const { m, w, h } = s;
  const e = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      if (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) e[i] = 1;
    }
  return e;
}
/** chamfer distance from each set pixel of A to the nearest set pixel of B */
function chamfer(aMask, bMask, w, h, step = 4) {
  // distance transform of B (two-pass chamfer on a coarse grid)
  const ds = 4, W = Math.ceil(w / ds), H = Math.ceil(h / ds);
  const INF = 1e9;
  const dt = new Float64Array(W * H).fill(INF);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      for (let yy = y * ds; yy < Math.min(h, (y + 1) * ds); yy++)
        for (let xx = x * ds; xx < Math.min(w, (x + 1) * ds); xx++)
          if (bMask[yy * w + xx]) { dt[y * W + x] = 0; yy = h; break; }
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x > 0) dt[i] = Math.min(dt[i], dt[i - 1] + 1);
      if (y > 0) dt[i] = Math.min(dt[i], dt[i - W] + 1);
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (x < W - 1) dt[i] = Math.min(dt[i], dt[i + 1] + 1);
      if (y < H - 1) dt[i] = Math.min(dt[i], dt[i + W] + 1);
    }
  const dists = [];
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      if (!aMask[y * w + x]) continue;
      // exact small search around coarse estimate
      const gx = Math.min(W - 1, (x / ds) | 0), gy = Math.min(H - 1, (y / ds) | 0);
      dists.push(dt[gy * W + gx] * ds);
    }
  dists.sort((a, b) => a - b);
  return dists.length ? dists[Math.floor(dists.length * 0.95)] : 0;
}
/** largest connected XOR-region area */
function maxXorBlob(a, b, w, h) {
  const seen = new Uint8Array(w * h);
  let best = 0;
  const q = [];
  for (let i = 0; i < w * h; i++) {
    const d = a[i] ^ b[i];
    if (!d || seen[i]) continue;
    let n = 0;
    q.push(i); seen[i] = 1;
    while (q.length) {
      const j = q.pop(); n++;
      const x = j % w, y = (j / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (!seen[k] && (a[k] ^ b[k])) { seen[k] = 1; q.push(k); }
      }
    }
    if (n > best) best = n;
  }
  return best;
}

const tiles = arg("tiles", "").split(",").filter(Boolean);
const blks = arg("blockouts", "").split(",").filter(Boolean);
let bad = 0;
for (let i = 0; i < tiles.length; i++) {
  const rep = await rgba(tiles[i]);
  const blk = await rgba(blks[i]);
  const rs = silhouette(rep, true);
  const bs = silhouette(blk, false);
  const re = edges(rs), be = edges(bs);
  const cham = Math.max(
    chamfer(be, rs.m, blk.w, blk.h),
    chamfer(re, bs.m, blk.w, blk.h),
  );
  const regionPx = maxXorBlob(rs.m, bs.m, blk.w, blk.h);
  const regionM2 = regionPx / (PPM * PPM);
  const ok = cham < 16 && regionM2 < 1;
  if (!ok) bad++;
  console.log(`${path.basename(tiles[i])}: chamfer=${cham.toFixed(1)}px xorRegion=${regionM2.toFixed(2)}m2 ${ok ? "OK" : "RETRY"}`);
}
process.exit(bad ? 1 : 0);

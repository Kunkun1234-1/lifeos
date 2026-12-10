#!/usr/bin/env node
/**
 * Aligns AI-repainted terrain tiles back onto their blockout renders.
 *
 * Repaints drift (rotation, scale, translation) relative to the blockout even
 * though the tile framing is identical. For each tile we search a small
 * affine (theta, uniform scale, translation) that best matches two binary
 * masks derived from both images — the non-sky silhouette and the green
 * ground region — then bilinear-warp the full-res repaint into blockout
 * pixel space, flood-fill-key the sky from the borders, and write a tile
 * that lines up with its neighbours exactly.
 *
 * usage:
 *   node scripts/art2d/align-terrain.mjs \
 *     --tiles 'rep0.png,rep1.png,rep2.png,rep3.png' \
 *     --blockouts 'blk0.png,blk1.png,blk2.png,blk3.png' \
 *     --outdir <dir>
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SKY = { r: 0x8f, g: 0xc1, b: 0xf0 };

function arg(name, dflt) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : dflt;
}

async function rgba(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

function borderSky(img) {
  // median colour of the outer 8px ring (the repaint's own sky tint)
  const { data, w, h } = img;
  const rs = [], gs = [], bs = [];
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      if (x > 8 && x < w - 8 && y > 8 && y < h - 8) continue;
      const i = (y * w + x) * 4;
      rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]);
    }
  }
  const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
  return { r: med(rs), g: med(gs), b: med(bs) };
}

const cdist = (data, i, c) =>
  Math.max(Math.abs(data[i] - c.r), Math.abs(data[i + 1] - c.g), Math.abs(data[i + 2] - c.b));

function masks(img, sky, out) {
  // downsample to `out` px wide; m1 = non-sky silhouette, m2 = green top
  const { data, w, h } = img;
  const s = w / out;
  const m1 = new Uint8Array(out * out), m2 = new Uint8Array(out * out);
  const lum = new Float32Array(out * out);
  const ch = Math.ceil(s);
  for (let y = 0; y < out; y++) {
    for (let x = 0; x < out; x++) {
      let ns = 0, gr = 0, n = 0, lsum = 0;
      for (let yy = Math.floor(y * s); yy < Math.min(h, Math.floor(y * s) + ch); yy++) {
        for (let xx = Math.floor(x * s); xx < Math.min(w, Math.floor(x * s) + ch); xx++) {
          const i = (yy * w + xx) * 4;
          n++;
          if (cdist(data, i, sky) > 34) ns++;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (g > r + 8 && g > b + 8 && g > 70) gr++;
          lsum += 0.3 * r + 0.6 * g + 0.1 * b;
        }
      }
      if (ns * 2 > n) m1[y * out + x] = 1;
      if (gr * 2 > n) m2[y * out + x] = 1;
      lum[y * out + x] = lsum / n;
    }
  }
  // edge mask: strong luminance gradients (cliff boundaries, path edges)
  const m3 = new Uint8Array(out * out);
  for (let y = 1; y < out - 1; y++) {
    for (let x = 1; x < out - 1; x++) {
      const gx = lum[y * out + x + 1] - lum[y * out + x - 1];
      const gy = lum[(y + 1) * out + x] - lum[(y - 1) * out + x];
      if (gx * gx + gy * gy > 30 * 30) m3[y * out + x] = 1;
    }
  }
  // dilate edges by 1px for a soft match
  const m3d = new Uint8Array(out * out);
  for (let y = 1; y < out - 1; y++) for (let x = 1; x < out - 1; x++)
    if (m3[y * out + x])
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m3d[(y + dy) * out + x + dx] = 1;
  return { m1, m2, m3, m3d, w: out };
}

function centroid(m, W) {
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { sx += x; sy += y; n++; }
  return n ? [sx / n, sy / n] : null;
}

function iou(a, b) {
  let inter = 0, union = 0;
  for (let i = 0; i < a.length; i++) { union += a[i] | b[i]; inter += a[i] & b[i]; }
  return union ? inter / union : 1;
}

/** sample repaint mask `rm` into blockout frame: b = s*R(t)*(r - rc) + tr */
function warpMask(rm, rw, W, t, s, tx, ty) {
  const out = new Uint8Array(W * W);
  const rc = rw / 2, c = Math.cos(t), sn = Math.sin(t);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - tx, dy = y - ty;
      const rx = (c * dx + sn * dy) / s + rc;
      const ry = (-sn * dx + c * dy) / s + rc;
      const xi = rx | 0, yi = ry | 0;
      if (xi >= 0 && yi >= 0 && xi < rw && yi < rw) out[y * W + x] = rm[yi * rw + xi];
    }
  }
  return out;
}

function score(b1, b2, b3d, r1, r2, r3) {
  // edge term: fraction of repaint edges landing on (dilated) blockout edges
  let hit = 0, n = 0;
  for (let i = 0; i < r3.length; i++) { n += r3[i]; hit += r3[i] & b3d[i]; }
  const edge = n ? hit / n : 0;
  return 0.35 * iou(b1, r1) + 0.3 * iou(b2, r2) + 0.35 * edge;
}

function bestPose(blk, rep, res) {
  // res = working mask resolution; masks are res x res
  const B1 = blk.m1, B2 = blk.m2, B3d = blk.m3d, W = res;
  const cb1 = centroid(B1, W), cb2 = centroid(B2, W);
  let best = { score: -1, t: 0, s: 1, tx: W / 2, ty: W / 2 };
  for (let deg = -15; deg <= 15; deg += 1) {
    const t = (deg * Math.PI) / 180;
    for (let s = 0.55; s <= 1.15; s += 0.025) {
      const r1 = warpMask(rep.m1, rep.w, W, t, s, W / 2, W / 2);
      const cr1 = centroid(r1, W);
      const c1 = cr1 || [W / 2, W / 2];
      const tx = W / 2 + (cb1 ? cb1[0] : W / 2) - c1[0];
      const ty = W / 2 + (cb1 ? cb1[1] : W / 2) - c1[1];
      void cb2;
      const sc = score(B1, B2, B3d, warpMask(rep.m1, rep.w, W, t, s, tx, ty), warpMask(rep.m2, rep.w, W, t, s, tx, ty), warpMask(rep.m3, rep.w, W, t, s, tx, ty));
      if (sc > best.score) best = { score: sc, t, s, tx, ty };
    }
  }
  // refine
  let b2v = best;
  for (let dt = -0.02; dt <= 0.02; dt += 0.005) {
    for (let ds = -0.03; ds <= 0.03; ds += 0.01) {
      for (let dx = -4; dx <= 4; dx += 2) {
        for (let dy = -4; dy <= 4; dy += 2) {
          const sc = score(B1, B2, B3d, warpMask(rep.m1, rep.w, W, b2v.t + dt, b2v.s + ds, b2v.tx + dx, b2v.ty + dy), warpMask(rep.m2, rep.w, W, b2v.t + dt, b2v.s + ds, b2v.tx + dx, b2v.ty + dy), warpMask(rep.m3, rep.w, W, b2v.t + dt, b2v.s + ds, b2v.tx + dx, b2v.ty + dy));
          if (sc > b2v.score) b2v = { score: sc, t: b2v.t + dt, s: b2v.s + ds, tx: b2v.tx + dx, ty: b2v.ty + dy };
        }
      }
    }
  }
  return b2v;
}

/** bilinear warp repaint RGBA into blockout WxH pixel space */
function warpImage(rep, W, H, pose) {
  const { data, w, h } = rep;
  const rc = w / 2;
  const out = Buffer.alloc(W * H * 4);
  const c = Math.cos(pose.t), sn = Math.sin(pose.t);
  // scale pose from search res to full-res: translation & centres scale by W/res — pose.tx/ty already in res units; caller passes them scaled
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - pose.tx, dy = y - pose.ty;
      const rx = (c * dx + sn * dy) / pose.s + rc;
      const ry = (-sn * dx + c * dy) / pose.s + rc;
      const x0 = Math.floor(rx), y0 = Math.floor(ry);
      const fx = rx - x0, fy = ry - y0;
      const o = (y * W + x) * 4;
      if (x0 < -1 || y0 < -1 || x0 >= w || y0 >= h) continue;
      for (let ch = 0; ch < 4; ch++) {
        const p = (x1, y1) =>
          x1 >= 0 && y1 >= 0 && x1 < w && y1 < h ? data[(y1 * w + x1) * 4 + ch] : 0;
        out[o + ch] =
          p(x0, y0) * (1 - fx) * (1 - fy) + p(x0 + 1, y0) * fx * (1 - fy) +
          p(x0, y0 + 1) * (1 - fx) * fy + p(x0 + 1, y0 + 1) * fx * fy;
      }
    }
  }
  return out;
}

/** flood-fill key: remove border-connected sky, feather the boundary */
function keySky(buf, W, H, sky) {
  const TOL = 46, SOFT = 26;
  const filled = new Uint8Array(W * H);
  const q = [];
  const tryPush = (x, y) => {
    const i = y * W + x;
    if (filled[i]) return;
    if (cdist(buf, i * 4, sky) < TOL) { filled[i] = 1; q.push(i); }
  };
  for (let x = 0; x < W; x++) { tryPush(x, 0); tryPush(x, H - 1); }
  for (let y = 0; y < H; y++) { tryPush(0, y); tryPush(W - 1, y); }
  while (q.length) {
    const i = q.pop(), x = i % W, y = (i / W) | 0;
    if (x > 0) tryPush(x - 1, y);
    if (x < W - 1) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y < H - 1) tryPush(x, y + 1);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (filled[i]) { buf[i * 4 + 3] = 0; continue; }
      // boundary pixels: partial alpha by colour distance to the sky
      const near =
        (x > 0 && filled[i - 1]) || (x < W - 1 && filled[i + 1]) ||
        (y > 0 && filled[i - W]) || (y < H - 1 && filled[i + W]);
      if (near) {
        const d = cdist(buf, i * 4, sky);
        if (d < TOL + SOFT) buf[i * 4 + 3] = Math.round(((d - TOL) / SOFT) * 255);
      }
    }
  }
}

async function main() {
  const tiles = arg("tiles", "").split(",").filter(Boolean);
  const blks = arg("blockouts", "").split(",").filter(Boolean);
  const outdir = arg("outdir", ".");
  if (tiles.length !== blks.length || !tiles.length) {
    console.error("need --tiles and --blockouts lists of equal length");
    process.exit(1);
  }
  fs.mkdirSync(outdir, { recursive: true });
  const RES = 200;
  for (let i = 0; i < tiles.length; i++) {
    const rep = await rgba(tiles[i]);
    const blk = await rgba(blks[i]);
    const repSky = borderSky(rep);
    const repM = masks(rep, repSky, RES);
    const blkM = masks(blk, SKY, RES);
    const pose = bestPose(blkM, repM, RES);
    // pose was found in RES-space: s_res = s_full * (rep.w/blk.w) * (blk.w/RES)/(rep.w/RES) = s_full * blk.w/rep.w... convert
    const k = blk.w / RES;
    const full = { t: pose.t, s: pose.s * (blk.w / rep.w), tx: pose.tx * k, ty: pose.ty * k };
    const warped = warpImage(rep, blk.w, blk.h, full);
    keySky(warped, blk.w, blk.h, SKY);
    const out = path.join(outdir, `aligned-${i}-${path.basename(tiles[i])}`);
    await sharp(warped, { raw: { width: blk.w, height: blk.h, channels: 4 } }).png().toFile(out);
    console.log(
      `${path.basename(tiles[i])}: theta=${((pose.t * 180) / Math.PI).toFixed(2)}deg s=${pose.s.toFixed(3)} t=(${pose.tx.toFixed(1)},${pose.ty.toFixed(1)}) score=${pose.score.toFixed(3)} -> ${out}`,
    );
  }
}
main().catch((e) => { console.error(e); process.exit(1); });

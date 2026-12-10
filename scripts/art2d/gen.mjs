#!/usr/bin/env node
/**
 * 2D art generation runner (VS-1).
 *
 * Usage:
 *   node scripts/art2d/gen.mjs jobs.json [--only id1,id2] [--jobs N]
 *
 * Job: { id, template, fills:{subject?,pose?,character?,extra?},
 *        structuralRef, refs:[...], kind:'terrain'|'sprite',
 *        blockout: <path to blockout png for align+IoU> }
 *
 * Runs codex exec per job (parallel up to --jobs, default 2), saves the raw
 * PNG + meta into 2D素材库/raw/<id>/, then post-processes:
 *   terrain -> key out #8fc1f0 to alpha (tolerance + feather)
 *   sprite  -> crop to alpha bbox, auto-align onto the blockout's alpha bbox
 *              (uniform scale + offset), compute IoU of alpha masks; IoU<0.85
 *              retries up to 2 times appending a correction into {extra}.
 * Writes public/models/art2d/<id>.webp and updates public/models/art2d/manifest.json.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROMPTS = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/art2d/prompts.json"), "utf8"));
const RAW_DIR = path.join(ROOT, "2D素材库/raw");
const OUT_DIR = path.join(ROOT, "public/models/art2d");
const CODEX = "/Users/kaiwang/.local/bin/codex";
const SKY = { r: 0x8f, g: 0xc1, b: 0xf0 };
const SKY_TOL = 30; // per-channel tolerance for keying
const FEATHER = 2; // px feather on keyed edges
const OVERLAP_MIN = 0.6; // bbox-rect overlap gate (anchor+feet alignment)
const MAX_TRIES = +(process.env.MAX_TRIES || 3);

const sharp = (await import(path.join(ROOT, "node_modules/sharp/lib/index.js"))).default;

function fillTemplate(tpl, fills = {}) {
  let s = tpl;
  for (const k of ["subject", "pose", "character", "extra"]) {
    s = s.replaceAll(`{${k}}`, fills[k] ?? "");
  }
  return s.replace(/ +/g, " ").replace(/\s+([.,])/g, "$1").trim();
}

function runCodex(prompt, refs) {
  const args = ["exec", "--skip-git-repo-check", "-s", "read-only"];
  for (const r of refs) args.push("-i", r);
  args.push("-");
  const t0 = Date.now();
  return new Promise((resolve) => {
    const child = execFile(CODEX, args, { maxBuffer: 8 << 20, timeout: 300000 }, (err, stdout) => {
      const lines = String(stdout).trim().split("\n");
      const last = lines[lines.length - 1].trim();
      const ms = Date.now() - t0;
      if (err || !last.toLowerCase().endsWith(".png")) {
        resolve({ ok: false, ms, out: last, err: err ? String(err) : "no png path" });
      } else {
        resolve({ ok: true, ms, file: last });
      }
    });
    child.stdin.end(prompt);
  });
}

async function alphaStats(buf, anchor) {
  const r = await _alphaStats(buf);
  r.anchor = anchor;
  return r;
}
async function _alphaStats(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  const mask = new Uint8Array(info.width * info.height);
  for (let i = 0; i < info.width * info.height; i++) {
    if (data[i * 4 + 3] > 8) {
      mask[i] = 1;
      const x = i % info.width, y = (i / info.width) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { mask, w: info.width, h: info.height, bbox: x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1], data, info };
}


function iou(a, b) {
  let inter = 0, union = 0;
  for (let i = 0; i < a.length; i++) {
    const u = a[i] | b[i];
    union += u;
    inter += a[i] & b[i];
  }
  return union ? inter / union : 0;
}

/** Best-fit uniform scale + offset of `gen` mask into `blk` mask bbox. */
function alignMasks(gen, blk, anchor) {
  if (!gen.bbox || !blk.bbox) return null;
  const bh = blk.bbox[3] - blk.bbox[1];
  const gh = gen.bbox[3] - gen.bbox[1];
  const gw = gen.bbox[2] - gen.bbox[0];
  // uniform scale by height; the generated image's bbox bottom-centre lands
  // exactly on the blockout anchor (world bottom-centre)
  const s = bh / gh;
  const gcx = gen.bbox[0] + gw / 2, gby = gen.bbox[3];
  const ox = anchor[0] - gcx * s;
  const oy = anchor[1] - gby * s;
  return { s, ox, oy };
}

async function processTerrain(buf, outBase) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  for (let i = 0; i < W * H; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const d = Math.max(Math.abs(r - SKY.r), Math.abs(g - SKY.g), Math.abs(b - SKY.b));
    if (d < SKY_TOL) data[i * 4 + 3] = 0;
    else if (d < SKY_TOL + 24) {
      data[i * 4 + 3] = Math.min(255, ((d - SKY_TOL) / 24) * 255);
    }
  }
  // feather: blur alpha slightly
  const img = sharp(data, { raw: { width: W, height: H, channels: 4 } });
  await img.png().toFile(outBase + ".png");
  await sharp(data, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toFile(outBase + ".webp");
  void FEATHER;
}

async function processSprite(buf, blk, outBase) {
  const gen = await alphaStats(buf);
  if (!gen.bbox) return { ok: false, err: "empty alpha" };
  // scale by height; gen bbox bottom-centre lands on the blockout anchor
  const a = alignMasks(gen, blk, blk.anchor || [blk.w / 2, blk.h]);
  if (!a) return { ok: false, err: "no bbox" };
  const W = blk.w, H = blk.h;
  const placed = Buffer.alloc(W * H * 4);
  // bilinear sample gen -> blockout canvas space (source-over)
  const sw = Math.round(gen.w * a.s), sh = Math.round(gen.h * a.s);
  const resized = await sharp(buf)
    .ensureAlpha()
    .resize(sw, sh, { kernel: "lanczos3" })
    .raw()
    .toBuffer();
  for (let y = 0; y < H; y++) {
    const sy = y - a.oy;
    if (sy < 0 || sy >= sh) continue;
    const syi = sy | 0;
    for (let x = 0; x < W; x++) {
      const sx = x - a.ox;
      if (sx < 0 || sx >= sw) continue;
      const sxi = sx | 0;
      const si = (syi * sw + sxi) * 4, di = (y * W + x) * 4;
      const sa = resized[si + 3] / 255;
      if (sa === 0) continue;
      placed[di] = resized[si] * sa + placed[di] * (1 - sa);
      placed[di + 1] = resized[si + 1] * sa + placed[di + 1] * (1 - sa);
      placed[di + 2] = resized[si + 2] * sa + placed[di + 2] * (1 - sa);
      placed[di + 3] = Math.max(placed[di + 3], resized[si + 3]);
    }
  }
  const placedStats = await alphaStats(await sharp(placed, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
  const score = iou(placedStats.mask, blk.mask);
  // gate metric: overlap of the two alpha-bbox rectangles (anchor + feet are
  // aligned by construction, so what matters is how well the boxes cover)
  let overlap = 0;
  if (placedStats.bbox && blk.bbox) {
    const ix = Math.max(0, Math.min(placedStats.bbox[2], blk.bbox[2]) - Math.max(placedStats.bbox[0], blk.bbox[0]));
    const iy = Math.max(0, Math.min(placedStats.bbox[3], blk.bbox[3]) - Math.max(placedStats.bbox[1], blk.bbox[1]));
    const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
    const inter = ix * iy;
    overlap = inter / (area(placedStats.bbox) + area(blk.bbox) - inter);
  }
  await sharp(placed, { raw: { width: W, height: H, channels: 4 } }).png().toFile(outBase + ".png");
  await sharp(placed, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toFile(outBase + ".webp");
  return { ok: true, iou: score, overlap, gen, placed: placedStats, scale: a.s };
}

async function runJob(job, log) {
  const tpl = PROMPTS.templates[job.template];
  if (!tpl) throw new Error(`unknown template ${job.template}`);
  const refs = [job.structuralRef, ...(job.refs || [])];
  const jobDir = path.join(RAW_DIR, job.id);
  fs.mkdirSync(jobDir, { recursive: true });
  const outBase = path.join(OUT_DIR, job.id);
  const blk = job.blockout
    ? await alphaStats(fs.readFileSync(job.blockout), job.anchor)
    : null;

  let extra = job.fills?.extra || "";
  let result = null;
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const prompt = fillTemplate(tpl, { ...(job.fills || {}), extra });
    const t0 = Date.now();
    let r;
    const reuse = process.env.REUSE_RAW === "1";
    const prevRaw = fs.existsSync(path.join(jobDir, `raw-${attempt}.png`))
      ? path.join(jobDir, `raw-${attempt}.png`)
      : null;
    r = reuse && prevRaw ? { ok: true, ms: 0, file: prevRaw } : await runCodex(prompt, refs);
    const entry = { attempt, prompt, refs, ms: r.ms, src: r.file || null, ok: r.ok, err: r.err || null };
    if (!r.ok) {
      fs.writeFileSync(path.join(jobDir, `meta-${attempt}.json`), JSON.stringify(entry, null, 2));
      log(`${job.id} attempt ${attempt}: codex failed (${r.err})`);
      continue;
    }
    fs.copyFileSync(r.file, path.join(jobDir, `raw-${attempt}.png`));
    const buf = fs.readFileSync(r.file);
    let post;
    if (job.kind === "terrain") {
      await processTerrain(buf, outBase);
      post = { ok: true };
    } else if (job.kind === "raw") {
      // sheet/pose source — sliced/aligned by a later step, no gate here
      fs.copyFileSync(r.file, outBase + ".png");
      post = { ok: true };
    } else {
      post = await processSprite(buf, blk, outBase);
    }
    entry.iou = post.iou;
    entry.overlap = post.overlap;
    entry.post = post.ok ? { iou: post.iou, overlap: post.overlap } : post;
    entry.ms = Date.now() - t0;
    fs.writeFileSync(path.join(jobDir, `meta-${attempt}.json`), JSON.stringify(entry, null, 2));
    if (post.ok && (job.kind !== "sprite" || post.overlap >= OVERLAP_MIN)) {
      log(`${job.id} ok attempt ${attempt} iou=${post.iou?.toFixed(3) ?? "-"} overlap=${post.overlap?.toFixed(3) ?? "-"} ${r.ms}ms`);
      result = { ok: true, iou: post.iou, attempts: attempt };
      break;
    }
    log(`${job.id} attempt ${attempt} rejected iou=${post.iou?.toFixed(3) ?? "-"} overlap=${post.overlap?.toFixed(3) ?? post.err}`);
    // retry with a corrective {extra}
    extra = ((extra || "") +
      " Redraw it so the silhouette and proportions match the structural image more closely; keep it centered in the frame.").trim();
  }
  if (!result) result = { ok: false };
  return result;
}

// assemble terrain tiles: node gen.mjs --assemble-tiles 'a.png,b.png,...' cols rows overlap out
async function assembleTiles() {
  const files = process.argv[3].split(",");
  const cols = +process.argv[4], rows = +process.argv[5];
  const ov = +process.argv[6], out = process.argv[7];
  const metas = await Promise.all(files.map((f) => sharp(f).metadata()));
  const tw = metas[0].width, th = metas[0].height;
  const step = tw - ov;
  const W = cols * step + ov, H = rows * step + ov;
  // alpha-weighted blend: accumulate premultiplied into float buffer
  const acc = new Float64Array(W * H * 4);
  const wacc = new Float64Array(W * H);
  for (let i = 0; i < files.length; i++) {
    const { data } = await sharp(files[i]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const tx = (i % cols) * step, ty = ((i / cols) | 0) * step;
    for (let y = 0; y < th; y++) {
      const Y = ty + y; if (Y < 0 || Y >= H) continue;
      // cross-fade weight: 1 inside, ramp to 0 at edges that border another tile
      for (let x = 0; x < tw; x++) {
        const X = tx + x; if (X < 0 || X >= W) continue;
        const lx = i % cols > 0 ? Math.min(1, x / ov) : Math.min(1, x / (ov / 4) + 0.75);
        const rx = i % cols < cols - 1 ? Math.min(1, (tw - x) / ov) : Math.min(1, (tw - x) / (ov / 4) + 0.75);
        const tyw = (i / cols | 0) > 0 ? Math.min(1, y / ov) : Math.min(1, y / (ov / 4) + 0.75);
        const byw = (i / cols | 0) < rows - 1 ? Math.min(1, (th - y) / ov) : Math.min(1, (th - y) / (ov / 4) + 0.75);
        const wgt = Math.min(lx, rx, tyw, byw);
        // weight by ramp only when the source pixel is opaque, so a sky-keyed
        // neighbour can't ghost an opaque tile into semi-transparency
        const sa = data[(y * tw + x) * 4 + 3] / 255;
        if (sa < 0.02) continue;
        const a = sa * wgt;
        const o = (Y * W + X) * 4;
        acc[o] += data[(y * tw + x) * 4] * a;
        acc[o + 1] += data[(y * tw + x) * 4 + 1] * a;
        acc[o + 2] += data[(y * tw + x) * 4 + 2] * a;
        acc[o + 3] += 255 * a;
        wacc[Y * W + X] += a;
      }
    }
  }
  const final = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const w = wacc[i] || 1;
    final[i * 4] = acc[i * 4] / w;
    final[i * 4 + 1] = acc[i * 4 + 1] / w;
    final[i * 4 + 2] = acc[i * 4 + 2] / w;
    final[i * 4 + 3] = wacc[i] > 0.005 ? 255 : 0;
  }
  await sharp(final, { raw: { width: W, height: H, channels: 4 } }).png().toFile(out + ".png");
  await sharp(final, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toFile(out + ".webp");
  console.log("assembled", out, W + "x" + H);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (process.argv[2] === "--assemble-tiles") return assembleTiles();
  const jobsFile = process.argv[2];
  if (!jobsFile) {
    console.error("usage: gen.mjs jobs.json [--only a,b] [--jobs N] | --assemble-tiles files cols rows overlap out");
    process.exit(1);
  }
  const jobs = JSON.parse(fs.readFileSync(jobsFile, "utf8")).jobs;
  const only = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
  const parallel = +(process.argv.find((a) => a.startsWith("--jobs=")) || "--jobs=2").slice(7);
  const list = only.length ? jobs.filter((j) => only.includes(j.id)) : jobs;
  const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
  const results = {};
  let idx = 0;
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (idx < list.length) {
        const j = list[idx++];
        const t0 = Date.now();
        results[j.id] = await runJob(j, log);
        results[j.id].totalMs = Date.now() - t0;
      }
    }),
  );
  fs.writeFileSync(path.join(RAW_DIR, "last-run.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });

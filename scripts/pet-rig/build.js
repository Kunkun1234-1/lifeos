/* Offline 2D cut-out rig builder. Cuts parts from the source sprites with
 * data-driven masks (diffs, colour thresholds, straight cuts), joints capped by
 * overlap, holes in parents replaced by explicit fill regions (push-inpaint)
 * or transparency, then emits assets/rig/*.png + rig.json + rig-data.js.
 * Also runs rest-pose fidelity checks (fails the build) and stress renders.
 * Deterministic. */
const fs = require('node:fs');
const path = require('node:path');
const { ipcRenderer } = require('electron');

const ASSETS = path.join(__dirname, '..', '..', 'apps', 'desktop', 'renderer', 'assets');
const OUT = path.join(ASSETS, 'rig');
const SHOTS = '/tmp/petshots';
const CAP = 6;          // px a moving part overlaps its parent past the joint
const FEATHER = 1;      // px anti-aliased edge on part masks
const HOLE_GROW = 2;    // px the carved hole grows past the part boundary
const FIDELITY = 99.5;  // % of pixels within max-channel-diff 4 required at rest

const partsDef = require('./parts.json');
const report = [];

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('cannot load ' + file));
    im.src = path.join(ASSETS, file);
  });
}
function imageData(im) {
  const c = document.createElement('canvas');
  c.width = im.width; c.height = im.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0);
  return x.getImageData(0, 0, c.width, c.height);
}
function rasterize(polygon, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff';
  x.beginPath();
  polygon.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py));
  x.closePath(); x.fill();
  const d = x.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] ? 1 : 0;
  return mask;
}
function dilate(mask, w, h, r) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1;
    }
  }
  return out;
}
function erodeMask(mask, w, h, r) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let ok = 1;
    for (let dy = -r; dy <= r && ok; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[ny * w + nx]) { ok = 0; break; }
    }
    out[y * w + x] = ok;
  }
  return out;
}
function erodeAlpha(alpha, w, h, r, thresh) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let ok = 1;
    for (let dy = -r; dy <= r && ok; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || alpha[(ny * w + nx) * 4 + 3] < thresh) { ok = 0; break; }
    }
    out[y * w + x] = ok;
  }
  return out;
}
function blurMask(mask, w, h, r = FEATHER) {
  const out = new Float32Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) { s += mask[ny * w + nx]; n++; }
    }
    out[y * w + x] = s / n;
  }
  return out;
}
function components(mask, w, h, keep) {
  const seen = new Uint8Array(w * h), comps = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    const q = [i], px = [];
    seen[i] = 1;
    while (q.length) {
      const j = q.pop(); px.push(j);
      const x = j % w, y = (j / w) | 0;
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= w * h || !mask[k] || seen[k]) continue;
        if (Math.abs(k % w - x) > 1 || Math.abs(((k / w) | 0) - y) > 1) continue;
        seen[k] = 1; q.push(k);
      }
    }
    comps.push(px);
  }
  comps.sort((a, b) => b.length - a.length);
  const out = new Uint8Array(mask.length);
  for (const c of comps.slice(0, keep)) for (const i of c) out[i] = 1;
  return out;
}
function boundsOf(mask, w, h) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (mask[y * w + x]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { x0, y0, x1, y1 };
}
const luma = (d, i) => d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;

// Mask DSL: ["all"] ["alpha"] ["poly",pts] ["box",x0,y0,x1,y1] ["above"/"below",y]
// ["left"/"right",x] ["skin"] ["dark",t] ["light",t] ["diff",file,t]
// ["dilate"/"erode",n,sub] ["comp",k,sub] ["and"|"or",...] ["sub",a,b] ["not",a]
// ["ref",name] ["aboveComp",expr,off,within]  (within ∩ y<bbox(expr).y1+off)
function evalMask(spec, ctx) {
  if (typeof spec === 'string') spec = ['ref', spec];
  const { W: w, H: h, img, imgs, defs } = ctx;
  const n = w * h;
  const op = spec[0];
  if (op === 'all') { const m = new Uint8Array(n); m.fill(1); return m; }
  if (op === 'alpha') { const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = img.data[i * 4 + 3] > (spec[1] ?? 8) ? 1 : 0; return m; }
  if (op === 'alphaOf') { const m = new Uint8Array(n), o = imgs[spec[1]]; for (let i = 0; i < n; i++) m[i] = o.data[i * 4 + 3] > (spec[2] ?? 8) ? 1 : 0; return m; }
  if (op === 'poly') return rasterize(spec[1], w, h);
  if (op === 'box') { const m = new Uint8Array(n); for (let y = spec[2]; y <= spec[4]; y++) for (let x = spec[1]; x <= spec[3]; x++) if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1; return m; }
  if (op === 'above' || op === 'below' || op === 'left' || op === 'right') {
    const m = new Uint8Array(n), v = spec[1];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if ((op === 'above' && y < v) || (op === 'below' && y > v) || (op === 'left' && x < v) || (op === 'right' && x > v)) m[y * w + x] = 1;
    }
    return m;
  }
  if (op === 'skin' || op === 'dark' || op === 'light' || op === 'cream') {
    const m = new Uint8Array(n), t = spec[1] || 0;
    for (let i = 0; i < n; i++) {
      const d = img.data, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      if (op === 'skin') m[i] = (r > 190 && r - b > 70 && g - b > 28) ? 1 : 0;
      else if (op === 'cream') m[i] = (r > 225 && g > 210 && b > 170 && b < 235 && r - b > 25) ? 1 : 0;
      else if (op === 'dark') m[i] = luma(d, i) < t ? 1 : 0;
      else m[i] = luma(d, i) >= t ? 1 : 0;
    }
    return m;
  }
  if (op === 'diff') {
    const o = imgs[spec[1]], t = spec[2], m = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const d = Math.max(
        Math.abs(img.data[i * 4] - o.data[i * 4]),
        Math.abs(img.data[i * 4 + 1] - o.data[i * 4 + 1]),
        Math.abs(img.data[i * 4 + 2] - o.data[i * 4 + 2]),
        Math.abs(img.data[i * 4 + 3] - o.data[i * 4 + 3]));
      if (d > t) m[i] = 1;
    }
    return m;
  }
  if (op === 'dilate') return dilate(evalMask(spec[2], ctx), w, h, spec[1]);
  if (op === 'erode') return erodeMask(evalMask(spec[2], ctx), w, h, spec[1]);
  if (op === 'comp') return components(evalMask(spec[2], ctx), w, h, spec[1]);
  if (op === 'and' || op === 'or') {
    const parts = spec.slice(1).map(s => evalMask(s, ctx));
    const m = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      m[i] = op === 'and' ? (parts.every(p => p[i]) ? 1 : 0) : (parts.some(p => p[i]) ? 1 : 0);
    }
    return m;
  }
  if (op === 'sub') {
    const a = evalMask(spec[1], ctx), b = evalMask(spec[2], ctx);
    const m = new Uint8Array(n);
    for (let i = 0; i < n; i++) m[i] = a[i] && !b[i] ? 1 : 0;
    return m;
  }
  if (op === 'not') { const a = evalMask(spec[1], ctx), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = a[i] ? 0 : 1; return m; }
  if (op === 'ref') return evalMask(defs[spec[1]], ctx);
  if (op === 'part') return ctx.masks[spec[1]];
  if (op === 'aboveComp') {
    const bb = boundsOf(evalMask(spec[1], ctx), w, h);
    const line = bb.y1 + spec[2];
    const within = evalMask(spec[3], ctx);
    const m = new Uint8Array(n);
    for (let y = 0; y < h && y < line; y++) for (let x = 0; x < w; x++) if (within[y * w + x]) m[y * w + x] = 1;
    return m;
  }
  throw new Error('unknown mask op ' + op);
}

// Diffusion fill (Gauss-Seidel): unknown pixels relax to the average of their
// neighbours, so interior holes fill smoothly from the boundary inward.
// Soft version of a mask: box-blurred weights for feathered fill edges.
function softMask(mask, w, h, r) {
  const out = new Float32Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) { s += mask[ny * w + nx]; n++; }
    }
    out[y * w + x] = s / n;
  }
  return out;
}
// Distance-limited annulus around a mask: dilate(outer) - dilate(inner).
function annulus(mask, w, h, inner, outer) {
  const a = dilate(mask, w, h, inner), b = dilate(mask, w, h, outer);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = b[i] && !a[i] ? 1 : 0;
  return out;
}
function inpaint(img, known, fillMask, weight) {
  const w = img.width, h = img.height, d = img.data;
  const n = w * h;
  const cur = new Float32Array(n * 3);
  let r = 0, g = 0, b = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    if (known[i]) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; cnt++; }
    cur[i * 3] = d[i * 4]; cur[i * 3 + 1] = d[i * 4 + 1]; cur[i * 3 + 2] = d[i * 4 + 2];
  }
  r /= cnt || 1; g /= cnt || 1; b /= cnt || 1;
  const idx = [];
  for (let i = 0; i < n; i++) if (fillMask[i]) { idx.push(i); cur[i * 3] = r; cur[i * 3 + 1] = g; cur[i * 3 + 2] = b; }
  const iters = Math.min(1200, 40 + idx.length / 300);
  for (let it = 0; it < iters; it++) {
    for (const i of idx) {
      const x = i % w, y = (i / w) | 0;
      let sr = 0, sg = 0, sb = 0, k = 0;
      if (x > 0) { sr += cur[(i - 1) * 3]; sg += cur[(i - 1) * 3 + 1]; sb += cur[(i - 1) * 3 + 2]; k++; }
      if (x < w - 1) { sr += cur[(i + 1) * 3]; sg += cur[(i + 1) * 3 + 1]; sb += cur[(i + 1) * 3 + 2]; k++; }
      if (y > 0) { sr += cur[(i - w) * 3]; sg += cur[(i - w) * 3 + 1]; sb += cur[(i - w) * 3 + 2]; k++; }
      if (y < h - 1) { sr += cur[(i + w) * 3]; sg += cur[(i + w) * 3 + 1]; sb += cur[(i + w) * 3 + 2]; k++; }
      cur[i * 3] = sr / k; cur[i * 3 + 1] = sg / k; cur[i * 3 + 2] = sb / k;
    }
  }
  // Fill pixels inherit the mean alpha of their seed pixels: source art is
  // slightly sub-opaque inside the silhouette (~248), so 255-alpha fills
  // would show as a lighter patch on screen.
  let aRef = 0, aCnt = 0;
  for (let i = 0; i < n; i++) if (known[i] && d[i * 4 + 3] >= 128) { aRef += d[i * 4 + 3]; aCnt++; }
  aRef = aCnt ? Math.round(aRef / aCnt) : 255;
  for (const i of idx) {
    d[i * 4] = cur[i * 3]; d[i * 4 + 1] = cur[i * 3 + 1]; d[i * 4 + 2] = cur[i * 3 + 2];
    d[i * 4 + 3] = weight ? Math.round(aRef * weight[i]) : aRef;
  }
}
function partCanvas(data, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(data, 0, 0);
  return c;
}
function alphaBounds(data, w, h) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data.data[(y * w + x) * 4 + 3] > 30) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x1 <= x0 || y1 <= y0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function saveCanvas(c, file) {
  fs.writeFileSync(file, Buffer.from(c.toDataURL('image/png').split(',')[1], 'base64'));
}
function compose(charDef, metas, canvases, pose, bg) {
  const W = charDef.sourceWidth, H = charDef.sourceHeight;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, W, H); }
  const byName = {};
  metas.forEach(m => byName[m.name] = m);
  // Flat z-order draw: each part's transform is accumulated along the parent
  // chain into one matrix (same as runtime rig.js), so a child may draw below
  // its parent while still inheriting its motion.
  const ops = metas.map(m => {
    const chain = [];
    for (let n = m; n; n = byName[n.parent]) chain.unshift(n);
    let mat = new DOMMatrix(), alpha = 1;
    for (const n of chain) {
      const p = pose[n.name] || {};
      mat = mat.translate(n.pivot[0] + (p.x || 0), n.pivot[1] + (p.y || 0));
      if (p.rot) mat = mat.rotate(p.rot * 180 / Math.PI);
      const sx = p.sx ?? 1, sy = p.sy ?? 1;
      if (sx !== 1 || sy !== 1) mat = mat.scale(sx, sy);
      mat = mat.translate(-n.pivot[0], -n.pivot[1]);
      alpha *= p.alpha ?? 1;
    }
    return { m, mat, alpha };
  }).sort((a, b) => a.m.z - b.m.z);
  for (const { m, mat, alpha } of ops) {
    if (alpha <= 0.001) continue;
    x.save();
    x.transform(mat.a, mat.b, mat.c, mat.d, mat.e, mat.f);
    x.globalAlpha = alpha;
    x.drawImage(canvases[m.name], m.x, m.y);
    x.restore();
  }
  return c;
}
function fidelity(composeCanvas, srcData, label, rect) {
  const w = srcData.width, h = srcData.height;
  const x = composeCanvas.getContext('2d', { willReadFrequently: true });
  const d = x.getImageData(0, 0, w, h).data, s = srcData.data;
  const [x0, y0, x1, y1] = rect || [0, 0, w - 1, h - 1];
  let bad = 0, total = 0;
  for (let y = y0; y <= y1; y++) for (let xx = x0; xx <= x1; xx++) {
    const i = y * w + xx; total++;
    const diff = Math.max(
      Math.abs(d[i * 4] - s[i * 4]), Math.abs(d[i * 4 + 1] - s[i * 4 + 1]),
      Math.abs(d[i * 4 + 2] - s[i * 4 + 2]), Math.abs(d[i * 4 + 3] - s[i * 4 + 3]));
    if (diff > 4) bad++;
  }
  const pct = 100 * (1 - bad / total);
  report.push(label + ': ' + pct.toFixed(3) + '% within diff<=4 (' + bad + ' bad px)');
  return pct;
}
// Same but restricted to pixels where mask is set (mask in image coords).
function fidelityMasked(composeCanvas, srcData, label, mask, w, h) {
  const x = composeCanvas.getContext('2d', { willReadFrequently: true });
  const d = x.getImageData(0, 0, w, h).data, s = srcData.data;
  let bad = 0, total = 0;
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue;
    total++;
    const diff = Math.max(
      Math.abs(d[i * 4] - s[i * 4]), Math.abs(d[i * 4 + 1] - s[i * 4 + 1]),
      Math.abs(d[i * 4 + 2] - s[i * 4 + 2]), Math.abs(d[i * 4 + 3] - s[i * 4 + 3]));
    if (diff > 4) bad++;
  }
  const pct = 100 * (1 - bad / (total || 1));
  report.push(label + ': ' + pct.toFixed(3) + '% within diff<=4 (' + bad + '/' + total + ' bad px)');
  return pct;
}

async function buildCharacter(name, def, contact) {
  const sources = {};
  const files = new Set();
  for (const p of def.parts) { files.add(p.source); }
  // also sources referenced by mask specs
  const text = JSON.stringify(def);
  for (const m of text.matchAll(/"(?:boy|boy-wave|boy-sleep|dog)\.png"/g)) files.add(m[0].slice(1, -1));
  for (const f of files) sources[f] = imageData(await loadImage(f));
  const first = def.parts[0];
  const src0 = sources[first.source];
  const W = src0.width, H = src0.height;
  const defs = def.defs || {};
  const ctxFor = p => ({ W, H, img: sources[p.source], imgs: sources, defs, masks });
  const masks = {}, children = {};
  for (const p of def.parts) {
    const s = sources[p.source];
    if (s.width !== W || s.height !== H) throw new Error(name + ': ' + p.source + ' size mismatch');
    masks[p.name] = evalMask(p.mask || ['all'], ctxFor(p));
    let cnt = 0; for (const v of masks[p.name]) cnt += v;
    report.push('mask ' + name + '/' + p.name + ': ' + cnt + ' px');
    if (p.parent) (children[p.parent] ??= []).push(p);
  }
  function carvers(part) {
    const out = [];
    (children[part.name] || []).forEach(c => { if (c.carve) { out.push(c); out.push(...carvers(c)); } });
    return out;
  }
  const meta = [];
  // Fill may run right up to the silhouette edge (erode 1 of alpha>40), and
  // fills happen ONLY inside each carver's explicit fillRegion — the rest
  // of every hole stays transparent so no ghost silhouette can reappear.
  const fillArea = erodeAlpha(src0.data, W, H, 1, 40);
  // interior = transparent channels enclosed inside the silhouette (e.g.
  // slits between sleeve pieces). Never filled on their own; only eligible
  // inside an explicit fillRegion.
  const interior = new Uint8Array(W * H);
  {
    const exterior = new Uint8Array(W * H);
    const q = [];
    for (let x = 0; x < W; x++) { q.push(x, (H - 1) * W + x); }
    for (let y = 0; y < H; y++) { q.push(y * W, y * W + W - 1); }
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi];
      if (exterior[i] || src0.data[i * 4 + 3] >= 40) continue;
      exterior[i] = 1;
      const x = i % W, y = (i / W) | 0;
      if (x > 0) q.push(i - 1);
      if (x < W - 1) q.push(i + 1);
      if (y > 0) q.push(i - W);
      if (y < H - 1) q.push(i + W);
    }
    for (let i = 0; i < W * H; i++) if (!exterior[i] && src0.data[i * 4 + 3] < 40) interior[i] = 1;
  }
  let baseInfo = null; // base-layer gate data (hole, fillRegions, image)
  const canvases = {};
  for (const part of def.parts) {
    const src = sources[part.source];
    const img = new ImageData(new Uint8ClampedArray(src.data), W, H);
    const holes = carvers(part);
    const ringFills = []; // carvers whose fill is seeded from a surrounding ring
    if (holes.length) {
      const hole = new Uint8Array(W * H);
      const fill = new Uint8Array(W * H);
      const holeOf = {};
      for (const c of holes) {
        // `hole` lets a part carve a window smaller than its own mask: the
        // tucked-away band stays opaque base and hides the moving cut edge.
        const hsrc = c.hole ? evalMask(c.hole, ctxFor(c)) : masks[c.name];
        const hmask = dilate(hsrc, W, H, c.holeGrow ?? HOLE_GROW);
        holeOf[c.name] = hmask;
        for (let i = 0; i < hmask.length; i++) if (hmask[i] && masks[part.name][i]) hole[i] = 1;
      }
      // Fill per carver: only inside that carver's own hole AND inside its
      // explicit fillRegion — carvers without a fillRegion get no fill.
      // Pass 1 covers pixels claimed by a single hole (shared pixels stay
      // transparent so e.g. wave's semi-alpha rim composes over nothing);
      // pass 2 lets fillShared carvers claim leftovers of overlapping holes.
      const filled = new Uint8Array(W * H);
      const regions = {};
      const claimable = i => fillArea[i] || interior[i];
      const pushed = new Set();
      for (const c of holes) {
        const fm = c.fillRegion ? evalMask(c.fillRegion, ctxFor(part)) : null;
        regions[c.name] = fm;
        if (!fm) continue;
        const target = c.fillRing ? new Uint8Array(W * H) : fill;
        for (let i = 0; i < hole.length; i++) {
          if (!holeOf[c.name][i] || !claimable(i) || filled[i] || !fm[i]) continue;
          let other = false;
          for (const c2 of holes) if (c2 !== c && holeOf[c2.name][i]) { other = true; break; }
          if (other) continue;
          target[i] = 1; filled[i] = 1;
        }
        if (c.fillRing) { ringFills.push({ c, holeMask: holeOf[c.name], fill: target }); pushed.add(c.name); }
      }
      for (const c of holes) {
        if (!c.fillShared || !regions[c.name]) continue;
        const fm = regions[c.name];
        const target = c.fillRing ? new Uint8Array(W * H) : fill;
        for (let i = 0; i < hole.length; i++) {
          if (!holeOf[c.name][i] || !claimable(i) || filled[i] || !fm[i]) continue;
          target[i] = 1; filled[i] = 1;
        }
        if (c.fillRing && !pushed.has(c.name)) ringFills.push({ c, holeMask: holeOf[c.name], fill: target });
      }
      // fillBg carvers: open background wedges inside their fillRegion and
      // within 14px of the hole are filled too (a moving hand must reveal
      // hoodie, never background).
      const nearHole = dilate(hole, W, H, 14);
      for (const c of holes) {
        if (!c.fillBg || !regions[c.name]) continue;
        const fm = regions[c.name];
        for (let i = 0; i < hole.length; i++) {
          if (filled[i] || src0.data[i * 4 + 3] >= 40) continue;
          if (!fm[i] || !nearHole[i]) continue;
          fill[i] = 1; filled[i] = 1;
        }
      }
      for (let i = 0; i < hole.length; i++) if (hole[i]) img.data[i * 4 + 3] = 0;
      if (part.base) {
        const regionUnion = new Uint8Array(W * H);
        for (const c of holes) if (regions[c.name]) {
          const fm = regions[c.name];
          for (let i = 0; i < fm.length; i++) if (fm[i]) regionUnion[i] = 1;
        }
        baseInfo = { hole, regionUnion, fill };
      }
      let anyFill = 0;
      for (let i = 0; i < fill.length; i++) anyFill |= fill[i];
      if (anyFill) {
        const known = new Uint8Array(W * H);
        for (let i = 0; i < fill.length; i++) known[i] = fill[i] ? 0 : (img.data[i * 4 + 3] > 0 ? 1 : 0);
        inpaint(img, known, fill, softMask(fill, W, H, 4));
        // fillTint: darken fill pixels inside a mask (e.g. the chest under a
        // lifted chin should read as soft shadow, not a cream band).
        for (const c of holes) {
          if (!c.fillTint) continue;
          const tm = evalMask(c.fillTint[0], ctxFor(part)), f = c.fillTint[1];
          const fr = Array.isArray(f) ? f[0] : f, fg = Array.isArray(f) ? f[1] : f, fb = Array.isArray(f) ? f[2] : f;
          for (let i = 0; i < fill.length; i++) {
            if (!fill[i] || !tm[i]) continue;
            img.data[i * 4] = Math.round(img.data[i * 4] * fr);
            img.data[i * 4 + 1] = Math.round(img.data[i * 4 + 1] * fg);
            img.data[i * 4 + 2] = Math.round(img.data[i * 4 + 2] * fb);
          }
        }
      }
      // Ring-seeded fills (eyes): seeds live in a ring outside the hole so no
      // dark rim colour can bleed into the fill.
      for (const rf of ringFills) {
        let any = 0;
        for (let i = 0; i < rf.fill.length; i++) any |= rf.fill[i];
        if (!any) continue;
        const ring = annulus(rf.holeMask, W, H, rf.c.fillRing[0], rf.c.fillRing[1]);
        const hue = rf.c.fillRing[2] ? evalMask([rf.c.fillRing[2]], ctxFor(part)) : null;
        const known = new Uint8Array(W * H);
        for (let i = 0; i < ring.length; i++) {
          known[i] = (ring[i] && !hole[i] && src.data[i * 4 + 3] > 8 && (!hue || hue[i])) ? 1 : 0;
        }
        const soft = softMask(rf.fill, W, H, 6);
        inpaint(img, known, rf.fill, soft);
        // Fill interiors must be as opaque as the surrounding face: a
        // weight-scaled alpha would leave a translucent ring that picks up
        // whatever is behind the part and reads as a bright box outline.
        let ra = 0, rn = 0;
        for (let i = 0; i < ring.length; i++) {
          if (ring[i] && !hole[i] && img.data[i * 4 + 3] >= 128) { ra += img.data[i * 4 + 3]; rn++; }
        }
        ra = rn ? Math.round(ra / rn) : 255;
        for (let i = 0; i < rf.fill.length; i++) {
          if (!rf.fill[i]) continue;
          const s = soft[i];
          img.data[i * 4 + 3] = s >= 0.5 ? ra : Math.round(ra * s * 2);
        }
        // fillClone: overwrite fill pixels with source pixels copied from a
        // fixed offset so the fill keeps the face's own gradient/texture.
        if (rf.c.fillClone) {
          const [dx, dy, file, hue] = rf.c.fillClone;
          const os = sources[file || part.source];
          const hm = hue ? evalMask([hue], { ...ctxFor(part), img: os }) : null;
          // Colour correction: offset cloned pixels by the mean per-channel
          // difference between the target's and source's skin over the seed
          // ring so the patch carries the target's local tone, not the
          // clone source's.
          const cd = [0, 0, 0]; let cn = 0;
          for (let i = 0; i < ring.length; i++) {
            if (!ring[i] || hole[i] || img.data[i * 4 + 3] < 40) continue;
            const x = i % W, y = (i / W) | 0, sx = x + dx, sy = y + dy;
            if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
            const j = sy * W + sx;
            if (os.data[j * 4 + 3] < 40 || (hm && !hm[j])) continue;
            for (let k = 0; k < 3; k++) cd[k] += img.data[i * 4 + k] - os.data[j * 4 + k];
            cn++;
          }
          if (cn) for (let k = 0; k < 3; k++) cd[k] = Math.round(cd[k] / cn);
          for (let i = 0; i < rf.fill.length; i++) {
            if (!rf.fill[i]) continue;
            const x = i % W, y = (i / W) | 0, sx = x + dx, sy = y + dy;
            if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
            const j = sy * W + sx;
            if (os.data[j * 4 + 3] < 40 || (hm && !hm[j])) continue;
            const wgt = soft[i];
            for (let k = 0; k < 3; k++) {
              const v = os.data[j * 4 + k] + cd[k];
              const cl = v < 0 ? 0 : v > 255 ? 255 : v;
              img.data[i * 4 + k] = Math.round(img.data[i * 4 + k] * (1 - wgt) + cl * wgt);
            }
          }
        }
      }
    }
    let cut = masks[part.name];
    if (!part.base) {
      // Coverage: the part always covers its grown hole (mask+holeGrow), so
      // carved pixels never show through empty. The cap ring beyond that only
      // overlaps the parent where the source is fully opaque — doubling an
      // anti-aliased rim pixel would inflate its alpha above the source's.
      const hsrc = part.hole ? evalMask(part.hole, ctxFor(part)) : masks[part.name];
      const holeM = dilate(hsrc, W, H, part.holeGrow ?? HOLE_GROW);
      const capM = dilate(masks[part.name], W, H, part.cap ?? CAP);
      cut = new Uint8Array(capM.length);
      for (let i = 0; i < cut.length; i++) {
        cut[i] = (masks[part.name][i] || holeM[i] || (capM[i] && src0.data[i * 4 + 3] >= 250)) ? 1 : 0;
      }
    }
    if (part.capDarkAbove) {
      // Drop dark cap-ring pixels above this source y: cap dilation otherwise
      // sweeps thin slivers of neighbouring dark components (hair outline
      // near the waving hand's fingertips) that render as stray ticks.
      const sd = sources[part.source].data;
      for (let i = 0; i < cut.length; i++) {
        if (!cut[i] || masks[part.name][i] || ((i / W) | 0) >= part.capDarkAbove) continue;
        if (0.299 * sd[i * 4] + 0.587 * sd[i * 4 + 1] + 0.114 * sd[i * 4 + 2] < 130) cut[i] = 0;
      }
    }
    const edge = blurMask(cut, W, H, part.feather ?? FEATHER);
    for (let i = 0; i < edge.length; i++) {
      // Semi-transparent source pixels keep their exact alpha when covered
      // (the source AA is already soft); feathering only applies to opaque px.
      const sa = src0.data[i * 4 + 3];
      const lim = sa < 250 ? (cut[i] ? 255 : 0) : Math.round(255 * edge[i]);
      img.data[i * 4 + 3] = Math.min(img.data[i * 4 + 3], lim);
    }
    if (part.fadeTop) {
      // Soft vertical fade-in above fadeTop[1] over fadeTop[2] px: a cut edge
      // that swings past the silhouette reads as a blur, not a hard sliver.
      const y0 = part.fadeTop[1], ramp = part.fadeTop[2];
      for (let y = y0; y < y0 + ramp; y++) {
        const t = (y - y0) / ramp;
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          img.data[i * 4 + 3] = Math.round(img.data[i * 4 + 3] * t);
        }
      }
    }
    if (part.base && baseInfo) baseInfo.img = img;
    let opaque = 0; for (let i = 0; i < W * H; i++) if (img.data[i * 4 + 3] > 30) opaque++;
    report.push('cut ' + name + '/' + part.name + ': ' + opaque + ' opaque px');
    // keepOut: no non-skin pixels of this part may live inside the region
    // (e.g. drawstrings must never ride along with the fists). CAP overhang
    // inside the region is trimmed; the body's own pixels show through.
    if (part.keepOut) {
      const ko = evalMask(part.keepOut, ctxFor(part));
      const skin = dilate(evalMask(['skin'], ctxFor(part)), W, H, 3);
      let trimmed = 0;
      for (let i = 0; i < ko.length; i++) {
        if (ko[i] && !skin[i] && img.data[i * 4 + 3] > 30) { img.data[i * 4 + 3] = 0; trimmed++; }
      }
      report.push('keepOut ' + name + '/' + part.name + ': ' + trimmed + ' px trimmed');
      let bad = 0;
      for (let i = 0; i < ko.length; i++) if (ko[i] && !skin[i] && img.data[i * 4 + 3] > 30) bad++;
      if (bad) throw new Error(name + '/' + part.name + ': ' + bad + ' px inside keepOut region');
    }
    // fillLuma: filled hole pixels must match the seed ring's mean luma
    // within 12 % (catches dark smudges bled into skin fills).
    if (part.fillLuma) {
      const zone = evalMask(part.fillLuma[0], ctxFor(part));
      const ring = evalMask(part.fillLuma[1], ctxFor(part));
      let lz = 0, nz = 0, lr = 0, nr = 0;
      for (let i = 0; i < zone.length; i++) {
        if (img.data[i * 4 + 3] <= 30) continue;
        if (zone[i]) { lz += luma(img.data, i); nz++; }
        if (ring[i]) { lr += luma(img.data, i); nr++; }
      }
      const mz = lz / (nz || 1), mr = lr / (nr || 1);
      report.push('fillLuma ' + name + '/' + part.name + ': fill ' + mz.toFixed(1) + ' vs ring ' + mr.toFixed(1));
      if (Math.abs(mz - mr) / mr > .12) throw new Error(name + '/' + part.name + ' fill luma off by ' + (100 * Math.abs(mz - mr) / mr).toFixed(1) + '%');
    }
    const bb = alphaBounds(img, W, H);
    if (!bb) throw new Error(name + '/' + part.name + ' is empty');
    const c = document.createElement('canvas');
    c.width = bb.w; c.height = bb.h;
    c.getContext('2d').drawImage(partCanvas(img, W, H), bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w, bb.h);
    const file = def.file + '-' + part.name + '.png';
    saveCanvas(c, path.join(OUT, file));
    canvases[part.name] = c;
    meta.push({
      name: part.name, file, x: bb.x, y: bb.y, w: bb.w, h: bb.h,
      pivot: part.pivot, parent: part.parent || null, z: part.z,
      restAlpha: part.restAlpha ?? 1,
    });
    // Contact sheet tile: part on checkerboard with pivot, over its hole coords.
    const tile = document.createElement('canvas');
    tile.width = Math.min(bb.w, 260); tile.height = Math.min(bb.h, 276);
    const tx = tile.getContext('2d');
    const s = Math.min(1, 250 / bb.w, 250 / bb.h);
    for (let cy = 0; cy < tile.height; cy += 16) for (let cx = 0; cx < tile.width; cx += 16) {
      tx.fillStyle = ((cx + cy) / 16) % 2 ? '#d8d8d8' : '#f4f4f4';
      tx.fillRect(cx, cy, 16, 16);
    }
    tx.drawImage(c, 4, 4, bb.w * s, bb.h * s);
    tx.fillStyle = '#e33';
    tx.beginPath(); tx.arc(4 + (part.pivot[0] - bb.x) * s, 4 + (part.pivot[1] - bb.y) * s, 4, 0, 7); tx.fill();
    tx.fillStyle = '#111'; tx.font = '11px monospace';
    tx.fillText(name + '/' + part.name + (part.base ? ' (base)' : ''), 4, tile.height - 4);
    contact.push(tile);
  }
  const metas = meta.sort((a, b) => a.z - b.z);
  const charDef = { sourceWidth: W, sourceHeight: H, bounds: alphaBounds(src0, W, H), parts: metas };

  if (process.env.PROBE) {
    // Column profile of skin-classified pixels, used to tune hand masks.
    const lines = [];
    for (let x = 350; x < 1160; x += 20) {
      let n = 0;
      for (let y = 900; y < 1160; y++) {
        const i = y * W + x, d = src0.data;
        if (d[i * 4 + 3] > 128 && d[i * 4] > 190 && d[i * 4] - d[i * 4 + 2] > 70 && d[i * 4 + 1] - d[i * 4 + 2] > 28) n++;
      }
      lines.push(x + ':' + n);
    }
    report.push('skin columns: ' + lines.join(' '));
  }

  // --- Fidelity checks: compose at rest and compare against the sources.
  const restPose = {};
  metas.forEach(m => restPose[m.name] = { alpha: m.restAlpha });
  const rest = compose(charDef, metas, canvases, restPose);
  const b = charDef.bounds;
  const cropRest = document.createElement('canvas');
  cropRest.width = b.w; cropRest.height = b.h;
  cropRest.getContext('2d').drawImage(rest, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  saveCanvas(cropRest, path.join(SHOTS, 'rest-' + name + '.png'));
  const pctRest = fidelity(rest, src0, name + ' rest vs ' + first.source);
  if (pctRest < FIDELITY) {
    const rd = rest.getContext('2d').getImageData(0, 0, W, H);
    const diffC = document.createElement('canvas');
    diffC.width = W; diffC.height = H;
    const dx = diffC.getContext('2d');
    const out = dx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const bad = Math.max(Math.abs(rd.data[i * 4] - src0.data[i * 4]), Math.abs(rd.data[i * 4 + 1] - src0.data[i * 4 + 1]),
        Math.abs(rd.data[i * 4 + 2] - src0.data[i * 4 + 2]), Math.abs(rd.data[i * 4 + 3] - src0.data[i * 4 + 3])) > 4;
      out.data[i * 4] = bad ? 255 : src0.data[i * 4];
      out.data[i * 4 + 1] = bad ? 0 : src0.data[i * 4 + 1];
      out.data[i * 4 + 2] = bad ? 0 : src0.data[i * 4 + 2];
      out.data[i * 4 + 3] = 255;
    }
    dx.putImageData(out, 0, 0);
    saveCanvas(diffC, path.join(SHOTS, 'fail-diff-' + name + '.png'));
    const grid = {};
    for (let i = 0; i < W * H; i++) {
      const bad = Math.max(Math.abs(rd.data[i * 4] - src0.data[i * 4]), Math.abs(rd.data[i * 4 + 1] - src0.data[i * 4 + 1]),
        Math.abs(rd.data[i * 4 + 2] - src0.data[i * 4 + 2]), Math.abs(rd.data[i * 4 + 3] - src0.data[i * 4 + 3])) > 4;
      if (bad) {
        const k = (((i / W) | 0) / 60 | 0) + ':' + ((i % W) / 60 | 0);
        grid[k] = (grid[k] || 0) + 1;
      }
    }
    report.push('bad-px grid ' + name + ': ' + Object.entries(grid).sort((a, b) => b[1] - a[1]).slice(0, 12).map(e => e[0] + '=' + e[1]).join(' '));
    const samples = [];
    for (let i = 0; i < W * H && samples.length < 24; i++) {
      const bad = Math.max(Math.abs(rd.data[i * 4] - src0.data[i * 4]), Math.abs(rd.data[i * 4 + 1] - src0.data[i * 4 + 1]),
        Math.abs(rd.data[i * 4 + 2] - src0.data[i * 4 + 2]), Math.abs(rd.data[i * 4 + 3] - src0.data[i * 4 + 3])) > 4;
      if (bad) samples.push((i % W) + ',' + ((i / W) | 0) + ' r' + rd.data[i * 4] + ' s' + src0.data[i * 4] + ' a' + rd.data[i * 4 + 3] + '/' + src0.data[i * 4 + 3]);
    }
    report.push('bad-px samples: ' + samples.join(' | '));
    throw new Error(name + ' rest fidelity ' + pctRest.toFixed(2) + '% < ' + FIDELITY + '%');
  }

  if (name === 'deskBoy') {
    // raw source-vs-source diff: how different are the registered sources?
    for (const other of ['boy-sleep.png', 'boy-wave.png']) {
      const s = sources[other].data, d = src0.data;
      let bad = 0;
      for (let i = 0; i < W * H; i++) {
        if (Math.max(Math.abs(d[i * 4] - s[i * 4]), Math.abs(d[i * 4 + 1] - s[i * 4 + 1]),
          Math.abs(d[i * 4 + 2] - s[i * 4 + 2]), Math.abs(d[i * 4 + 3] - s[i * 4 + 3])) > 4) bad++;
      }
      report.push('raw ' + first.source + ' vs ' + other + ': ' + (100 * (1 - bad / (W * H))).toFixed(3) + '% within diff<=4');
      let badF = 0, totF = 0;
      for (let y = 460; y <= 770; y++) for (let xx = 400; xx <= 960; xx++) {
        const i = y * W + xx; totF++;
        if (Math.max(Math.abs(d[i * 4] - s[i * 4]), Math.abs(d[i * 4 + 1] - s[i * 4 + 1]),
          Math.abs(d[i * 4 + 2] - s[i * 4 + 2]), Math.abs(d[i * 4 + 3] - s[i * 4 + 3])) > 4) badF++;
      }
      report.push('  same pair, face box only: ' + (100 * (1 - badF / totF)).toFixed(3) + '% within diff<=4');
      report.push('  same pair, outside face box: ' + (100 * (1 - (bad - badF) / (W * H - totF))).toFixed(3) + '% within diff<=4');
    }
    const sleepPose = { ...restPose, eyesClosed: { alpha: 1 }, eyeL: { alpha: 0 }, eyeR: { alpha: 0 } };
    // boy-sleep.png differs from boy.png globally (~64% inside the face box:
    // baked shading), so this check is scoped to the eye rectangles where the
    // eyesClosed pixels must match.
    const sleepComp = compose(charDef, metas, canvases, sleepPose);
    const sc = document.createElement('canvas');
    sc.width = 560; sc.height = 310;
    sc.getContext('2d').drawImage(sleepComp, 400, 460, 560, 310, 0, 0, 560, 310);
    saveCanvas(sc, path.join(SHOTS, 'rest-deskBoy-sleep.png'));
    // Inside the eyesClosed mask the composite carries boy-sleep.png's own
    // pixels, so that region must match nearly exactly.
    const pctSleep = fidelityMasked(sleepComp, sources['boy-sleep.png'],
      name + ' closed-eyes vs boy-sleep.png (inside eyesClosed mask)', erodeMask(masks.eyesClosed, W, H, 2), W, H);
    if (pctSleep < FIDELITY) throw new Error(name + ' sleep fidelity ' + pctSleep.toFixed(2) + '% < ' + FIDELITY + '%');
    // closedEyes gate: over the stroke core, the composite must match
    // boy-sleep.png's luma within 10 % and be fully opaque — catches a
    // washed-out, blended or missing lash part.
    {
      const core = erodeMask(masks.eyesClosed, W, H, 2);
      const cd = sleepComp.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
      const sd = sources['boy-sleep.png'].data;
      let lc = 0, ls = 0, n = 0, translucent = 0;
      for (let i = 0; i < W * H; i++) {
        if (!core[i]) continue;
        n++; lc += luma(cd, i); ls += luma(sd, i);
        if (cd[i * 4 + 3] < 250) translucent++;
      }
      const mc = lc / (n || 1), ms = ls / (n || 1);
      report.push('closedEyes: stroke luma ' + mc.toFixed(1) + ' vs boy-sleep ' + ms.toFixed(1) +
        ', ' + translucent + '/' + n + ' translucent px');
      if (translucent || Math.abs(mc - ms) / ms > .10) {
        throw new Error('closedEyes gate failed: luma ' + mc.toFixed(1) + ' vs ' + ms.toFixed(1) +
          ', ' + translucent + ' translucent px');
      }
    }
    const wavePose = { ...restPose, armRaised: { alpha: 1 }, handRaised: { alpha: 1 }, sleeveWave: { alpha: 1 }, handL: { alpha: 0 }, boyRim: { alpha: 0 } };
    const waveComp = compose(charDef, metas, canvases, wavePose);
    const union = new Uint8Array(W * H);
    const waveAlpha = evalMask(['alphaOf', 'boy-wave.png', 8], ctxFor(def.parts[0]));
    for (const pn of ['armRaised', 'sleeveWave', 'handL']) {
      const m = masks[pn];
      for (let i = 0; i < union.length; i++) union[i] |= m[i];
    }
    for (let i = 0; i < union.length; i++) union[i] &= waveAlpha[i];
    const pctWave = fidelityMasked(waveComp, sources['boy-wave.png'],
      name + ' wave-hold vs boy-wave.png (over arm union)', union, W, H);
    // Save composite + bad-pixel map for debugging gate failures.
    const wc = document.createElement('canvas'); wc.width = W; wc.height = H;
    wc.getContext('2d').drawImage(waveComp, 0, 0);
    saveCanvas(wc, path.join(SHOTS, 'wave-hold-comp.png'));
    if (pctWave < 99) {
      const bx = wc.getContext('2d', { willReadFrequently: true });
      const dd = bx.getImageData(0, 0, W, H), ss = sources['boy-wave.png'];
      const mark = bx.createImageData(W, H);
      for (let i = 0; i < W * H; i++) {
        if (!union[i]) continue;
        const df = Math.max(Math.abs(dd.data[i * 4] - ss.data[i * 4]), Math.abs(dd.data[i * 4 + 1] - ss.data[i * 4 + 1]), Math.abs(dd.data[i * 4 + 2] - ss.data[i * 4 + 2]));
        if (df > 4) { mark.data[i * 4] = 255; mark.data[i * 4 + 3] = 255; }
      }
      const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
      mc.getContext('2d').putImageData(mark, 0, 0);
      saveCanvas(mc, path.join(SHOTS, 'wave-hold-bad.png'));
      throw new Error(name + ' wave-hold fidelity ' + pctWave.toFixed(2) + '% < 99%');
    }
    fidelity(waveComp, sources['boy-wave.png'], name + ' wave-hold vs boy-wave.png (informational global)');
  }
  // Hands proof: the hand/arm parts on a checkerboard for cut inspection.
  if (name === 'deskBoy') {
    const names = ['handL', 'handR', 'armRaised', 'sleeveWave'];
    const tiles = names.map(n => metas.find(m => m.name === n)).filter(Boolean);
    const pw = 300, ph = 300;
    const proof = document.createElement('canvas');
    proof.width = pw * tiles.length; proof.height = ph;
    const px = proof.getContext('2d');
    for (let y = 0; y < ph; y += 20) for (let x = 0; x < proof.width; x += 20) {
      px.fillStyle = ((x + y) / 20) % 2 ? '#cccccc' : '#f0f0f0';
      px.fillRect(x, y, 20, 20);
    }
    tiles.forEach((m, i) => {
      const s = Math.min(1, (pw - 24) / m.w, (ph - 44) / m.h);
      px.drawImage(canvases[m.name], i * pw + (pw - m.w * s) / 2, 8 + (ph - 44 - m.h * s) / 2, m.w * s, m.h * s);
      px.fillStyle = '#111'; px.font = '13px monospace';
      px.fillText(m.name + ' pivot ' + m.pivot, i * pw + 8, ph - 10);
      px.fillStyle = '#e33';
      px.beginPath(); px.arc(i * pw + (pw - m.w * s) / 2 + (m.pivot[0] - m.x) * s, 8 + (ph - 44 - m.h * s) / 2 + (m.pivot[1] - m.y) * s, 5, 0, 7); px.fill();
    });
    saveCanvas(proof, path.join(SHOTS, 'proof-hands-contact.png'));
  }
  // --- Base-only render: what can ever be revealed under the moving parts.
  const baseMeta = metas.find(m => !m.parent) || metas[0];
  const baseOnly = document.createElement('canvas');
  baseOnly.width = b.w; baseOnly.height = b.h;
  baseOnly.getContext('2d').drawImage(canvases[baseMeta.name], baseMeta.x - b.x, baseMeta.y - b.y);
  saveCanvas(baseOnly, path.join(SHOTS, 'base-' + name + '.png'));
  // --- Stress render: every part pushed to 1.25x its real maximum animation
  // amplitude (part.stress in parts.json), on 3 backgrounds.
  const stressPose = {};
  metas.forEach(m => {
    const p = def.parts.find(pp => pp.name === m.name);
    stressPose[m.name] = { alpha: 1, ...(p.stress || {}) };
  });
  for (const [bg, tag] of [['#ffffff', 'white'], ['#202020', 'dark'], ['#ff00ff', 'magenta']]) {
    const full = compose(charDef, metas, canvases, stressPose, bg);
    const zc = document.createElement('canvas');
    zc.width = b.w * 1.4; zc.height = b.h * 1.4;
    const zx = zc.getContext('2d');
    zx.imageSmoothingEnabled = false;
    zx.drawImage(full, b.x, b.y, b.w, b.h, 0, 0, b.w * 1.4, b.h * 1.4);
    saveCanvas(zc, path.join(SHOTS, 'stress-' + name + '-' + tag + '.png'));
  }

  // --- Structural gates (hard fails):
  // baseLeak: base alpha>8 outside (original pixels not owned by any part)
  // ∪ (union of fillRegions) must not exist.
  // fillArea: report fillRegion area + actually filled pixels.
  // ghost: in the displaced pose, visible base-layer pixels outside
  // originals ∪ fillRegions must not exist.
  if (baseInfo && baseInfo.img) {
    const bd = baseInfo.img.data;
    let leak = 0, filledPx = 0, regionPx = 0;
    for (let i = 0; i < W * H; i++) {
      if (baseInfo.fill[i]) filledPx++;
      if (baseInfo.regionUnion[i]) regionPx++;
      if (bd[i * 4 + 3] <= 8) continue;
      const original = src0.data[i * 4 + 3] > 8 && !baseInfo.hole[i];
      if (!original && !baseInfo.regionUnion[i]) leak++;
    }
    report.push('baseLeak ' + name + ': ' + leak + ' base px outside originals+fillRegions');
    report.push('fillArea ' + name + ': ' + filledPx + ' filled px inside ' + regionPx + ' fillRegion px');
    if (leak) throw new Error(name + ': baseLeak ' + leak + ' px');
    const coverPose = {};
    metas.forEach(m => {
      const p = def.parts.find(pp => pp.name === m.name);
      coverPose[m.name] = { alpha: m === baseMeta ? 0 : 1, ...(p.stress || {}) };
    });
    const cover = compose(charDef, metas, canvases, coverPose);
    const cd = cover.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    let ghost = 0;
    for (let i = 0; i < W * H; i++) {
      if (bd[i * 4 + 3] <= 8 || cd[i * 4 + 3] > 8) continue;
      const original = src0.data[i * 4 + 3] > 8 && !baseInfo.hole[i];
      if (!original && !baseInfo.regionUnion[i]) ghost++;
    }
    report.push('ghost ' + name + ': ' + ghost + ' exposed non-original base px outside fillRegions');
    if (ghost) throw new Error(name + ': ghost ' + ghost + ' px');
    // boxEdge: in the displaced pose, a straight fill boundary run longer
    // than 20 px with a luma step > 6 across it means the fill shows as a box.
    const box = compose(charDef, metas, canvases, stressPose);
    const xd = box.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    let maxRun = 0;
    for (let y = 0; y < H; y++) {
      let run = 0;
      for (let x = 0; x < W - 1; x++) {
        const i = y * W + x, j = i + 1;
        const boundary = baseInfo.fill[i] !== baseInfo.fill[j];
        const step = Math.abs(luma(xd, i) - luma(xd, j));
        run = boundary && step > 6 ? run + 1 : 0;
        if (run > maxRun) maxRun = run;
      }
    }
    for (let x = 0; x < W; x++) {
      let run = 0;
      for (let y = 0; y < H - 1; y++) {
        const i = y * W + x, j = i + W;
        const boundary = baseInfo.fill[i] !== baseInfo.fill[j];
        const step = Math.abs(luma(xd, i) - luma(xd, j));
        run = boundary && step > 6 ? run + 1 : 0;
        if (run > maxRun) maxRun = run;
      }
    }
    report.push('boxEdge ' + name + ': longest straight fill boundary ' + maxRun + ' px');
    if (maxRun > 20) throw new Error(name + ': boxEdge fill boundary ' + maxRun + ' px > 20');
  }
  return charDef;
}

(async () => {
  try {
    fs.mkdirSync(OUT, { recursive: true });
    fs.mkdirSync(SHOTS, { recursive: true });
    const rig = { characters: {} };
    const tiles = [];
    for (const [name, def] of Object.entries(partsDef)) {
      rig.characters[name] = await buildCharacter(name, def, tiles);
    }
    fs.writeFileSync(path.join(OUT, 'rig.json'), JSON.stringify(rig, null, 1));
    fs.writeFileSync(path.join(OUT, 'rig-data.js'), 'window.PET_RIG=' + JSON.stringify(rig) + ';\n');
    fs.writeFileSync(path.join(SHOTS, 'rig-report.txt'), report.join('\n') + '\n');
    const cols = 4, tw = 270, th = 290;
    const rows = Math.ceil(tiles.length / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cols * tw; sheet.height = rows * th;
    const sx = sheet.getContext('2d');
    tiles.forEach((t, i) => sx.drawImage(t, (i % cols) * tw + 4, Math.floor(i / cols) * th + 4));
    ipcRenderer.send('rig-done', sheet.toDataURL('image/png'));
  } catch (error) {
    ipcRenderer.send('rig-error', (error.stack || String(error)) + '\n' + report.join('\n'));
  }
})();

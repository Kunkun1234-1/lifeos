/* Cut-out puppet rig: part PNGs under hierarchical pivot transforms.
 * Data comes from window.PET_RIG (assets/rig/rig-data.js, built by scripts/build-pet-rig.cjs).
 * A pose maps partName -> {rot,x,y,sx,sy,alpha}; missing parts/channels use rest values.
 * Transforms chain parent -> child: translate pivot+offset, rotate, scale, translate back;
 * alpha multiplies down the chain. Offsets x/y are in source pixels.
 */
window.petRig = (() => {
 const data = window.PET_RIG;
 const CHANNELS = ['rot', 'x', 'y', 'sx', 'sy', 'alpha'];
 const chars = {};
 for (const [name, c] of Object.entries(data.characters)) {
  chars[name] = {
   ...c,
   parts: [...c.parts].sort((a, b) => a.z - b.z),
   byName: Object.fromEntries(c.parts.map(p => [p.name, p])),
  };
 }
 function load() {
  const jobs = [];
  for (const c of Object.values(chars)) for (const p of c.parts) {
   jobs.push(new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => { p.im = im; resolve(); };
    im.onerror = () => reject(new Error(p.file));
    im.src = 'assets/rig/' + p.file;
   }));
  }
  return Promise.all(jobs);
 }
 const rest = p => ({ rot: 0, x: 0, y: 0, sx: 1, sy: 1, alpha: p.restAlpha ?? 1 });
 function channel(p, pose) {
  const r = rest(p), o = pose?.[p.name];
  if (!o) return r;
  for (const k of CHANNELS) if (o[k] !== undefined) r[k] = o[k];
  return r;
 }
 /* Transform of one part: accumulate pivot rotations/scales along the parent
  * chain into a single matrix. Returns [matrix, alpha]. */
 function partTransform(c, p, pose) {
  const chain = [];
  for (let n = p; n; n = c.byName[n.parent]) chain.unshift(n);
  let m = new DOMMatrix(), alpha = 1;
  for (const n of chain) {
   const ch = channel(n, pose);
   m = m.translate(n.pivot[0] + ch.x, n.pivot[1] + ch.y);
   if (ch.rot) m = m.rotate(ch.rot * 180 / Math.PI);
   if (ch.sx !== 1 || ch.sy !== 1) m = m.scale(ch.sx, ch.sy);
   m = m.translate(-n.pivot[0], -n.pivot[1]);
   alpha *= ch.alpha;
  }
  return [m, alpha];
 }
 /* pl = {x, bottom, width, basis:{x,y,w,h}}: same contract as companion.js draw().
  * Parts draw in flat z order (a child may sit below its parent, e.g. a leg
  * behind the torso while still inheriting the torso's bob). */
 function draw(ctx, charName, pose, pl) {
  const c = chars[charName];
  if (!c || !c.parts.every(p => p.im)) return;
  const ratio = pl.width / pl.basis.w;
  ctx.save();
  ctx.translate(pl.x + pl.width / 2, pl.bottom);
  ctx.scale(ratio, ratio);
  ctx.translate(-pl.basis.x - pl.basis.w / 2, -pl.basis.y - pl.basis.h);
  const ops = c.parts.map(p => {
   const [m, alpha] = partTransform(c, p, pose);
   return { p, m, alpha };
  }).sort((a, b) => a.p.z - b.p.z);
  for (const { p, m, alpha } of ops) {
   if (alpha <= 0) continue;
   ctx.save();
   ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
   ctx.globalAlpha *= alpha;
   ctx.drawImage(p.im, p.x, p.y);
   ctx.restore();
  }
  ctx.restore();
 }
 /* Interpolate every part channel between two poses; absent entries fall back to rest. */
 function blend(charName, from, to, t) {
  const out = {};
  for (const p of chars[charName].parts) {
   const a = channel(p, from), b = channel(p, to), o = {};
   for (const k of CHANNELS) o[k] = a[k] + (b[k] - a[k]) * t;
   out[p.name] = o;
  }
  return out;
 }
 return { chars, load, draw, blend };
})();

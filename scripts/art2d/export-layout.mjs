// Run from the project root: node --import tsx scripts/art2d/export-layout.mjs
//
// Exports the data that lets the 2D renderer run without the 3D GLBs:
//   public/models/art2d/colliders.json       - every COL_* node (kind, world
//     transform, local box) so IslandPhysicsWorld can be rebuilt identically
//   public/models/art2d/exterior-layout.json - one entry per exterior sprite
//     instance: sprite id, world anchor, mirror flag, sort footprint
//   public/models/art2d/tiles.json           - the terrain tile grid for the
//     whole island (world centres + overlap, 96 px/m) and the waterfall's
//     screen-space region for the shimmer overlay
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { Box3, Group, Mesh, BufferGeometry, Vector3 } = createRequire(import.meta.url)('three');
import placementsModule from '../../src/components/homestead/placements.ts';
const { computeOutdoorPlacements, cottagePlacements, fenceSegments } = placementsModule;
import isoModule from '../../src/components/homestead/iso.ts';
const { screenRight, screenUp } = isoModule;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(root, 'public/models/art2d');
fs.mkdirSync(OUT, { recursive: true });

function glb(file) {
  const b = fs.readFileSync(file);
  const end = 20 + b.readUInt32LE(12);
  return [JSON.parse(b.toString('utf8', 20, end)), b.subarray(end + 8)];
}
function sceneFromGlb(file) {
  const [g] = glb(file);
  function node(i) {
    const n = g.nodes[i];
    let o = new Group();
    if (n.mesh != null) {
      const a = g.accessors[g.meshes[n.mesh].primitives[0].attributes.POSITION];
      const geo = new BufferGeometry();
      geo.boundingBox = new Box3(new Vector3(...a.min), new Vector3(...a.max));
      o = new Mesh(geo);
    }
    o.name = n.name ?? '';
    if (n.matrix) { o.matrix.fromArray(n.matrix); o.matrixAutoUpdate = false; }
    else {
      if (n.translation) o.position.fromArray(n.translation);
      if (n.rotation) o.quaternion.fromArray(n.rotation);
      if (n.scale) o.scale.fromArray(n.scale);
    }
    for (const c of n.children ?? []) o.add(node(c));
    return o;
  }
  const scene = new Group();
  for (const i of g.scenes[g.scene ?? 0].nodes) scene.add(node(i));
  scene.updateMatrixWorld(true);
  return scene;
}
function glbDims(file) {
  // union of mesh bounding boxes in the scene's world space
  const scene = sceneFromGlb(file);
  const box = new Box3(), tmp = new Box3();
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || !o.geometry.boundingBox) return;
    tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    box.union(tmp);
  });
  const s = box.getSize(new Vector3());
  return { w: s.x, h: s.y, d: s.z };
}

const island = sceneFromGlb(path.join(root, 'public/models/homestead/floating-home.glb'));

// ---------- colliders.json ----------
const colliders = [];
island.traverse((o) => {
  if (!(o instanceof Mesh) || !o.name.startsWith('COL_')) return;
  const kind = o.name.startsWith('COL_Floor_') ? 'floor' : o.name.startsWith('COL_Ramp_') ? 'ramp' : 'wall';
  colliders.push({
    name: o.name,
    kind,
    min: o.geometry.boundingBox.min.toArray(),
    max: o.geometry.boundingBox.max.toArray(),
    matrixWorld: o.matrixWorld.elements,
  });
});
colliders.sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(path.join(OUT, 'colliders.json'), JSON.stringify({ colliders }));
console.log(`colliders.json: ${colliders.length} colliders`);

// ---------- exterior-layout.json ----------
// flat classes that stay inside the painted terrain layer
const TERRAIN_CLASS = new Set(['path-tile', 'water-lilies', 'stairs-main', 'waterfall', 'yoga-mat', 'outcrop-large', 'outcrop-small', 'block-accent']);
const SPRITE_KITS = [
  'tree-small', 'tree-medium', 'tree-large', 'bush-a', 'bush-b', 'rock-a', 'rock-b',
  'lamp-cube', 'cloud-a', 'observation-pavilion', 'outcrop-large', 'outcrop-small',
  'block-accent', 'dog-ball', 'fence-straight',
];
const dims = new Map();
for (const id of SPRITE_KITS) {
  const f = path.join(root, `public/models/kit/${id}.glb`);
  dims.set(id, fs.existsSync(f) ? glbDims(f) : { w: 1, h: 1, d: 1 });
}
// big objects sort on their footprint front edge (-x,+z corner)
const FRONT_EDGE = new Set(['observation-pavilion', 'outcrop-large', 'outcrop-small']);
// painted sprite authored world size (for native-scale entries the sprite
// already matches the kit's rendered size — same GLB, drawn at scale 1)
const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
const sprWorld = (id) => {
  const e = manifest[id];
  return e ? { w: e.w / e.ppm, h: e.h / e.ppm } : { w: 1, h: 1 };
};

const sprites = [];
const skipped = [];
for (const p of computeOutdoorPlacements(island, dims)) {
  if (TERRAIN_CLASS.has(p.kit)) { skipped.push(p.kit); continue; }
  const d = dims.get(p.kit) ?? { w: 1, h: 1, d: 1 };
  const native = p.scale.x === 1 && p.scale.y === 1 && p.scale.z === 1;
  // desired world size: scale*dims recovers the island node's world size in
  // meters (kit GLBs are meshopt-quantized; dims only mean something scaled back)
  const wh = native
    ? [sprWorld(p.kit).w, sprWorld(p.kit).h]
    : [p.scale.x * d.w, p.scale.y * d.h];
  sprites.push({
    sprite: p.kit,
    pos: p.pos.toArray(),
    wh,
    mirror: false,
    sort: FRONT_EDGE.has(p.kit) ? [-wh[0] / 2, 0, wh[0] / 2] : [0, 0, 0],
    src: p.src,
  });
}
// cottage composite sprite (shell+roof+door, footprint front edge sort)
const cp = cottagePlacements(island);
if (cp.shell) {
  sprites.push({
    sprite: 'cottage',
    pos: cp.shell.pos.toArray(),
    wh: [sprWorld('cottage').w, sprWorld('cottage').h],
    mirror: false,
    sort: [-cp.shell.size.x / 2, 0, cp.shell.size.z / 2],
    src: 'Cutaway_A100_Cottage',
  });
}
// fences: straight segments along runs + posts at run endpoints/corners
const posts = [];
for (const seg of fenceSegments()) {
  sprites.push({
    sprite: 'fence-straight',
    pos: seg.pos.toArray(),
    // runs stretch horizontally only to the run length; height stays authored
    wh: [seg.len, sprWorld('fence-straight').h],
    mirror: Math.abs(Math.sin(seg.yaw)) > 0.5,
    sort: [0, 0, 0],
    src: 'fence-run',
  });
}
for (const [x, z, xx, zz, y] of placementsModule.FENCE_RUNS) {
  const stretch = (v) => v;
  void stretch;
  posts.push([x, y, z], [xx, y, zz]);
}
// dedupe post positions
const seen = new Set();
for (const [x, y, z] of posts) {
  const k = `${x.toFixed(2)},${z.toFixed(2)}`;
  if (seen.has(k)) continue;
  seen.add(k);
  sprites.push({ sprite: 'fence-post', pos: [x, y, z], wh: [sprWorld('fence-post').w, sprWorld('fence-post').h], mirror: false, sort: [0, 0, 0], src: 'fence-post' });
}
sprites.sort((a, b) => a.sprite.localeCompare(b.sprite) || a.pos[0] - b.pos[0]);
fs.writeFileSync(
  path.join(OUT, 'exterior-layout.json'),
  JSON.stringify({ sprites }, null, 1),
);
console.log(`exterior-layout.json: ${sprites.length} sprites; terrain-class kept flat:`, [...new Set(skipped)]);

// ---------- tiles.json: island extent -> screen-space tile grid ----------
const PPM = 96, TILE_PX = 1024, OVERLAP = 128, CORE = TILE_PX - OVERLAP;
let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
const pt = new Vector3(), bb = new Box3();
island.traverse((o) => {
  if (!(o instanceof Mesh) || !o.geometry.boundingBox) return;
  for (let i = 0; i < 8; i++) {
    const b = o.geometry.boundingBox;
    pt.set(i & 1 ? b.min.x : b.max.x, i & 2 ? b.min.y : b.max.y, i & 4 ? b.min.z : b.max.z)
      .applyMatrix4(o.matrixWorld);
    bb.expandByPoint(pt);
  }
});
for (let i = 0; i < 8; i++) {
  pt.set(i & 1 ? bb.min.x : bb.max.x, i & 2 ? bb.min.y : bb.max.y, i & 4 ? bb.min.z : bb.max.z);
  const sx = pt.dot(screenRight), sy = pt.dot(screenUp);
  mnx = Math.min(mnx, sx); mxx = Math.max(mxx, sx);
  mny = Math.min(mny, sy); mxy = Math.max(mxy, sy);
}
// pad so sprite overhang (trees/clouds above the island) can render on tiles too
mny -= 1.0; mxy += 0.5; mnx -= 0.5; mxx += 0.5;
// mark which 0.5m screen cells contain island content (projected bbox corners +
// edge midpoints), then keep only tiles that cover enough of them
const CELL = 0.5;
const marked = new Set();
island.traverse((o) => {
  if (!(o instanceof Mesh) || !o.geometry.boundingBox) return;
  const b = o.geometry.boundingBox;
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      pt.set(
        (i & 1 ? b.min.x : b.max.x) * (1 - t) + ((i & 1) ? b.max.x : b.min.x) * t,
        (i & 2 ? b.min.y : b.max.y) * (1 - t) + ((i & 2) ? b.max.y : b.min.y) * t,
        (i & 4 ? b.min.z : b.max.z) * (1 - t) + ((i & 4) ? b.max.z : b.min.z) * t,
      ).applyMatrix4(o.matrixWorld);
      marked.add(`${Math.round(pt.dot(screenRight) / CELL)},${Math.round(pt.dot(screenUp) / CELL)}`);
    }
  }
});
const spanX = mxx - mnx, spanY = mxy - mny;
const cols = Math.max(1, Math.ceil((spanX * PPM - OVERLAP) / CORE));
const rows = Math.max(1, Math.ceil((spanY * PPM - OVERLAP) / CORE));
// centre the grid on the extent
const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2;
const tiles = [];
const TILE_M = TILE_PX / PPM;
for (let j = 0; j < rows; j++) {
  for (let i = 0; i < cols; i++) {
    const dx = (i - (cols - 1) / 2) * CORE / PPM;
    const dy = (j - (rows - 1) / 2) * CORE / PPM;
    const sx = cx + dx, sy = cy + dy;
    // count marked cells inside this tile's screen rect
    let n = 0;
    const x0 = Math.floor((sx - TILE_M / 2) / CELL), x1 = Math.ceil((sx + TILE_M / 2) / CELL);
    const y0 = Math.floor((sy - TILE_M / 2) / CELL), y1 = Math.ceil((sy + TILE_M / 2) / CELL);
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) if (marked.has(`${gx},${gy}`)) n++;
    if (n < 3) continue;
    const c = new Vector3()
      .addScaledVector(screenRight, sx)
      .addScaledVector(screenUp, sy);
    tiles.push({ i, j, cx: +c.x.toFixed(4), cy: +c.y.toFixed(4), cz: +c.z.toFixed(4), coverage: n });
  }
}
// waterfall screen-region for the shimmer overlay (world bbox -> screen rect)
let wf = null;
island.traverse((o) => {
  if (o.name && /waterfall/i.test(o.name) && o instanceof Mesh && o.geometry.boundingBox) {
    const wb = new Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    wf = wf ? wf.union(wb) : wb;
  }
});
const waterfallRegion = wf ? (() => {
  const c = wf.getCenter(new Vector3());
  const s = wf.getSize(new Vector3());
  return { pos: [c.x, wf.min.y, c.z], size: [s.x, s.y, s.z] };
})() : null;
const gridCenter = new Vector3().addScaledVector(screenRight, cx).addScaledVector(screenUp, cy);
fs.writeFileSync(path.join(OUT, 'tiles.json'), JSON.stringify({
  ppm: PPM, tilePx: TILE_PX, overlap: OVERLAP,
  grid: { cols, rows },
  center: gridCenter.toArray().map((v) => +v.toFixed(4)),
  extentScreen: [mnx, mxx, mny, mxy].map((v) => +v.toFixed(3)),
  tiles,
  waterfallRegion,
}, null, 1));
console.log(`tiles.json: ${cols}x${rows} tiles over screen extent x[${mnx.toFixed(1)},${mxx.toFixed(1)}] y[${mny.toFixed(1)},${mxy.toFixed(1)}] m; waterfall`, waterfallRegion);

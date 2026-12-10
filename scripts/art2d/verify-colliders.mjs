// Run from the project root: node --import tsx scripts/art2d/verify-colliders.mjs
//
// Equivalence check: IslandPhysicsWorld built from
// public/models/art2d/colliders.json must behave identically to one built
// from floating-home.glb. Compares collider counts, names, boxes and world
// matrices, then replays support/raycast/step probes on both worlds at
// representative points (spawn, stairs, loft, waterfall yard, pavilion).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { Box3, Group, Mesh, BufferGeometry, Vector3, Raycaster } = createRequire(import.meta.url)('three');
import physicsModule from '../../src/components/homestead/island-physics.ts';
const { IslandPhysicsWorld } = physicsModule;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function sceneFromGlb(file) {
  const b = fs.readFileSync(file);
  const end = 20 + b.readUInt32LE(12);
  const g = JSON.parse(b.toString('utf8', 20, end));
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

const island = sceneFromGlb(path.join(root, 'public/models/homestead/floating-home.glb'));
const { colliders } = JSON.parse(fs.readFileSync(path.join(root, 'public/models/art2d/colliders.json'), 'utf8'));

const fromGlb = new IslandPhysicsWorld();
const countsGlb = fromGlb.loadFromScene(island);
const fromJson = new IslandPhysicsWorld();
const countsJson = fromJson.loadFromColliders(colliders);

let fails = 0;
const fail = (msg) => { fails++; console.log('FAIL', msg); };

// 1. counts
console.log('counts glb:', countsGlb, 'json:', countsJson);
if (JSON.stringify(countsGlb) !== JSON.stringify(countsJson)) fail('collider counts differ');

// 2. per-collider transform + box equality
const byName = new Map();
for (const list of [fromGlb.floors, fromGlb.ramps, fromGlb.walls]) for (const c of list) byName.set(c.name, c);
let maxBoxErr = 0, maxMatErr = 0, missing = 0;
for (const list of [fromJson.floors, fromJson.ramps, fromJson.walls]) {
  for (const c of list) {
    const g = byName.get(c.name);
    if (!g) { missing++; continue; }
    for (let i = 0; i < 3; i++) {
      maxBoxErr = Math.max(maxBoxErr, Math.abs(c.localBox.min.getComponent(i) - g.localBox.min.getComponent(i)));
      maxBoxErr = Math.max(maxBoxErr, Math.abs(c.localBox.max.getComponent(i) - g.localBox.max.getComponent(i)));
    }
    for (let i = 0; i < 16; i++) maxMatErr = Math.max(maxMatErr, Math.abs(c.matrixWorld.elements[i] - g.matrixWorld.elements[i]));
  }
}
console.log(`transforms: missing=${missing} maxBoxErr=${maxBoxErr.toExponential(2)} maxMatErr=${maxMatErr.toExponential(2)}`);
if (missing || maxBoxErr > 1e-6 || maxMatErr > 1e-6) fail('collider transforms differ');

// 3. behavioural probes: support sampling + raycast + step equivalence
const probes = [
  [-1.28, 0.85, 'spawn'],
  [0.5, 4.5, 'main stair'],
  [-2.25, 1.05, 'dog home'],
  [11.0, 7.9, 'yard east'],
  [5.3, 8.0, 'waterfall yard'],
  [-8.0, -6.0, 'west lawn'],
  [8.0, -8.0, 'lookout'],
  [0.0, 0.0, 'centre'],
];
for (const [x, z, tag] of probes) {
  for (const y of [0.5, 1.5, 2.4, 3.5]) {
    const a = fromGlb.sampleSupport(x, z, y, 0.16);
    const b = fromJson.sampleSupport(x, z, y, 0.16);
    const ay = a ? a.y : null, by = b ? b.y : null;
    if (ay === null || by === null) {
      if (ay !== by) fail(`support@${tag}(${x},${z},reach ${y}): glb=${ay} json=${by}`);
      continue;
    }
    if (Math.abs(ay - by) > 1e-6) fail(`support@${tag}(${x},${z},reach ${y}): glb=${ay} json=${by}`);
    else console.log(`support@${tag}(${x},${z},reach ${y}) = ${ay.toFixed(3)} ${a.name}`);
  }
}

// walk simulation on both worlds must produce identical trajectories
for (const [dx, dz, tag] of [[1, 0, 'east'], [0, 1, 'south'], [-0.7, 0.7, 'nw']]) {
  const sa = fromGlb.createCharacterState(new Vector3(-1.28, 2.4, 0.85));
  const sb = fromJson.createCharacterState(new Vector3(-1.28, 2.4, 0.85));
  let maxD = 0;
  for (let i = 0; i < 240; i++) {
    fromGlb.stepCharacter(sa, dx, dz, { walkSpeed: 1.36 }, 1 / 60);
    fromJson.stepCharacter(sb, dx, dz, { walkSpeed: 1.36 }, 1 / 60);
    maxD = Math.max(maxD, sa.position.distanceTo(sb.position));
  }
  console.log(`walk-${tag}: max divergence ${maxD.toExponential(2)} (end ${sa.position.x.toFixed(2)},${sa.position.y.toFixed(2)},${sa.position.z.toFixed(2)})`);
  if (maxD > 1e-6) fail(`walk-${tag} divergence ${maxD}`);
}

// raycast equivalence
for (const [ox, oy, oz] of [[-30, 30, 30], [30, 30, -30], [0, 60, 0]]) {
  const ray = new Raycaster(new Vector3(ox, oy, oz), new Vector3(-ox, -oy, -oz).normalize());
  const a = fromGlb.raycastWalkableTarget(ray);
  const b = fromJson.raycastWalkableTarget(ray);
  const d = a && b ? a.distanceTo(b) : (a === b ? 0 : Infinity);
  if (d > 1e-6) fail(`raycast from ${ox},${oy},${oz}: ${d}`);
  else console.log(`raycast from (${ox},${oy},${oz}) -> ${a ? a.toArray().map((v) => +v.toFixed(2)) : null}`);
}

console.log(fails ? `\n${fails} FAILURES` : '\nALL EQUIVALENT');
process.exit(fails ? 1 : 0);

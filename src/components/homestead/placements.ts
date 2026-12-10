import * as THREE from "three";
import { siteStretch } from "./homestead-layout";

/**
 * Outdoor kit placements, mirroring the rules in kit-props.tsx / kit-fences.tsx
 * / kit-cottage.tsx for the slice of objects the 2D renderer draws. The 3D
 * path keeps its own copies (unchanged); this file feeds the blockout page
 * and the 2D prototype.
 */

export interface OutdoorPlacement {
  /** kit module id, or "cottage" for the shell+roof+door composite sprite */
  kit: string;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: THREE.Vector3;
  /** old GLB node name this placement replaces */
  src: string;
}

type ScaleMode = "native" | "xz" | "height" | "xwidth";

interface Rule {
  re: RegExp;
  scale: ScaleMode;
  pick: (i: number, worldSize: THREE.Vector3) => string;
  union?: boolean;
  offset?: [number, number, number];
}

function kitForTree(h: number): string {
  if (h <= 2.5) return "tree-small";
  if (h <= 5) return "tree-medium";
  return "tree-large";
}

export const OUTDOOR_RULES: Rule[] = [
  { re: /^Cutaway_A100_Oak_\d+$/, scale: "height", pick: (_i, s) => kitForTree(s.y) },
  { re: /^bush_\d+$/, scale: "height", pick: (i) => (i % 2 === 0 ? "bush-a" : "bush-b") },
  { re: /^rock-cluster_\d+$/, scale: "height", pick: (i) => (i % 2 === 0 ? "rock-a" : "rock-b") },
  { re: /^cube-lamp_\d+$/, scale: "height", pick: () => "lamp-cube" },
  { re: /^path-tiles_\d+$/, scale: "xz", pick: () => "path-tile" },
  { re: /^cloud_\d+$/, scale: "xwidth", pick: () => "cloud-a", offset: [0, -3, 0] },
  { re: /^water-lilies_\d+$/, scale: "xwidth", pick: () => "water-lilies" },
  { re: /^terrain-stairs_\d+$/, scale: "native", pick: () => "stairs-main" },
  { re: /^waterfall_\d+$/, scale: "native", pick: () => "waterfall" },
  { re: /^observation-pavilion_\d+$/, scale: "native", pick: () => "observation-pavilion" },
  { re: /^island-foundation_\d+$/, scale: "native", pick: () => "outcrop-large" },
  {
    re: /^(grass-terrace|block-gray|block-earth|block-green)_\d+$/,
    scale: "native",
    union: true,
    pick: () => "outcrop-small",
  },
  { re: /^block-yellow_\d+$/, scale: "native", pick: () => "block-accent" },
  { re: /^dog-ball_\d+$/, scale: "native", pick: () => "dog-ball" },
  { re: /^yoga-mat_\d+$/, scale: "native", pick: () => "yoga-mat" },
];

export function kitDimsFromScene(scene: THREE.Object3D): { w: number; h: number; d: number } {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
    box.union(tmp);
  });
  const s = box.getSize(new THREE.Vector3());
  return { w: s.x, h: s.y, d: s.z };
}

/** Placements for every outdoor rule; matches kit-props' math. */
export function computeOutdoorPlacements(
  island: THREE.Object3D,
  dims: Map<string, { w: number; h: number; d: number }>,
): OutdoorPlacement[] {
  island.updateMatrixWorld(true);
  const out: OutdoorPlacement[] = [];
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const size = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const eul = new THREE.Euler();
  const matched = new Set<THREE.Object3D>();
  for (const rule of OUTDOOR_RULES) {
    let count = 0;
    const unionBox = new THREE.Box3();
    const nodeBox = new THREE.Box3();
    const firstQuat = new THREE.Quaternion();
    island.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || matched.has(o) || !rule.re.test(mesh.name)) return;
      matched.add(o);
      count++;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox!;
      mesh.matrixWorld.decompose(pos, quat, scl);
      size.subVectors(bb.max, bb.min);
      const worldSize = new THREE.Vector3(
        size.x * Math.abs(scl.x),
        size.y * Math.abs(scl.y),
        size.z * Math.abs(scl.z),
      );
      corner
        .set((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2)
        .applyMatrix4(mesh.matrixWorld);
      if (rule.offset) corner.add(new THREE.Vector3(...rule.offset));
      eul.setFromQuaternion(quat, "YXZ");
      yawQuat.setFromEuler(new THREE.Euler(0, eul.y, 0));
      if (rule.union) {
        nodeBox.copy(bb).applyMatrix4(mesh.matrixWorld);
        unionBox.union(nodeBox);
        if (count === 1) firstQuat.copy(yawQuat);
        return;
      }
      const kit = rule.pick(count - 1, worldSize);
      const dim = dims.get(kit) || { w: 1, h: 1, d: 1 };
      const scale = new THREE.Vector3();
      if (rule.scale === "native") scale.set(1, 1, 1);
      else if (rule.scale === "xz") scale.set(worldSize.x / dim.w, 1, worldSize.z / dim.d);
      else {
        const u = rule.scale === "xwidth" ? worldSize.x / dim.w : worldSize.y / dim.h;
        scale.set(u, u, u);
      }
      out.push({ kit, pos: corner.clone(), quat: yawQuat.clone(), scale, src: mesh.name });
    });
    if (rule.union && count > 0) {
      const kit = rule.pick(0, size);
      const c = unionBox.getCenter(new THREE.Vector3());
      out.push({
        kit,
        pos: new THREE.Vector3(c.x, unionBox.min.y, c.z),
        quat: firstQuat.clone(),
        scale: new THREE.Vector3(1, 1, 1),
        src: `union:${String(rule.re)}`,
      });
    }
  }
  return out;
}

/** Fence runs copied from kit-fences.tsx (originally scripts/homestead/ai-kit.mjs). */
export const FENCE_RUNS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-10.54, 1.51, -7.5 - 1.13, 1.51, 2.4],
  [-7.5 + 1.16, 2.75, -2.6, 2.75, 2.4],
  [-2.6, 2.75, -2.6, 4.4, 2.4],
  [-2.6, 4.4, 0.92, 4.4, 2.4],
  [9.75, -1.53, 14.06, -1.53, 3.65],
  [14.06, -1.53, 14.06, 4.07, 3.65],
  [14.06, 4.07, 9.77, 4.07, 3.65],
];

export function fenceSegments(): { pos: THREE.Vector3; yaw: number; len: number }[] {
  const segments: { pos: THREE.Vector3; yaw: number; len: number }[] = [];
  for (const [x, z, xx, zz, y] of FENCE_RUNS) {
    const ax = x * siteStretch, az = z * siteStretch;
    const bx = xx * siteStretch, bz = zz * siteStretch;
    const dx = bx - ax, dz = bz - az;
    const L = Math.hypot(dx, dz);
    const n = Math.max(1, Math.round(L / 1.1));
    const yaw = -Math.atan2(dz, dx);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      segments.push({
        pos: new THREE.Vector3(ax + dx * t, y, az + dz * t),
        yaw,
        len: L / n,
      });
    }
  }
  return segments;
}

/** Cottage shell/roof placements + the door node, as kit-cottage.tsx does. */
export function cottagePlacements(island: THREE.Object3D): {
  shell: { pos: THREE.Vector3; yaw: number; size: THREE.Vector3 } | null;
  roof: { pos: THREE.Vector3; yaw: number } | null;
  door: THREE.Object3D | null;
} {
  island.updateMatrixWorld(true);
  let shell: { pos: THREE.Vector3; yaw: number; size: THREE.Vector3 } | null = null;
  let roof: { pos: THREE.Vector3; yaw: number } | null = null;
  let door: THREE.Object3D | null = null;
  island.traverse((o) => {
    if (o.name === "Cutaway_A100_DoorLeaf") door = o;
    if (!(o instanceof THREE.Mesh)) return;
    if (o.name !== "Cutaway_A100_Cottage" && o.name !== "Cutaway_A100_SteepRoof") return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox!;
    const pos = new THREE.Vector3(
      (bb.min.x + bb.max.x) / 2,
      bb.min.y,
      (bb.min.z + bb.max.z) / 2,
    ).applyMatrix4(o.matrixWorld);
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    o.matrixWorld.decompose(p, q, s);
    const yaw = new THREE.Euler().setFromQuaternion(q, "YXZ").y;
    const size = bb.getSize(new THREE.Vector3()).multiply(s).set(
      bb.getSize(new THREE.Vector3()).x * Math.abs(s.x),
      bb.getSize(new THREE.Vector3()).y * Math.abs(s.y),
      bb.getSize(new THREE.Vector3()).z * Math.abs(s.z),
    );
    if (o.name === "Cutaway_A100_Cottage") shell = { pos, yaw, size };
    else roof = { pos, yaw };
  });
  return { shell, roof, door };
}

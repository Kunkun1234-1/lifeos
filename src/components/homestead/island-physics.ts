import * as THREE from "three";

export const CHARACTER_RADIUS = 0.22;
export const CHARACTER_HEIGHT = 1.55;
export const WALK_SPEED = 2.8;
export const RUN_SPEED = 4.6;
export const JUMP_VELOCITY = 5.4;
export const GRAVITY = 16.0;

export type ColliderKind = "floor" | "ramp" | "wall";
export type BoyLocomotionAnim = "Idle" | "Walk" | "Run" | "Jump";

export interface ObbCollider {
  name: string;
  kind: ColliderKind;
  localBox: THREE.Box3;
  matrixWorld: THREE.Matrix4;
  invMatrixWorld: THREE.Matrix4;
}

export interface CharacterPhysicsState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  grounded: boolean;
  supportKind: ColliderKind;
  supportName: string;
  lastSafePosition: THREE.Vector3;
  animState: BoyLocomotionAnim;
}

export interface SupportHit {
  y: number;
  kind: ColliderKind;
  name: string;
}

export interface ColliderCounts {
  floors: number;
  ramps: number;
  walls: number;
}

/**
 * Analytic capsule + OBB physics engine consuming `COL_Floor_*`, `COL_Ramp_*`,
 * and `COL_Wall_*` nodes exported from Blender `floating-island-scene.glb`.
 */
export class IslandPhysicsWorld {
  floors: ObbCollider[] = [];
  ramps: ObbCollider[] = [];
  walls: ObbCollider[] = [];
  debugGroup = new THREE.Group();

  private readonly p0 = new THREE.Vector3();
  private readonly p1 = new THREE.Vector3();
  private readonly l0 = new THREE.Vector3();
  private readonly l1 = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly ray = new THREE.Ray();
  private readonly hit = new THREE.Vector3();
  private readonly cWorld = new THREE.Vector3();
  private readonly cLocal = new THREE.Vector3();
  private readonly clamped = new THREE.Vector3();
  private readonly closestWorld = new THREE.Vector3();

  constructor() {
    this.debugGroup.name = "ColliderDebugGroup";
    this.debugGroup.visible = false;
  }

  /**
   * Parse `COL_*` meshes from the loaded scene, hide their render meshes,
   * and construct OBB records + optional wireframe debug overlays.
   */
  loadFromScene(sceneRoot: THREE.Object3D): ColliderCounts {
    sceneRoot.updateMatrixWorld(true);
    this.floors = [];
    this.ramps = [];
    this.walls = [];

    while (this.debugGroup.children.length > 0) {
      const child = this.debugGroup.children.pop();
      if (!child) continue;
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const mats = Array.isArray(child.material)
          ? child.material
          : [child.material];
        mats.forEach((m) => m.dispose());
      }
    }

    const debugColors: Record<ColliderKind, number> = {
      floor: 0x22e55a,
      ramp: 0x16c8ff,
      wall: 0xf43f96,
    };
    const debugOpacity: Record<ColliderKind, number> = {
      floor: 0.28,
      ramp: 0.45,
      wall: 0.20,
    };

    sceneRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.name.startsWith("COL_")) return;
      obj.visible = false;
      obj.castShadow = false;
      obj.receiveShadow = false;

      if (!obj.geometry.boundingBox) {
        obj.geometry.computeBoundingBox();
      }
      if (!obj.geometry.boundingBox) return;

      const localBox = obj.geometry.boundingBox.clone();
      const matrixWorld = obj.matrixWorld.clone();
      const invMatrixWorld = matrixWorld.clone().invert();

      let kind: ColliderKind = "wall";
      if (obj.name.startsWith("COL_Floor_")) kind = "floor";
      else if (obj.name.startsWith("COL_Ramp_")) kind = "ramp";

      const obb: ObbCollider = {
        name: obj.name,
        kind,
        localBox,
        matrixWorld,
        invMatrixWorld,
      };

      if (kind === "floor") this.floors.push(obb);
      else if (kind === "ramp") this.ramps.push(obb);
      else this.walls.push(obb);

      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      localBox.getSize(size);
      localBox.getCenter(center);

      const boxGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
      const mat = new THREE.MeshBasicMaterial({
        color: debugColors[kind],
        transparent: true,
        opacity: debugOpacity[kind],
        depthWrite: false,
      });
      const dbgMesh = new THREE.Mesh(boxGeo, mat);
      const localOffset = new THREE.Matrix4().makeTranslation(
        center.x,
        center.y,
        center.z,
      );
      dbgMesh.matrixAutoUpdate = false;
      dbgMesh.matrix.multiplyMatrices(matrixWorld, localOffset);

      const edges = new THREE.EdgesGeometry(boxGeo);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({
          color: debugColors[kind],
          transparent: true,
          opacity: 0.85,
        }),
      );
      dbgMesh.add(line);
      this.debugGroup.add(dbgMesh);
    });

    return {
      floors: this.floors.length,
      ramps: this.ramps.length,
      walls: this.walls.length,
    };
  }

  /**
   * Build the world from exported collider data (colliders.json written by
   * scripts/art2d/export-layout.mjs) — identical OBBs, no GLB needed.
   */
  loadFromColliders(
    list: {
      name: string;
      kind: ColliderKind;
      min: [number, number, number];
      max: [number, number, number];
      matrixWorld: number[];
    }[],
  ): ColliderCounts {
    this.floors = [];
    this.ramps = [];
    this.walls = [];
    for (const c of list) {
      const matrixWorld = new THREE.Matrix4().fromArray(c.matrixWorld);
      const obb: ObbCollider = {
        name: c.name,
        kind: c.kind,
        localBox: new THREE.Box3(
          new THREE.Vector3(...c.min),
          new THREE.Vector3(...c.max),
        ),
        matrixWorld,
        invMatrixWorld: matrixWorld.clone().invert(),
      };
      if (obb.kind === "floor") this.floors.push(obb);
      else if (obb.kind === "ramp") this.ramps.push(obb);
      else this.walls.push(obb);
    }
    return {
      floors: this.floors.length,
      ramps: this.ramps.length,
      walls: this.walls.length,
    };
  }

  private raycastColumn(
    x: number,
    z: number,
    maxReachY: number,
  ): SupportHit | null {
    let bestY = -Infinity;
    let hitKind: ColliderKind | null = null;
    let hitName: string | null = null;

    for (const list of [this.ramps, this.floors]) {
      for (let i = 0; i < list.length; i++) {
        const obb = list[i];
        this.p0.set(x, maxReachY, z);
        this.p1.set(x, maxReachY - 12.0, z);
        this.l0.copy(this.p0).applyMatrix4(obb.invMatrixWorld);
        this.l1.copy(this.p1).applyMatrix4(obb.invMatrixWorld);
        this.dir.subVectors(this.l1, this.l0);
        const len = this.dir.length();
        if (len < 1e-6) continue;
        this.dir.divideScalar(len);

        this.ray.set(this.l0, this.dir);
        if (this.ray.intersectBox(obb.localBox, this.hit)) {
          this.hit.applyMatrix4(obb.matrixWorld);
          if (this.hit.y <= maxReachY + 0.03 && this.hit.y > bestY) {
            bestY = this.hit.y;
            hitKind = obb.kind;
            hitName = obb.name;
          }
        }
      }
    }

    if (!Number.isFinite(bestY) || !hitKind || !hitName) return null;
    return { y: bestY, kind: hitKind, name: hitName };
  }

  sampleSupport(
    x: number,
    z: number,
    currentFootY: number,
    maxStepUp = 0.16,
  ): SupportHit | null {
    const maxReachY = currentFootY + maxStepUp;
    const center = this.raycastColumn(x, z, maxReachY);
    if (center) return center;

    let best: SupportHit | null = null;
    const r = 0.11;
    const offsets: ReadonlyArray<[number, number]> = [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ];
    for (const [ox, oz] of offsets) {
      const sample = this.raycastColumn(x + ox, z + oz, maxReachY);
      if (sample && (!best || sample.y > best.y)) {
        best = sample;
      }
    }
    return best;
  }

  resolveWalls(
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    radius = CHARACTER_RADIUS,
  ): void {
    const probeOffsetsY = [0.42, 1.02];

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < this.walls.length; i++) {
        const obb = this.walls[i];
        const min = obb.localBox.min;
        const max = obb.localBox.max;

        for (let h = 0; h < probeOffsetsY.length; h++) {
          this.cWorld.set(
            position.x,
            position.y + probeOffsetsY[h],
            position.z,
          );
          this.cLocal.copy(this.cWorld).applyMatrix4(obb.invMatrixWorld);

          if (this.cLocal.y < min.y - 0.04 || this.cLocal.y > max.y + 0.04) {
            continue;
          }

          const insideX = this.cLocal.x > min.x && this.cLocal.x < max.x;
          const insideZ = this.cLocal.z > min.z && this.cLocal.z < max.z;

          if (insideX && insideZ) {
            const dMinX = this.cLocal.x - min.x;
            const dMaxX = max.x - this.cLocal.x;
            const dMinZ = this.cLocal.z - min.z;
            const dMaxZ = max.z - this.cLocal.z;
            const best = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
            if (best === dMinX) this.cLocal.x = min.x - radius;
            else if (best === dMaxX) this.cLocal.x = max.x + radius;
            else if (best === dMinZ) this.cLocal.z = min.z - radius;
            else this.cLocal.z = max.z + radius;

            this.closestWorld.copy(this.cLocal).applyMatrix4(obb.matrixWorld);
            const nx = this.closestWorld.x - position.x;
            const nz = this.closestWorld.z - position.z;
            const nLen = Math.hypot(nx, nz);
            if (nLen > 1e-6) {
              const ux = nx / nLen;
              const uz = nz / nLen;
              position.x = this.closestWorld.x;
              position.z = this.closestWorld.z;
              const vn = velocity.x * ux + velocity.z * uz;
              if (vn < 0) {
                velocity.x -= vn * ux;
                velocity.z -= vn * uz;
              }
            }
            continue;
          }

          this.clamped.set(
            Math.max(min.x, Math.min(max.x, this.cLocal.x)),
            Math.max(min.y, Math.min(max.y, this.cLocal.y)),
            Math.max(min.z, Math.min(max.z, this.cLocal.z)),
          );
          this.closestWorld.copy(this.clamped).applyMatrix4(obb.matrixWorld);

          const dx = position.x - this.closestWorld.x;
          const dz = position.z - this.closestWorld.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < radius * radius) {
            const dist = Math.sqrt(distSq);
            let ux = 0;
            let uz = 1;
            if (dist > 1e-5) {
              ux = dx / dist;
              uz = dz / dist;
            }
            const push = radius - dist;
            position.x += ux * push;
            position.z += uz * push;

            const vn = velocity.x * ux + velocity.z * uz;
            if (vn < 0) {
              velocity.x -= vn * ux;
              velocity.z -= vn * uz;
            }
          }
        }
      }
    }
  }

  createCharacterState(
    startPos = new THREE.Vector3(-0.7, 2.4, 0.78),
  ): CharacterPhysicsState {
    return {
      position: startPos.clone(),
      velocity: new THREE.Vector3(0, 0, 0),
      yaw: 0,
      grounded: true,
      supportKind: "floor",
      supportName: "COL_Floor_Tier2_Main",
      lastSafePosition: startPos.clone(),
      animState: "Idle",
    };
  }

  stepCharacter(
    state: CharacterPhysicsState,
    moveDirX: number,
    moveDirZ: number,
    opts: { run?: boolean; jump?: boolean; walkSpeed?: number; runSpeed?: number } = {},
    dt = 1 / 60,
  ): CharacterPhysicsState {
    const { run = false, jump = false, walkSpeed = WALK_SPEED, runSpeed = RUN_SPEED } = opts;
    const clampedDt = Math.min(dt, 0.05);
    const substeps = Math.max(1, Math.ceil(clampedDt * 120));
    const subDt = clampedDt / substeps;

    const len = Math.hypot(moveDirX, moveDirZ);
    const dirX = len > 1e-4 ? moveDirX / len : 0;
    const dirZ = len > 1e-4 ? moveDirZ / len : 0;
    const targetSpeed = len > 1e-4 ? (run ? runSpeed : walkSpeed) : 0;

    for (let s = 0; s < substeps; s++) {
      const accel = state.grounded ? 18.0 : 9.0;
      const t = 1 - Math.exp(-accel * subDt);
      state.velocity.x += (dirX * targetSpeed - state.velocity.x) * t;
      state.velocity.z += (dirZ * targetSpeed - state.velocity.z) * t;

      if (jump && s === 0 && state.grounded) {
        state.velocity.y = JUMP_VELOCITY;
        state.grounded = false;
      }

      if (!state.grounded) {
        state.velocity.y -= GRAVITY * subDt;
      }

      const prevX = state.position.x;
      const prevZ = state.position.z;

      state.position.x += state.velocity.x * subDt;
      state.position.z += state.velocity.z * subDt;
      state.position.y += state.velocity.y * subDt;

      this.resolveWalls(state.position, state.velocity, CHARACTER_RADIUS);

      const support = this.sampleSupport(
        state.position.x,
        state.position.z,
        state.position.y,
        0.16,
      );
      if (support) {
        const snapMargin = state.grounded ? 0.28 : 0.05;
        if (
          state.velocity.y <= 0.15 &&
          state.position.y <= support.y + snapMargin &&
          state.position.y >= support.y - 0.55
        ) {
          state.position.y = support.y;
          state.velocity.y = 0;
          state.grounded = true;
          state.supportKind = support.kind;
          state.supportName = support.name;
          state.lastSafePosition.copy(state.position);
        } else if (state.position.y > support.y + snapMargin) {
          state.grounded = false;
        }
      } else {
        const prevSupport = this.sampleSupport(
          prevX,
          prevZ,
          state.position.y,
          0.16,
        );
        if (prevSupport && state.grounded) {
          state.position.x = prevX;
          state.position.z = prevZ;
          state.position.y = prevSupport.y;
          state.velocity.x = 0;
          state.velocity.z = 0;
        } else {
          state.grounded = false;
        }
      }

      if (state.position.y < -3.0) {
        state.position.copy(state.lastSafePosition);
        state.velocity.set(0, 0, 0);
        state.grounded = true;
      }
    }

    const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
    if (len > 1e-4) {
      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - state.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      state.yaw += diff * Math.min(1, clampedDt * 12.0);
    }

    if (!state.grounded) state.animState = "Jump";
    else if (horizSpeed > runSpeed * 0.72) state.animState = "Run";
    else if (horizSpeed > 0.28) state.animState = "Walk";
    else state.animState = "Idle";

    return state;
  }

  raycastWalkableTarget(raycaster: THREE.Raycaster, include?: (name:string)=>boolean): THREE.Vector3 | null {
    let bestPoint: THREE.Vector3 | null = null;
    let bestDist = Infinity;

    for (const list of [this.ramps, this.floors]) {
      for (let i = 0; i < list.length; i++) {
        const obb = list[i];
        if(include && !include(obb.name))continue;
        this.l0.copy(raycaster.ray.origin).applyMatrix4(obb.invMatrixWorld);
        this.l1
          .copy(raycaster.ray.origin)
          .add(raycaster.ray.direction)
          .applyMatrix4(obb.invMatrixWorld);
        this.dir.subVectors(this.l1, this.l0).normalize();
        this.ray.set(this.l0, this.dir);
        if (this.ray.intersectBox(obb.localBox, this.hit)) {
          this.hit.applyMatrix4(obb.matrixWorld);
          const dist = this.hit.distanceTo(raycaster.ray.origin);
          if (dist < bestDist) {
            bestDist = dist;
            bestPoint = this.hit.clone();
          }
        }
      }
    }
    return bestPoint;
  }
}

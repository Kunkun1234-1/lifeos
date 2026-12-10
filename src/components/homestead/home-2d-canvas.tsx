"use client";

// 2D Painted Homestead Renderer.
// World logic (colliders, walkRoute, stepCharacter) runs purely on lightweight
// exported JSON — zero GLB models are loaded at runtime.
// Supports:
//   - Floating island exterior (painted tiles + depth-sorted sprites + waterfall + clouds)
//   - Seamless 1F & 2F Loft painted interior cutaways + 2D Build Mode
//   - Full HUD / ZoneDrawer / Companion / Corgi / Emote / Day-Night lighting parity

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RotateCw, Trash2, X } from "lucide-react";
import { useThemeStore } from "@/stores/theme";
import type { BoyExpression, DogActionState, HomePlacementDTO, HomeRotation, HomeZoneId } from "@lifeos/contracts";
import { getHomeItemDef, validatePlacementCandidate } from "@lifeos/domain";
import {
  cameraDir,
  depthOf,
  screenRight,
  screenUp,
  PX_PER_M_TERRAIN,
} from "./iso";
import {
  getBoyActivitySpriteId,
  getShadowTexture,
  getSpriteGeometry,
  getSpriteMaterial,
  getSpriteTexture,
  getStreakTexture,
  getWarmGlowTexture,
  spriteQuat,
  type ManifestEntry,
  type SpriteManifest,
} from "./sprite-catalog";
import { Interior2DStage, type SelectedScreenOverlayInfo } from "./interior-2d-stage";
import { IslandPhysicsWorld } from "./island-physics";
import type { ColliderKind } from "./island-physics";
import {
  S,
  doorwayDestination,
  doorwayX,
  homeSpawn,
  insideCottage,
  loft,
  onLoft,
  planPosition,
  routeToZone,
  site,
  walkRoute,
  zoneApproach,
} from "./homestead-layout";
import {
  getEffectiveTimeOfDayLighting,
  type TimeOfDayLighting,
} from "./time-lighting";
import {
  type IslandTeleportKey,
  type NearbyPrompt,
  useHome3DStore,
} from "@/stores/home-3d";

const DEBUG = process.env.NODE_ENV !== "production";

export interface Home2DCanvasProps {
  placements: HomePlacementDTO[];
  onUpdatePlacements: (nextPlacements: HomePlacementDTO[]) => Promise<void> | void;
  isDemo?: boolean;
}

interface LayoutSprite {
  sprite: string;
  pos: [number, number, number];
  /** desired world size in meters [width, height]; fences stretch widthwise */
  wh?: [number, number];
  mirror: boolean;
  sort: [number, number, number];
  src?: string;
}

interface ColliderJson {
  name: string;
  kind: ColliderKind;
  min: [number, number, number];
  max: [number, number, number];
  matrixWorld: number[];
}

interface TilesJson {
  ppm: number;
  tilePx: number;
  overlap: number;
  grid: { cols: number; rows: number };
  center: [number, number, number];
  extentScreen: [number, number, number, number];
  tiles: { i: number; j: number; cx: number; cy: number; cz: number }[];
  waterfallRegion: { rect: [number, number, number, number]; depth: number } | null;
}

interface SpriteInstance {
  entry: ManifestEntry;
  pos: THREE.Vector3;
  scale: number;
  /** horizontal stretch multiplier (fences); defaults to scale */
  sx: number;
  mirror: boolean;
  sortOffset: THREE.Vector3;
  /** clouds drift slowly along screen-right */
  cloud: boolean;
  phase: number;
  /** interactive landmark tag if clickable */
  clickAction?: "enter-cottage" | "courtyard_stroll" | "courtyard_workout";
  /** warm lamp glow at dusk/night */
  glowKind?: "lamp" | "cottage";
}

interface LoadedWorld {
  physics: IslandPhysicsWorld;
  sprites: SpriteInstance[];
  tiles: { entry: ManifestEntry; center: THREE.Vector3 }[];
  tilesJson: TilesJson;
  extent: [number, number, number, number];
  extentCenter: THREE.Vector3;
}

const WALK_T = [0, 0.25, 0.5, 0.75];
const FWD = new THREE.Vector2(Math.SQRT1_2, -Math.SQRT1_2);
const RGT = new THREE.Vector2(Math.SQRT1_2, Math.SQRT1_2);
const _p = new THREE.Vector3();
const OCC_N = 16;

const OUTDOOR_SHIBA_POS = new THREE.Vector3(...planPosition(-2.25, 2.4, 1.05));
const DOOR_ANCHOR = { x: -0.7 * S, y: 2.4, z: 0.35 * S, radius: 1.55 } as const;
const TELESCOPE_ANCHOR = { x: site.lookout[0], z: site.lookout[2], radius: 1.8 } as const;
const LAWN_WORKOUT_ANCHOR = {
  x: zoneApproach("courtyard_workout").x,
  z: zoneApproach("courtyard_workout").z,
  radius: 1.85,
} as const;
const TELEPORT_POINTS: Record<IslandTeleportKey, THREE.Vector3> = {
  tier1: new THREE.Vector3().fromArray(site.lawn),
  tier2: new THREE.Vector3().fromArray(site.porch),
  tier3: new THREE.Vector3().fromArray(site.lookout),
};

const shadowGeo = new THREE.PlaneGeometry(0.68, 0.36);
const dogShadowGeo = new THREE.PlaneGeometry(0.52, 0.28);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function screenRectOf(
  e: ManifestEntry,
  pos: THREE.Vector3,
  sx: number,
  sy: number = Math.abs(sx),
): [number, number, number, number] {
  const b = e.bbox ?? [0, 0, e.w, e.h];
  const sxm = pos.dot(screenRight);
  const sym = pos.dot(screenUp);
  const lx0 = ((b[0] - e.anchor[0]) / e.ppm) * sx;
  const lx1 = ((b[2] - e.anchor[0]) / e.ppm) * sx;
  const ly0 = ((e.anchor[1] - b[3]) / e.ppm) * sy;
  const ly1 = ((e.anchor[1] - b[1]) / e.ppm) * sy;
  return [
    sxm + Math.min(lx0, lx1),
    sym + ly0,
    sxm + Math.max(lx0, lx1),
    sym + ly1,
  ];
}

function rectOverlap(a: number[], b: number[]): number {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return w * h;
}

function opaqueCoverage(inst: SpriteInstance, boyRect: number[]): number {
  const e = inst.entry;
  const boyArea = (boyRect[2] - boyRect[0]) * (boyRect[3] - boyRect[1]);
  if (boyArea <= 0) return 0;
  const sx = inst.mirror ? -inst.sx : inst.sx;
  const sy = inst.scale;
  const Sx = inst.pos.dot(screenRight);
  const Sy = inst.pos.dot(screenUp);
  if (!e.occ) {
    const r = screenRectOf(e, inst.pos, sx, sy);
    return rectOverlap(boyRect, r) / boyArea;
  }
  const cw = e.w / OCC_N;
  const chh = e.h / OCC_N;
  let covered = 0;
  for (let gy = 0; gy < OCC_N; gy++) {
    const ly0 = ((e.anchor[1] - (gy + 1) * chh) / e.ppm) * sy + Sy;
    const ly1 = ((e.anchor[1] - gy * chh) / e.ppm) * sy + Sy;
    for (let gx = 0; gx < OCC_N; gx++) {
      const a = e.occ[gy * OCC_N + gx];
      if (a < 40) continue;
      const lx0 = ((gx * cw - e.anchor[0]) / e.ppm) * sx + Sx;
      const lx1 = (((gx + 1) * cw - e.anchor[0]) / e.ppm) * sx + Sx;
      const cell = [Math.min(lx0, lx1), ly0, Math.max(lx0, lx1), ly1];
      covered += (a / 255) * rectOverlap(boyRect, cell);
    }
  }
  return covered / boyArea;
}

async function loadWorld(manifest: SpriteManifest): Promise<LoadedWorld> {
  const [colliders, layout, tilesJson] = (await Promise.all([
    fetch("/models/art2d/colliders.json").then((r) => r.json()),
    fetch("/models/art2d/exterior-layout.json").then((r) => r.json()),
    fetch("/models/art2d/tiles.json").then((r) => r.json()),
  ])) as [{ colliders: ColliderJson[] }, { sprites: LayoutSprite[] }, TilesJson];

  const physics = new IslandPhysicsWorld();
  physics.loadFromColliders(colliders.colliders);

  const sprites: SpriteInstance[] = [];
  let n = 0;
  for (const e of layout.sprites) {
    const entry = manifest[e.sprite];
    if (!entry) continue;
    const sprW = entry.w / entry.ppm;
    const sprH = entry.h / entry.ppm;
    // Scale proportionally by height; fences stretch horizontally to match run length
    let scale = e.wh ? e.wh[1] / sprH : 1;
    let sx = e.sprite === "fence-straight" && e.wh ? e.wh[0] / sprW : scale;
    // Adjust cottage scale so the clean unclipped roof sits snugly on its foundation
    if (e.sprite === "cottage") {
      scale *= 0.84;
      sx = scale;
    }
    const clickAction: SpriteInstance["clickAction"] =
      e.sprite === "cottage"
        ? "enter-cottage"
        : e.sprite === "observation-pavilion"
          ? "courtyard_stroll"
          : undefined;
    const glowKind: SpriteInstance["glowKind"] =
      e.sprite === "lamp-cube" ? "lamp" : e.sprite === "cottage" ? "cottage" : undefined;

    sprites.push({
      entry,
      pos: new THREE.Vector3(...e.pos),
      scale,
      sx,
      mirror: e.mirror,
      sortOffset: new THREE.Vector3(...e.sort),
      cloud: e.sprite === "cloud-a",
      phase: n++ * 1.618,
      clickAction,
      glowKind,
    });
  }

  // Add interactive painted yoga mat sprite on the lower lawn workout zone
  if (manifest["yoga-mat"]) {
    const ym = manifest["yoga-mat"];
    const ymPos = zoneApproach("courtyard_workout");
    sprites.push({
      entry: ym,
      pos: new THREE.Vector3(ymPos.x, ymPos.y + 0.03, ymPos.z),
      scale: 1.25 / (ym.w / ym.ppm),
      sx: 1.25 / (ym.w / ym.ppm),
      mirror: false,
      sortOffset: new THREE.Vector3(0, -10, 0),
      cloud: false,
      phase: n++ * 1.618,
      clickAction: "courtyard_workout",
    });
  }

  const tiles = tilesJson.tiles.map((t) => ({
    entry:
      manifest[`terrain-${t.i}-${t.j}`] ??
      ({
        id: `terrain-${t.i}-${t.j}`,
        file: `/models/art2d/terrain-${t.i}-${t.j}.webp`,
        w: tilesJson.tilePx,
        h: tilesJson.tilePx,
        anchor: [tilesJson.tilePx / 2, tilesJson.tilePx / 2],
        ppm: tilesJson.ppm,
      } as ManifestEntry),
    center: new THREE.Vector3(t.cx, t.cy, t.cz),
  }));

  const extent = [...tilesJson.extentScreen] as [number, number, number, number];
  const c0 = new THREE.Vector3(...tilesJson.center);
  const srC = c0.dot(screenRight);
  const suC = c0.dot(screenUp);
  for (const inst of sprites) {
    if (inst.cloud) continue;
    const r = screenRectOf(inst.entry, inst.pos, inst.mirror ? -inst.sx : inst.sx, inst.scale);
    extent[0] = Math.min(extent[0], r[0] - srC);
    extent[1] = Math.max(extent[1], r[2] - srC);
    extent[2] = Math.min(extent[2], r[1] - suC);
    extent[3] = Math.max(extent[3], r[3] - suC);
  }
  const M = 1.2;
  extent[0] -= M;
  extent[1] += M;
  extent[2] -= M;
  extent[3] += M + 1.8;
  const extentCenter = c0
    .clone()
    .addScaledVector(screenRight, (extent[0] + extent[1]) / 2)
    .addScaledVector(screenUp, (extent[2] + extent[3]) / 2);

  return { physics, sprites, tiles, tilesJson, extent, extentCenter };
}

function SpriteMesh({
  inst,
  nightGlow,
  meshRef,
  onLandmarkClick,
}: {
  inst: SpriteInstance;
  nightGlow: number;
  meshRef?: (m: THREE.Mesh | null) => void;
  onLandmarkClick?: (action: NonNullable<SpriteInstance["clickAction"]>) => void;
}) {
  const geo = useMemo(() => getSpriteGeometry(inst.entry), [inst.entry]);
  const mat = useMemo(() => getSpriteMaterial(inst.entry.file).clone(), [inst.entry.file]);
  useEffect(() => () => mat.dispose(), [mat]);

  const depth = inst.entry.id === "yoga-mat"
    ? -50000
    : depthOf(inst.pos.clone().add(inst.sortOffset));

  const clickable = Boolean(inst.clickAction && onLandmarkClick);

  return (
    <group>
      <mesh
        ref={meshRef}
        geometry={geo}
        material={mat}
        position={inst.pos}
        quaternion={spriteQuat}
        scale={[inst.mirror ? -inst.sx : inst.sx, inst.scale, 1]}
        renderOrder={depth}
        onPointerOver={
          clickable
            ? (e) => {
                e.stopPropagation();
                document.body.style.cursor = "pointer";
              }
            : undefined
        }
        onPointerOut={
          clickable
            ? () => {
                document.body.style.cursor = "auto";
              }
            : undefined
        }
        onClick={
          clickable
            ? (e) => {
                if (e.delta > 6) return;
                e.stopPropagation();
                onLandmarkClick!(inst.clickAction!);
              }
            : undefined
        }
      />
      {inst.glowKind === "lamp" && nightGlow > 0.15 && (
        <mesh
          position={[inst.pos.x, inst.pos.y + 0.42, inst.pos.z]}
          quaternion={spriteQuat}
          renderOrder={depth + 0.05}
        >
          <planeGeometry args={[1.6, 1.6]} />
          <meshBasicMaterial
            map={getWarmGlowTexture()}
            transparent
            opacity={Math.min(0.85, nightGlow * 0.78)}
            blending={THREE.AdditiveBlending}
            depthTest={false}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

function TerrainSprite({ entry, center }: { entry: ManifestEntry; center: THREE.Vector3 }) {
  const geo = useMemo(
    () => new THREE.PlaneGeometry(entry.w / entry.ppm, entry.h / entry.ppm),
    [entry],
  );
  return (
    <mesh geometry={geo} position={center} quaternion={spriteQuat} renderOrder={-1e6}>
      <meshBasicMaterial
        map={getSpriteTexture(entry.file)}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

function DynamicSprite({
  entry,
  mirror,
  meshRef,
  onClick,
}: {
  entry: ManifestEntry | null;
  mirror: boolean;
  meshRef: React.MutableRefObject<THREE.Mesh | null>;
  onClick?: () => void;
}) {
  const geo = entry ? getSpriteGeometry(entry) : null;
  const mat = entry ? getSpriteMaterial(entry.file) : null;
  if (!geo || !mat) return null;
  return (
    <mesh
      ref={meshRef}
      geometry={geo}
      material={mat}
      quaternion={spriteQuat}
      scale={[mirror ? -1 : 1, 1, 1]}
      onPointerOver={
        onClick
          ? (e) => {
              e.stopPropagation();
              document.body.style.cursor = "pointer";
            }
          : undefined
      }
      onPointerOut={
        onClick
          ? () => {
              document.body.style.cursor = "auto";
            }
          : undefined
      }
      onClick={
        onClick
          ? (e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
    />
  );
}

function CorgiSprite({
  world,
  boyPosRef,
  manifest,
  nightFactor,
  onPet,
}: {
  world: LoadedWorld;
  boyPosRef: React.MutableRefObject<THREE.Vector3>;
  manifest: SpriteManifest;
  nightFactor: number;
  onPet: () => void;
}) {
  const setDogActionState = useHome3DStore((s) => s.setDogActionState);
  const setShibaWorldPos = useHome3DStore((s) => s.setShibaWorldPos);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const shadowRef = useRef<THREE.Mesh | null>(null);
  const pos = useRef(OUTDOOR_SHIBA_POS.clone());
  const playTime = useRef(0);
  const holdUntil = useRef(0);
  const idleTime = useRef(0);
  const walkDist = useRef(0);
  const face = useRef<"fl" | "bl">("fl");
  const mirror = useRef(false);
  const synced = useRef<DogActionState>("rest");
  const lastCall = useRef(useHome3DStore.getState().callShibaSignal);
  const lastPet = useRef(useHome3DStore.getState().petShibaSignal);
  const [state, setState] = useState<{ entry: ManifestEntry | null; mirror: boolean }>({
    entry: manifest["corgi-idle"] ?? null,
    mirror: false,
  });

  useEffect(() => {
    setShibaWorldPos([OUTDOOR_SHIBA_POS.x, OUTDOOR_SHIBA_POS.y, OUTDOOR_SHIBA_POS.z]);
  }, [setShibaWorldPos]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const st = useHome3DStore.getState();
    if (st.callShibaSignal !== lastCall.current) {
      lastCall.current = st.callShibaSignal;
      playTime.current = 3.8;
    }
    if (st.petShibaSignal !== lastPet.current) {
      lastPet.current = st.petShibaSignal;
      playTime.current = 3.8;
    }
    const boy = boyPosRef.current;
    const dx = boy.x - OUTDOOR_SHIBA_POS.x;
    const dz = boy.z - OUTDOOR_SHIBA_POS.z;
    const dist = Math.hypot(dx, dz);
    const stride = playTime.current > 0 && dist > 0.8 ? 0.42 / Math.max(dist, 0.01) : 0;
    const tx = OUTDOOR_SHIBA_POS.x + dx * stride;
    const tz = OUTDOOR_SHIBA_POS.z + dz * stride;
    const held = performance.now() < holdUntil.current;
    const mx = tx - pos.current.x;
    const mz = tz - pos.current.z;
    const len = Math.hypot(mx, mz);
    const moving = !held && len > 0.045;
    const step = Math.min(1, (dt * 0.75) / Math.max(0.001, len));
    if (!held) {
      pos.current.x += mx * step;
      pos.current.z += mz * step;
    }
    if (moving) {
      const sx = mx * RGT.x + mz * RGT.y;
      const away = mx * FWD.x + mz * FWD.y;
      if (Math.abs(away) > 0.08) face.current = away > 0 ? "bl" : "fl";
      if (Math.abs(sx) > 0.08) mirror.current = sx > 0;
      walkDist.current += Math.hypot(mx * step, mz * step);
    }
    const sup = world.physics.sampleSupport(pos.current.x, pos.current.z, pos.current.y + 0.3, 0.5);
    if (sup) pos.current.y = sup.y;
    const playing = playTime.current > 0;
    idleTime.current = moving || playing ? 0 : idleTime.current + dt;
    const nap = nightFactor > 0.6 || st.companionMode === "nap";
    const clip: string = moving
      ? "walk"
      : playing
        ? playTime.current > 3.8 - 1.6
          ? "playball"
          : "wag"
        : nap
          ? "sleep"
          : idleTime.current > 18
            ? "liedown"
            : idleTime.current > 6
              ? "sit"
              : "idle";
    const dogAction: DogActionState =
      clip === "walk"
        ? "walk"
        : clip === "playball" || clip === "wag"
          ? "play"
          : clip === "sleep"
            ? "sleep"
            : clip === "liedown"
              ? "rest"
              : "wait";
    if (dogAction !== synced.current) {
      synced.current = dogAction;
      setDogActionState(dogAction);
    }
    if (playTime.current > 0) playTime.current -= dt;

    let entry: ManifestEntry | undefined;
    if (clip === "walk") {
      const f = WALK_T[Math.floor(((walkDist.current / 0.34) % 1) * 4) % 4];
      entry = manifest[`corgi-walk-${face.current}-${f}`] ?? manifest[`corgi-walk-${face.current}-0`];
    }
    entry ??= manifest[`corgi-${clip}`] ?? manifest["corgi-idle"];
    const mir = mirror.current;
    if (entry && (entry.id !== state.entry?.id || mir !== state.mirror)) {
      setState({ entry, mirror: mir });
    }
    const m = meshRef.current;
    if (m) {
      m.position.copy(pos.current);
      m.renderOrder = depthOf(pos.current) + 0.01;
    }
    const sh = shadowRef.current;
    if (sh) {
      sh.position.set(pos.current.x, pos.current.y + 0.015, pos.current.z);
      sh.renderOrder = depthOf(pos.current) - 0.4;
    }
  });

  const shadowMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: getShadowTexture(),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    [],
  );

  return (
    <group>
      <mesh ref={shadowRef} geometry={dogShadowGeo} material={shadowMat} quaternion={spriteQuat} />
      <DynamicSprite entry={state.entry} mirror={state.mirror} meshRef={meshRef} onClick={onPet} />
    </group>
  );
}

function EmoteSprite({
  boyPosRef,
  manifest,
}: {
  boyPosRef: React.MutableRefObject<THREE.Vector3>;
  manifest: SpriteManifest;
}) {
  const boyExpression = useHome3DStore((s) => s.boyExpression);
  const meshRef = useRef<THREE.Mesh | null>(null);
  useFrame(({ clock }) => {
    const m = meshRef.current;
    if (!m) return;
    m.position.copy(boyPosRef.current);
    m.position.y += 2.35 + Math.sin(clock.elapsedTime * 2.2) * 0.05;
    m.renderOrder = depthOf(boyPosRef.current) + 0.8;
  });
  const entry = boyExpression === "default" ? null : (manifest[`emote-${boyExpression}`] ?? null);
  return <DynamicSprite entry={entry} mirror={false} meshRef={meshRef} />;
}

function WaterfallShimmer({
  region,
  isoCenter,
}: {
  region: NonNullable<TilesJson["waterfallRegion"]>;
  isoCenter: THREE.Vector3;
}) {
  const meshRef = useRef<THREE.Mesh | null>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: getStreakTexture(),
        alphaMap: getSpriteTexture("/models/art2d/waterfall-mask.webp"),
        transparent: true,
        opacity: 0.5,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  const { center, size } = useMemo(() => {
    const [x0, y0, x1, y1] = region.rect;
    const c = isoCenter
      .clone()
      .addScaledVector(screenRight, (x0 + x1) / 2)
      .addScaledVector(screenUp, (y0 + y1) / 2)
      .addScaledVector(cameraDir, region.depth);
    return { center: c, size: [x1 - x0, y1 - y0] as [number, number] };
  }, [region, isoCenter]);
  const geo = useMemo(() => new THREE.PlaneGeometry(size[0], size[1]), [size]);
  useFrame((_, dt) => {
    const t = mat.map;
    if (t) t.offset.y = (t.offset.y - dt * 0.55) % 1;
    if (meshRef.current) meshRef.current.renderOrder = region.depth + 0.02;
  });
  return <mesh ref={meshRef} geometry={geo} material={mat} position={center} quaternion={spriteQuat} />;
}

function ExteriorScene2D({
  world,
  manifest,
  lighting,
  boyPosRef,
}: {
  world: LoadedWorld;
  manifest: SpriteManifest;
  lighting: TimeOfDayLighting;
  boyPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const { camera } = useThree();
  const spriteMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const character = useMemo(
    () => world.physics.createCharacterState(boyPosRef.current.clone()),
    [world, boyPosRef],
  );
  const keys = useRef(new Set<string>());
  const waypoints = useRef<THREE.Vector3[]>([]);
  const target = useRef<THREE.Vector3 | null>(null);
  const arrivalZone = useRef<HomeZoneId | null>(null);
  const walkDist = useRef(0);
  const face = useRef<"fl" | "bl">("fl");
  const mirrorRef = useRef(false);
  const meshRef = useRef<THREE.Mesh>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const markerRef = useRef<THREE.Mesh>(null);
  const [mat, setMat] = useState<THREE.MeshBasicMaterial | null>(null);
  const [geo, setGeo] = useState<THREE.PlaneGeometry | null>(null);
  const lastEntry = useRef<string>("");
  const lastMirror = useRef(false);
  const lastSyncedPos = useRef(boyPosRef.current.clone());
  const lastPromptKey = useRef("");
  const lastTeleportSeq = useRef(useHome3DStore.getState().islandTeleportSignal?.seq ?? 0);
  const lastReactionSeq = useRef(useHome3DStore.getState().boyReactionSignal?.seq ?? 0);
  const reactionState = useRef<{ expression: BoyExpression; timeLeft: number }>({
    expression: "default",
    timeLeft: 0,
  });

  const setBoyWorldPos = useHome3DStore((s) => s.setBoyWorldPos);
  const setBoyAnimState = useHome3DStore((s) => s.setBoyAnimState);
  const setBoyExpression = useHome3DStore((s) => s.setBoyExpression);
  const setNearbyPrompt = useHome3DStore((s) => s.setNearbyPrompt);
  const triggerBoyReaction = useHome3DStore((s) => s.triggerBoyReaction);
  const triggerPetShiba = useHome3DStore((s) => s.triggerPetShiba);
  const markMoved = useHome3DStore((s) => s.markMoved);
  const closeZone = useHome3DStore((s) => s.closeZone);
  const pendingNavZone = useHome3DStore((s) => s.pendingNavZone);
  const islandTeleportSignal = useHome3DStore((s) => s.islandTeleportSignal);

  const queueWalk = useCallback(
    (hit: THREE.Vector3) => {
      arrivalZone.current = null;
      waypoints.current = walkRoute(character.position, hit).map(
        ([x, z]) => new THREE.Vector3(x, hit.y, z),
      );
      target.current = waypoints.current.shift() ?? null;
      if (markerRef.current) {
        markerRef.current.position.set(hit.x, hit.y + 0.04, hit.z);
        markerRef.current.visible = true;
      }
    },
    [character],
  );

  // Sync HUD groundClickTarget (e.g. "进入小屋" button)
  useEffect(
    () =>
      useHome3DStore.subscribe((next, prev) => {
        const dest = next.groundClickTarget;
        if (dest && dest !== prev.groundClickTarget && !next.buildMode) {
          if (insideCottage(dest.x, dest.z)) {
            const insidePt: [number, number, number] = [dest.x, dest.y ?? loft.ground, dest.z];
            boyPosRef.current.set(...insidePt);
            setBoyWorldPos(insidePt);
            markMoved();
            return;
          }
          queueWalk(new THREE.Vector3(dest.x, dest.y ?? loft.ground, dest.z));
          markMoved();
        }
      }),
    [queueWalk, markMoved, boyPosRef, setBoyWorldPos],
  );

  // Sync pendingNavZone (e.g. clicking a zone shortcut or companion mode)
  useEffect(() => {
    if (!pendingNavZone) return;
    const p = zoneApproach(pendingNavZone);
    waypoints.current = routeToZone(character.position, pendingNavZone).map(
      ([x, z]) => new THREE.Vector3(x, p.y, z),
    );
    arrivalZone.current = pendingNavZone;
    target.current = waypoints.current.shift() ?? null;
    useHome3DStore.getState().clearPendingNavZone();
  }, [pendingNavZone, character]);

  // Sync teleport signals
  useEffect(() => {
    if (!islandTeleportSignal || islandTeleportSignal.seq === lastTeleportSeq.current) return;
    lastTeleportSeq.current = islandTeleportSignal.seq;
    const dest = TELEPORT_POINTS[islandTeleportSignal.target];
    character.position.copy(dest);
    character.lastSafePosition.copy(dest);
    character.velocity.set(0, 0, 0);
    waypoints.current = [];
    target.current = null;
    if (markerRef.current) markerRef.current.visible = false;
    boyPosRef.current.copy(dest);
    setBoyWorldPos([dest.x, dest.y, dest.z]);
  }, [islandTeleportSignal, character, boyPosRef, setBoyWorldPos]);

  // Keyboard bindings (WASD, Arrows, Shift, E)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        e.preventDefault();
      }
      keys.current.add(e.code);
      if (e.code === "KeyE" && !e.repeat) {
        const store = useHome3DStore.getState();
        if (!store.buildMode && !store.activeZone && store.nearbyPrompt) {
          store.triggerInteract();
        }
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const handleLandmarkClick = useCallback(
    (action: NonNullable<SpriteInstance["clickAction"]>) => {
      const store = useHome3DStore.getState();
      if (store.buildMode) return;
      if (action === "enter-cottage") {
        store.triggerGroundClick(doorwayX, doorwayDestination(false));
      } else {
        store.navigateToZone(action);
      }
    },
    [],
  );

  const handlePetCorgi = useCallback(() => {
    triggerPetShiba();
    triggerBoyReaction("happy", 3.0);
  }, [triggerPetShiba, triggerBoyReaction]);

  // Tap/click-to-walk on exterior island (ignores multi-touch pinch & drag gestures)
  const tapStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    cancelled: boolean;
  } | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const lastMultiTouchAtRef = useRef(0);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const canvas = (e.target as HTMLElement | null)?.closest("canvas");
      if (!canvas) return;
      activePointersRef.current.add(e.pointerId);
      if (activePointersRef.current.size >= 2) {
        lastMultiTouchAtRef.current = performance.now();
        if (tapStateRef.current) tapStateRef.current.cancelled = true;
        return;
      }
      tapStateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        cancelled: false,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      const tap = tapStateRef.current;
      if (!tap || tap.pointerId !== e.pointerId || tap.cancelled) return;
      if (Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY) > 12) {
        tap.cancelled = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointersRef.current.delete(e.pointerId);
      const tap = tapStateRef.current;
      if (!tap || tap.pointerId !== e.pointerId) return;
      tapStateRef.current = null;
      if (tap.cancelled || activePointersRef.current.size > 0) return;
      if (performance.now() - lastMultiTouchAtRef.current < 280) return;

      const canvas = (e.target as HTMLElement | null)?.closest("canvas");
      if (!canvas) return;
      const store = useHome3DStore.getState();
      if (store.buildMode) return;

      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const hit = world.physics.raycastWalkableTarget(
        ray,
        (name) => !name.startsWith("COL_Floor_Loft_") || character.position.y > loft.ground + 1.1,
      );
      if (hit) {
        if (store.activeZone) closeZone();
        queueWalk(hit);
        markMoved();
        window.dispatchEvent(new CustomEvent("homestead:reset-exterior-pan"));
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointersRef.current.delete(e.pointerId);
      if (tapStateRef.current?.pointerId === e.pointerId) {
        tapStateRef.current = null;
      }
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [camera, world, character, closeZone, queueWalk, markMoved]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const store = useHome3DStore.getState();
    const st = character;

    // Input: WASD + Arrows + mobile joystick
    let inF = store.joystickVector.y;
    let inR = store.joystickVector.x;
    const k = keys.current;
    if (k.has("KeyW") || k.has("ArrowUp")) inF += 1;
    if (k.has("KeyS") || k.has("ArrowDown")) inF -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) inR += 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) inR -= 1;

    let mx = 0;
    let mz = 0;
    const hasManual = Math.hypot(inF, inR) > 0.12;
    if (hasManual) {
      mx = FWD.x * inF + RGT.x * inR;
      mz = FWD.y * inF + RGT.y * inR;
      waypoints.current = [];
      target.current = null;
      arrivalZone.current = null;
      if (markerRef.current) markerRef.current.visible = false;
      if (store.activeZone) closeZone();
      markMoved();
    } else if (target.current) {
      let t: THREE.Vector3 | null = target.current;
      while (t && Math.hypot(t.x - st.position.x, t.z - st.position.z) < 0.18) {
        t = waypoints.current.shift() ?? null;
        target.current = t;
      }
      if (t) {
        const dx = t.x - st.position.x;
        const dz = t.z - st.position.z;
        const d = Math.hypot(dx, dz) || 1;
        mx = dx / d;
        mz = dz / d;
      } else {
        if (markerRef.current) markerRef.current.visible = false;
        const zone = arrivalZone.current;
        arrivalZone.current = null;
        if (zone && store.companionMode !== "nap" && store.companionMode !== "stroll") {
          store.openZone(zone);
        }
      }
    }

    const px = st.position.x;
    const pz = st.position.z;
    const finalTarget = waypoints.current[waypoints.current.length - 1] ?? target.current;
    const distToFinal = finalTarget
      ? Math.hypot(finalTarget.x - st.position.x, finalTarget.z - st.position.z)
      : 0;
    const running = k.has("ShiftLeft") || k.has("ShiftRight") || distToFinal > 2.6;
    world.physics.stepCharacter(
      st,
      mx,
      mz,
      { run: running, walkSpeed: 1.36, runSpeed: 2.7 },
      dt,
    );
    walkDist.current += Math.hypot(st.position.x - px, st.position.z - pz);

    const speed = Math.hypot(st.velocity.x, st.velocity.z);
    const moving = speed > 0.28;
    if (moving) {
      const sx = st.velocity.x * RGT.x + st.velocity.z * RGT.y;
      const away = st.velocity.x * FWD.x + st.velocity.z * FWD.y;
      // Positive away = walking UP / into screen => back-left (bl); negative = toward camera => front-left (fl)
      if (Math.abs(away) > 0.14) face.current = away > 0 ? "bl" : "fl";
      if (Math.abs(sx) > 0.14) mirrorRef.current = sx > 0;
    }

    // Choose character sprite (walk, outdoor workout pose, or idle)
    const stride = running ? 0.56 : 0.78;
    const walkPhase = (walkDist.current / stride) % 1;
    let entry: ManifestEntry | undefined;
    if (moving) {
      const f = WALK_T[Math.floor(walkPhase * 4) % 4];
      entry = manifest[`boy-walk-${face.current}-${f}`] ?? manifest[`boy-walk-${face.current}-0`];
      if (store.boyAnimState !== "Walk") setBoyAnimState("Walk");
    } else if (store.activeZone === "courtyard_workout") {
      const actId = getBoyActivitySpriteId("Workout");
      entry = (actId ? manifest[actId] : undefined) ?? manifest["boy-idle-fl"];
      if (store.boyAnimState !== "Workout") setBoyAnimState("Workout");
    } else {
      entry = manifest[`boy-idle-${face.current}`] ?? manifest["boy-idle-fl"];
      if (store.boyAnimState !== "Idle") setBoyAnimState("Idle");
    }

    if (entry && (entry.id !== lastEntry.current || mirrorRef.current !== lastMirror.current)) {
      lastEntry.current = entry.id;
      lastMirror.current = mirrorRef.current;
      setGeo(getSpriteGeometry(entry));
      setMat(getSpriteMaterial(entry.file));
    }

    // Gentle procedural walk bounce (peaks on passing frames) + subtle idle breathing
    const bob = moving ? Math.abs(Math.sin(walkPhase * Math.PI * 2)) * (running ? 0.08 : 0.048) : 0;
    const breathe = moving ? 1 : 1 + Math.sin(clock.elapsedTime * 2.4) * 0.012;
    const m = meshRef.current;
    if (m) {
      m.position.set(st.position.x, st.position.y + bob, st.position.z);
      m.renderOrder = depthOf(st.position);
      m.scale.set(mirrorRef.current ? -1 : 1, breathe, 1);
    }
    boyPosRef.current.copy(st.position);
    if (lastSyncedPos.current.distanceToSquared(st.position) > 4e-4) {
      lastSyncedPos.current.copy(st.position);
      setBoyWorldPos([st.position.x, st.position.y, st.position.z]);
    }

    const sh = shadowRef.current;
    if (sh) {
      sh.position.set(st.position.x, st.position.y + 0.02, st.position.z);
      sh.renderOrder = depthOf(st.position) - 0.4;
      const shScale = Math.max(0.75, 1 - bob * 1.6);
      sh.scale.set(shScale, shScale, 1);
    }
    if (markerRef.current && markerRef.current.visible) {
      markerRef.current.rotation.z = clock.elapsedTime * 2.2;
      markerRef.current.scale.setScalar(0.92 + 0.12 * Math.sin(clock.elapsedTime * 5));
    }

    // Reaction expression timer
    if (store.boyReactionSignal && store.boyReactionSignal.seq !== lastReactionSeq.current) {
      lastReactionSeq.current = store.boyReactionSignal.seq;
      reactionState.current = {
        expression: store.boyReactionSignal.expression,
        timeLeft: store.boyReactionSignal.durationSec,
      };
    }
    if (reactionState.current.timeLeft > 0) {
      reactionState.current.timeLeft = Math.max(0, reactionState.current.timeLeft - dt);
    }
    const targetExpr: BoyExpression =
      reactionState.current.timeLeft > 0
        ? reactionState.current.expression
        : running && moving
          ? "happy"
          : "default";
    if (store.boyExpression !== targetExpr) {
      setBoyExpression(targetExpr);
    }

    // Drifting sky clouds
    for (let i = 0; i < world.sprites.length; i++) {
      const inst = world.sprites[i];
      if (!inst.cloud) continue;
      const mesh = spriteMeshes.current[i];
      if (!mesh) continue;
      const off = ((performance.now() / 1000) * 0.14 + inst.phase) % 60;
      mesh.position.copy(inst.pos).addScaledVector(screenRight, off - 30);
      mesh.position.y += Math.sin((off / 60) * Math.PI * 2 + inst.phase) * 0.3;
      mesh.renderOrder = -1e6 - 1;
    }

    // Occlusion fade when boy walks behind trees/cottage/pavilion
    if (geo && entry) {
      const boyRect = screenRectOf(entry, st.position, mirrorRef.current ? -1 : 1, 1);
      const boyDepth = depthOf(st.position);
      for (let i = 0; i < world.sprites.length; i++) {
        const mesh = spriteMeshes.current[i];
        if (!mesh) continue;
        const inst = world.sprites[i];
        if (inst.cloud || inst.entry.id === "yoga-mat") continue;
        if (depthOf(_p.copy(inst.pos).add(inst.sortOffset)) <= boyDepth) continue;
        const cov = opaqueCoverage(inst, boyRect);
        const opTarget = cov > 0.15 ? 0.45 : 1;
        const mt = mesh.material as THREE.MeshBasicMaterial;
        mt.opacity = THREE.MathUtils.damp(mt.opacity, opTarget, 7, dt);
      }
    }

    // Proximity prompts
    if (!store.buildMode && !store.activeZone) {
      let bestPrompt: NearbyPrompt | null = null;
      let bestDist = Infinity;

      if (Math.abs(st.position.y - DOOR_ANCHOR.y) < 0.7) {
        const dDoor = Math.hypot(st.position.x - DOOR_ANCHOR.x, st.position.z - DOOR_ANCHOR.z);
        if (dDoor < DOOR_ANCHOR.radius && dDoor < bestDist) {
          bestDist = dDoor;
          bestPrompt = { label: "走进小屋", isEnterHouse: true };
        }
        const dShiba = Math.hypot(
          st.position.x - OUTDOOR_SHIBA_POS.x,
          st.position.z - OUTDOOR_SHIBA_POS.z,
        );
        if (dShiba < 1.35 && dShiba < bestDist) {
          bestDist = dShiba;
          bestPrompt = { label: "陪小柯基玩耍", isShiba: true };
        }
      }
      if (st.position.y > 3.0) {
        const dTel = Math.hypot(
          st.position.x - TELESCOPE_ANCHOR.x,
          st.position.z - TELESCOPE_ANCHOR.z,
        );
        if (dTel < TELESCOPE_ANCHOR.radius && dTel < bestDist) {
          bestDist = dTel;
          bestPrompt = { label: "远眺云海 · 人生目标与漫步", zoneId: "courtyard_stroll" };
        }
      }
      if (st.position.y < 1.55) {
        const dLawn = Math.hypot(
          st.position.x - LAWN_WORKOUT_ANCHOR.x,
          st.position.z - LAWN_WORKOUT_ANCHOR.z,
        );
        if (dLawn < LAWN_WORKOUT_ANCHOR.radius && dLawn < bestDist) {
          bestDist = dLawn;
          bestPrompt = { label: "溪畔呼吸 · 日常习惯打卡", zoneId: "courtyard_workout" };
        }
      }

      const key = bestPrompt ? `${bestPrompt.zoneId ?? ""}:${bestPrompt.label}` : "";
      if (key !== lastPromptKey.current) {
        lastPromptKey.current = key;
        setNearbyPrompt(bestPrompt);
      }
    }

    if (DEBUG) (window as unknown as { __boy2d?: THREE.Vector3 }).__boy2d = st.position;
  });

  const shadowMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: getShadowTexture(),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    [],
  );

  return (
    <group>
      {world.tiles.map((t, i) => (
        <TerrainSprite key={i} entry={t.entry} center={t.center} />
      ))}
      {world.sprites.map((s, i) => (
        <SpriteMesh
          key={i}
          inst={s}
          nightGlow={lighting.nightGlowIntensity}
          meshRef={(m) => {
            spriteMeshes.current[i] = m;
          }}
          onLandmarkClick={handleLandmarkClick}
        />
      ))}
      {world.tilesJson.waterfallRegion && (
        <WaterfallShimmer
          region={world.tilesJson.waterfallRegion}
          isoCenter={new THREE.Vector3(...world.tilesJson.center)}
        />
      )}
      <mesh ref={markerRef} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={-40000}>
        <ringGeometry args={[0.18, 0.28, 24]} />
        <meshBasicMaterial color="#ffd15c" side={THREE.DoubleSide} transparent opacity={0.9} depthTest={false} />
      </mesh>
      <mesh ref={shadowRef} geometry={shadowGeo} material={shadowMat} quaternion={spriteQuat} />
      {geo && mat && (
        <mesh ref={meshRef} geometry={geo} material={mat} quaternion={spriteQuat} />
      )}
      <CorgiSprite
        world={world}
        boyPosRef={boyPosRef}
        manifest={manifest}
        nightFactor={lighting.nightFactor}
        onPet={handlePetCorgi}
      />
      <EmoteSprite boyPosRef={boyPosRef} manifest={manifest} />
    </group>
  );
}

function ExteriorIsoRig({
  world,
  boyPosRef,
}: {
  world: LoadedWorld;
  boyPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const { camera, size, gl } = useThree();
  const isNarrow = size.width < 640;
  const defaultFollowPpm = isNarrow ? 44 : 56;
  const ppm = useRef(defaultFollowPpm);
  const cam = camera as THREE.OrthographicCamera;
  const islandSubView = useHome3DStore((s) => s.islandSubView);
  const cameraMode = useHome3DStore((s) => s.cameraMode);
  const forceOverview =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("view") === "overview";
  const overview = forceOverview || cameraMode !== "island" || islandSubView === "ortho";
  const target = useRef(boyPosRef.current.clone());
  const panOffset = useRef({ sx: 0, sy: 0 });
  const isPinching = useRef(false);
  const ext = world.extent;
  const center = world.extentCenter;

  useEffect(() => {
    cam.near = 0.1;
    cam.far = 2000;
    cam.left = -size.width / 2;
    cam.right = size.width / 2;
    cam.top = size.height / 2;
    cam.bottom = -size.height / 2;
    cam.updateProjectionMatrix();
  }, [cam, size]);

  const fit = Math.min(size.width / (ext[1] - ext[0]), size.height / (ext[3] - ext[2])) * 0.96;
  const maxPpm = PX_PER_M_TERRAIN * 1.35;
  const minPpm = Math.min(fit * 0.85, 18);
  const userPpm = useRef(defaultFollowPpm);

  // Sync baseline zoom and clear pan offset whenever user switches between Follow and Overview
  useEffect(() => {
    userPpm.current = overview ? Math.min(fit, maxPpm) : defaultFollowPpm;
    panOffset.current = { sx: 0, sy: 0 };
  }, [overview, fit, maxPpm, defaultFollowPpm]);

  useEffect(() => {
    const onResetPan = () => {
      panOffset.current = { sx: 0, sy: 0 };
    };
    window.addEventListener("homestead:reset-exterior-pan", onResetPan);
    return () => window.removeEventListener("homestead:reset-exterior-pan", onResetPan);
  }, []);

  useFrame((_, dt) => {
    const baseTarget = overview ? center : boyPosRef.current;
    const desired = baseTarget
      .clone()
      .addScaledVector(screenRight, panOffset.current.sx)
      .addScaledVector(screenUp, panOffset.current.sy);

    const followRate = isPinching.current ? 18 : overview ? 4 : 5;
    target.current.lerp(desired, 1 - Math.exp(-followRate * dt));

    const v = new THREE.Vector3().subVectors(target.current, center);
    const sx = THREE.MathUtils.clamp(v.dot(screenRight), ext[0], ext[1]);
    const sy = THREE.MathUtils.clamp(v.dot(screenUp), ext[2], ext[3]);
    target.current.copy(center).addScaledVector(screenRight, sx).addScaledVector(screenUp, sy);

    const zoomRate = isPinching.current ? 20 : 5;
    ppm.current = THREE.MathUtils.damp(ppm.current, userPpm.current, zoomRate, dt);
    cam.zoom = ppm.current;
    cam.position.copy(target.current).addScaledVector(cameraDir, 300);
    cam.lookAt(target.current);
    cam.updateProjectionMatrix();
  });

  // Mouse wheel zoom + two-finger touch pinch-to-zoom & pan
  useEffect(() => {
    const dom = gl.domElement;

    const onWheel = (e: WheelEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && !targetEl.closest("canvas")) return;
      userPpm.current = THREE.MathUtils.clamp(
        userPpm.current * (e.deltaY > 0 ? 0.92 : 1.09),
        minPpm,
        maxPpm,
      );
    };

    let pinchStartDist = 0;
    let pinchStartPpm = userPpm.current;
    let lastMidX = 0;
    let lastMidY = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        pinchStartPpm = userPpm.current;
        lastMidX = (t0.clientX + t1.clientX) / 2;
        lastMidY = (t0.clientY + t1.clientY) / 2;
        isPinching.current = true;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        if (pinchStartDist > 0 && dist > 0) {
          userPpm.current = THREE.MathUtils.clamp(
            pinchStartPpm * (dist / pinchStartDist),
            minPpm,
            maxPpm,
          );
        }
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const dx = midX - lastMidX;
        const dy = midY - lastMidY;
        lastMidX = midX;
        lastMidY = midY;
        const curZoom = Math.max(12, ppm.current);
        const maxPanX = (ext[1] - ext[0]) * 0.55;
        const maxPanY = (ext[3] - ext[2]) * 0.55;
        panOffset.current = {
          sx: THREE.MathUtils.clamp(panOffset.current.sx - dx / curZoom, -maxPanX, maxPanX),
          sy: THREE.MathUtils.clamp(panOffset.current.sy + dy / curZoom, -maxPanY, maxPanY),
        };
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        isPinching.current = false;
        pinchStartDist = 0;
      }
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    dom.addEventListener("touchstart", onTouchStart, { passive: false });
    dom.addEventListener("touchmove", onTouchMove, { passive: false });
    dom.addEventListener("touchend", onTouchEnd);
    dom.addEventListener("touchcancel", onTouchEnd);
    return () => {
      window.removeEventListener("wheel", onWheel);
      dom.removeEventListener("touchstart", onTouchStart);
      dom.removeEventListener("touchmove", onTouchMove);
      dom.removeEventListener("touchend", onTouchEnd);
      dom.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [gl.domElement, minPpm, maxPpm, ext]);

  return null;
}

class HomesteadErrorBoundary extends Component<
  { onFallbackDashboard: () => void; children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || "家园场景渲染遇到异常" };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Home2D] Canvas error:", error, info.componentStack);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#18120e] p-6 text-[#fef3c7]">
          <div className="w-full max-w-md border-2 border-[#140c07] bg-[#271b14] p-6 text-center shadow-[4px_4px_0_#140c07]">
            <h2 className="text-base font-bold">浮岛家园渲染遇到异常</h2>
            <p className="mt-2 text-xs text-[#e8d5b5]">{this.state.message}</p>
            <button
              type="button"
              onClick={this.props.onFallbackDashboard}
              className="mt-5 border-2 border-[#140c07] border-b-4 bg-[#e8a838] px-4 py-2 text-xs font-bold text-[#1d1209]"
            >
              切换至 2D 看板
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Home2DCanvas({
  placements,
  onUpdatePlacements,
}: Home2DCanvasProps) {
  const [manifest, setManifest] = useState<SpriteManifest | null>(null);
  const [world, setWorld] = useState<LoadedWorld | null>(null);
  const [selectedOverlay, setSelectedOverlay] = useState<SelectedScreenOverlayInfo | null>(null);

  const buildMode = useHome3DStore((s) => s.buildMode);
  const buildFloor = useHome3DStore((s) => s.buildFloor);
  const boyWorldPos = useHome3DStore((s) => s.boyWorldPos);
  const lightingPreview = useHome3DStore((s) => s.lightingPreview);
  const companionMode = useHome3DStore((s) => s.companionMode);
  const interactSignal = useHome3DStore((s) => s.interactSignal);
  const setBoyWorldPos = useHome3DStore((s) => s.setBoyWorldPos);
  const setViewMode = useHome3DStore((s) => s.setViewMode);
  const selectPlacement = useHome3DStore((s) => s.selectPlacement);
  const setPlacementFeedback = useHome3DStore((s) => s.setPlacementFeedback);
  const triggerPetShiba = useHome3DStore((s) => s.triggerPetShiba);
  const triggerBoyReaction = useHome3DStore((s) => s.triggerBoyReaction);

  const handleQuickRotate = useCallback(async () => {
    if (!selectedOverlay) return;
    const p = selectedOverlay.placement;
    const def = getHomeItemDef(p.itemKey);
    if (def?.surfaceType === "wall") return;
    const nextRot = ((p.rotation + 90) % 360) as HomeRotation;
    const cand = { ...p, rotation: nextRot };
    const val = validatePlacementCandidate(cand, placements, p.instanceId);
    if (!val.valid) {
      setPlacementFeedback(val.reason ?? "旋转后与其他家具冲突");
      return;
    }
    await onUpdatePlacements(placements.map((item) => (item.instanceId === p.instanceId ? cand : item)));
    setPlacementFeedback(null);
  }, [selectedOverlay, placements, onUpdatePlacements, setPlacementFeedback]);

  const handleQuickDelete = useCallback(async () => {
    if (!selectedOverlay) return;
    const p = selectedOverlay.placement;
    if (p.isCoreFurniture) {
      setPlacementFeedback("核心功能区家具不可删除，可直接拖动换位");
      return;
    }
    const next = placements.filter(
      (item) => item.instanceId !== p.instanceId && item.parentInstanceId !== p.instanceId,
    );
    await onUpdatePlacements(next);
    selectPlacement(null);
    setSelectedOverlay(null);
    setPlacementFeedback("已移除并放回家具仓库");
  }, [selectedOverlay, placements, onUpdatePlacements, selectPlacement, setPlacementFeedback]);

  const boyPosRef = useRef(new THREE.Vector3(...homeSpawn));
  const lastInteractSeq = useRef(interactSignal);

  const [lighting, setLighting] = useState<TimeOfDayLighting>(() =>
    getEffectiveTimeOfDayLighting(lightingPreview, new Date()),
  );

  useEffect(() => {
    const sync = () => setLighting(getEffectiveTimeOfDayLighting(lightingPreview, new Date()));
    sync();
    const timer = window.setInterval(sync, 30_000);
    return () => window.clearInterval(timer);
  }, [lightingPreview]);

  useEffect(() => {
    fetch("/models/art2d/manifest.json")
      .then((r) => r.json())
      .then(setManifest)
      .catch(() => setManifest({}));
  }, []);

  useEffect(() => {
    if (!manifest) return;
    let dead = false;
    loadWorld(manifest)
      .then((w) => {
        if (dead) return;
        if (DEBUG) {
          (window as unknown as { __home2d?: unknown }).__home2d = {
            sprites: w.sprites.length,
            tiles: w.tiles.length,
            keys: Object.keys(manifest).length,
          };
        }
        setWorld(w);
      })
      .catch((e) => console.error("[home2d]", e));
    return () => {
      dead = true;
    };
  }, [manifest]);

  // Determine whether we are currently displaying the interior cutaway room
  const indoors = insideCottage(boyWorldPos[0], boyWorldPos[2]);
  const upstairs = onLoft(boyWorldPos[0], boyWorldPos[1], boyWorldPos[2]);
  const showInterior = buildMode || indoors;
  const showLoft = buildMode ? buildFloor === "loft" : upstairs;

  // Handle HUD "走出小屋" / "上阁楼" / "下一楼" while inside Interior2DStage
  useEffect(
    () =>
      useHome3DStore.subscribe((next, prev) => {
        const dest = next.groundClickTarget;
        if (!dest || dest === prev.groundClickTarget || next.buildMode) return;
        const currentlyInside = insideCottage(next.boyWorldPos[0], next.boyWorldPos[2]);
        if (!currentlyInside) return;
        const destInside = insideCottage(dest.x, dest.z);
        if (!destInside) {
          // Exit back to porch on the outdoor island
          const porch = new THREE.Vector3(...homeSpawn);
          boyPosRef.current.copy(porch);
          setBoyWorldPos([porch.x, porch.y, porch.z]);
        } else if (typeof dest.y === "number") {
          // Move between 1F and Loft
          boyPosRef.current.set(dest.x, dest.y, dest.z);
          setBoyWorldPos([dest.x, dest.y, dest.z]);
        }
      }),
    [setBoyWorldPos],
  );

  // Handle [E] or HUD nearby interact button for both exterior & interior
  useEffect(() => {
    if (interactSignal === lastInteractSeq.current) return;
    lastInteractSeq.current = interactSignal;
    const store = useHome3DStore.getState();
    const prompt = store.nearbyPrompt;
    if (!prompt || store.buildMode) return;
    if (prompt.isEnterHouse) {
      const nowIn = insideCottage(store.boyWorldPos[0], store.boyWorldPos[2]);
      if (nowIn) {
        const porch = new THREE.Vector3(...homeSpawn);
        boyPosRef.current.copy(porch);
        setBoyWorldPos([porch.x, porch.y, porch.z]);
      } else {
        const insidePt: [number, number, number] = [doorwayX, loft.ground, doorwayDestination(false)];
        boyPosRef.current.set(...insidePt);
        setBoyWorldPos(insidePt);
      }
      return;
    }
    if (prompt.zoneId) {
      store.openZone(prompt.zoneId);
      return;
    }
    if (prompt.isShiba) {
      triggerPetShiba();
      triggerBoyReaction("happy", 3.0);
    }
  }, [interactSignal, setBoyWorldPos, triggerPetShiba, triggerBoyReaction]);

  // Atmospheric sky gradient & tint overlay for dawn / day / sunset / night / nap
  const hasWallpaper = useThemeStore(
    (s) => s.hydrated && s.config.wallpaper.kind !== "none" && !!s.config.wallpaper.src,
  );
  const napDim = companionMode === "nap" ? 0.35 : 0;
  const effectiveNight = Math.min(1, lighting.nightFactor + napDim);
  const skyBg = hasWallpaper
    ? "transparent"
    : showInterior
      ? effectiveNight > 0.55
        ? "radial-gradient(circle at 50% 35%, #26233d 0%, #151424 100%)"
        : "radial-gradient(circle at 50% 35%, #9ecbf2 0%, #6ba3d6 100%)"
      : `linear-gradient(${lighting.skyTopColor} 0%, ${lighting.skyMidColor} 55%, ${lighting.skyHorizonColor} 100%)`;

  const tintColor = hasWallpaper
    ? effectiveNight > 0.55
      ? `rgba(18, 28, 60, ${(effectiveNight - 0.45) * 0.28})`
      : "transparent"
    : effectiveNight > 0.55
      ? `rgba(22, 34, 74, ${(effectiveNight - 0.45) * 0.52})`
      : lighting.phase === "sunset"
        ? "rgba(255, 166, 92, 0.14)"
        : lighting.phase === "dawn"
          ? "rgba(255, 206, 166, 0.10)"
          : "transparent";

  return (
    <HomesteadErrorBoundary onFallbackDashboard={() => setViewMode("2d")}>
      <div
        className="relative h-full w-full touch-none select-none overflow-hidden"
        style={{ background: skyBg, transition: "background 0.8s ease" }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Twinkling night stars behind exterior floating island (only over default sky) */}
        {!hasWallpaper && !showInterior && effectiveNight > 0.4 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              opacity: Math.min(0.9, (effectiveNight - 0.35) * 1.4),
              backgroundImage:
                "radial-gradient(2px 2px at 12% 18%, #fff7d6 100%, transparent), radial-gradient(2px 2px at 28% 10%, #fff7d6 100%, transparent), radial-gradient(1.5px 1.5px at 45% 22%, #dbeafe 100%, transparent), radial-gradient(2px 2px at 67% 14%, #fff7d6 100%, transparent), radial-gradient(1.5px 1.5px at 82% 26%, #fff7d6 100%, transparent), radial-gradient(2px 2px at 91% 12%, #dbeafe 100%, transparent)",
            }}
          />
        )}

        <Canvas
          orthographic
          camera={{ position: [0, 0, 300], near: 0.1, far: 2000, zoom: 1 }}
          gl={{ alpha: true, antialias: true }}
        >
          {world && manifest && !showInterior && (
            <>
              <ExteriorScene2D
                world={world}
                manifest={manifest}
                lighting={lighting}
                boyPosRef={boyPosRef}
              />
              <ExteriorIsoRig world={world} boyPosRef={boyPosRef} />
            </>
          )}
          {manifest && showInterior && (
            <Interior2DStage
              manifest={manifest}
              placements={placements}
              onUpdatePlacements={onUpdatePlacements}
              isLoft={showLoft}
              nightGlow={Math.max(lighting.nightGlowIntensity, napDim)}
              boyPos={boyPosRef.current}
              onWalkIndoor={() => {}}
              onExitCottage={() => {
                const porch = new THREE.Vector3(...homeSpawn);
                boyPosRef.current.copy(porch);
                setBoyWorldPos([porch.x, porch.y, porch.z]);
              }}
              onSelectedOverlayChange={setSelectedOverlay}
            />
          )}
        </Canvas>

        {/* Direct on-canvas floating Rotate / Delete action pill above selected furniture in Build Mode */}
        {buildMode && selectedOverlay && !showLoft && (() => {
          const def = getHomeItemDef(selectedOverlay.placement.itemKey);
          const canRotate = def?.surfaceType !== "wall";
          const canDelete = !selectedOverlay.placement.isCoreFurniture;
          return (
            <div
              data-testid="canvas-floating-furniture-actions"
              style={{
                left: `clamp(110px, ${Math.round(selectedOverlay.screenX)}px, calc(100% - 110px))`,
                top: `clamp(calc(env(safe-area-inset-top, 0px) + 92px), ${Math.round(selectedOverlay.screenY - 14)}px, calc(100% - 260px))`,
              }}
              className="pointer-events-auto absolute z-30 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full border border-white/90 bg-[#fffaf0]/95 px-2 py-1 text-xs text-[#3a2617] shadow-[0_12px_28px_-6px_rgba(58,38,23,0.3)] backdrop-blur-xl"
            >
              <span className="max-w-[96px] truncate pl-1.5 pr-1 text-[11px] font-bold text-[#5b4129]">
                {def?.name ?? selectedOverlay.placement.itemKey}
              </span>
              {canRotate && (
                <button
                  type="button"
                  title="旋转 90° (快捷键 R)"
                  onClick={() => void handleQuickRotate()}
                  className="inline-flex items-center gap-1 rounded-full bg-[#f5e7cf] px-2.5 py-1 text-[11px] font-semibold text-[#4a321d] transition hover:bg-[#ecd7b4]"
                >
                  <RotateCw className="h-3 w-3" />
                  <span>旋转</span>
                </button>
              )}
              {canDelete ? (
                <button
                  type="button"
                  title="删除并放回仓库 (快捷键 Delete)"
                  onClick={() => void handleQuickDelete()}
                  className="inline-flex items-center gap-1 rounded-full bg-[#fde8e6] px-2.5 py-1 text-[11px] font-semibold text-[#c53d34] transition hover:bg-[#fbd1cd]"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>删除</span>
                </button>
              ) : (
                <span className="rounded-full bg-[#f3eadb] px-2 py-0.5 text-[10px] font-medium text-[#8a6d50]">
                  核心区
                </span>
              )}
              <button
                type="button"
                aria-label="取消选中"
                onClick={() => {
                  selectPlacement(null);
                  setSelectedOverlay(null);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full text-[#8a6d50] transition hover:bg-[#f2e4cc] hover:text-[#3a2617]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })()}

        {/* Subtle day/sunset/night color-grading overlay */}
        {tintColor !== "transparent" && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundColor: tintColor,
              mixBlendMode: effectiveNight > 0.55 ? "multiply" : "soft-light",
              transition: "background-color 0.8s ease",
            }}
          />
        )}
      </div>
    </HomesteadErrorBoundary>
  );
}

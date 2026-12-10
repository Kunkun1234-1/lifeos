"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { HomePlacementDTO, HomeRotation, HomeZoneId } from "@lifeos/contracts";
import {
  CELL_SIZE,
  GRID_COLS,
  GRID_ROWS,
  INDOOR_START_ROW,
  MAX_WALL_GRID_Y,
  getHomeItemDef,
  getRotatedFootprint,
  placementToWorldTransform,
  validatePlacementCandidate,
  WORLD_MIN_X,
  WORLD_MIN_Z,
} from "@lifeos/domain";
import { cameraDir, depthOf, screenRight, screenUp } from "./iso";
import {
  GLOWING_ITEM_KEYS,
  ITEM_KEY_TO_SPRITE,
  getBoyActivitySpriteId,
  getShadowTexture,
  getSpriteGeometry,
  getSpriteMaterial,
  getSpriteTexture,
  getWarmGlowTexture,
  spriteQuat,
  type ManifestEntry,
  type SpriteManifest,
} from "./sprite-catalog";
import { useHome3DStore } from "@/stores/home-3d";

/**
 * Interior 2D Cutaway Room (1F Ground Floor & 2F Attic Loft).
 *
 * Uses the expanded `@lifeos/domain` 22x22 indoor grid (11m x 11m),
 * centered at local (0, 0, 0), u in [-5.5, +5.5], v in [-5.5, +5.5].
 *
 * Build mode supports direct pointer drag-to-move on every placed item
 * (floor, surface, and wall), live green/red footprint previews, R-key
 * rotation, Delete/Backspace stowing, and reports the selected item's
 * screen-space anchor for an on-canvas floating Rotate / Delete pill.
 */

const INDOOR_ROWS = GRID_ROWS - INDOOR_START_ROW; // 22
const ROOM_SPAN_X = GRID_COLS * CELL_SIZE; // 11.0m
const ROOM_SPAN_Z = INDOOR_ROWS * CELL_SIZE; // 11.0m
const ROOM_HALF_X = ROOM_SPAN_X / 2; // 5.5m
const ROOM_HALF_Z = ROOM_SPAN_Z / 2; // 5.5m
const ROOM_CENTER_Z = WORLD_MIN_Z + (INDOOR_START_ROW + INDOOR_ROWS / 2) * CELL_SIZE;

const WALK_T = [0, 0.25, 0.5, 0.75];
const FWD = new THREE.Vector2(Math.SQRT1_2, -Math.SQRT1_2);
const RGT = new THREE.Vector2(Math.SQRT1_2, Math.SQRT1_2);
const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function toRoomLocal(wx: number, wy: number, wz: number): [number, number, number] {
  return [wx, wy, wz - ROOM_CENTER_Z];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function isIndoorPlacement(p: HomePlacementDTO): boolean {
  if (p.surfaceType === "surface" && p.parentInstanceId) return true;
  return p.gridZ >= INDOOR_START_ROW;
}

/** Balanced cozy sprite scale inside the spacious 22x22 (11m x 11m) room */
function computeFurnitureScale(entry: ManifestEntry, itemKey: string): number {
  const def = getHomeItemDef(itemKey);
  if (!def) return 1;
  const sprW = entry.w / entry.ppm;
  const sprH = entry.h / entry.ppm;
  if (def.walkable) {
    const isoW = (def.widthCells + def.depthCells) * CELL_SIZE * 0.76;
    return isoW / Math.max(0.1, sprW);
  }
  const footprintM = Math.max(def.widthCells, def.depthCells) * CELL_SIZE;
  const desiredH =
    def.surfaceType === "surface"
      ? Math.max(0.46, def.heightM * 1.48)
      : def.surfaceType === "wall"
        ? Math.max(0.88, def.heightM * 1.2)
        : Math.max(def.heightM * 1.12, footprintM * 0.66);
  return desiredH / Math.max(0.1, sprH);
}

function shouldMirrorForRotation(rotation: HomeRotation, surfaceType: string): boolean {
  if (surfaceType === "wall") {
    return rotation === 270;
  }
  return rotation === 90 || rotation === 180;
}

function FloorGridOverlay() {
  const lines = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i <= GRID_COLS; i++) {
      const x = -ROOM_HALF_X + i * CELL_SIZE;
      pts.push(x, 0.015, -ROOM_HALF_Z, x, 0.015, ROOM_HALF_Z);
    }
    for (let j = 0; j <= INDOOR_ROWS; j++) {
      const z = -ROOM_HALF_Z + j * CELL_SIZE;
      pts.push(-ROOM_HALF_X, 0.015, z, ROOM_HALF_X, 0.015, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  return (
    <lineSegments geometry={lines} renderOrder={-5000}>
      <lineBasicMaterial color="#ffe4a3" transparent opacity={0.34} depthTest={false} depthWrite={false} />
    </lineSegments>
  );
}

function FootprintPad({
  position,
  widthM,
  depthM,
  color,
  opacity = 0.42,
  renderOrder = -4000,
}: {
  position: [number, number, number];
  widthM: number;
  depthM: number;
  color: string;
  opacity?: number;
  renderOrder?: number;
}) {
  return (
    <mesh position={[position[0], position[1] + 0.02, position[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={renderOrder}>
      <planeGeometry args={[widthM, depthM]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthTest={false} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function buildCandidateForCell(
  itemKey: string,
  rotation: HomeRotation,
  cell: { gridX: number; gridZ: number },
  allPlacements: HomePlacementDTO[],
  indoorPlacements: HomePlacementDTO[],
  existingId?: string,
  grabOffset: { dx: number; dz: number } = { dx: 0, dz: 0 },
): HomePlacementDTO | null {
  const def = getHomeItemDef(itemKey);
  if (!def) return null;

  if (def.surfaceType === "surface") {
    const host = indoorPlacements.find((p) => {
      if (p.instanceId === existingId) return false;
      const hDef = getHomeItemDef(p.itemKey);
      if (!hDef?.supportedSurfaceHeightM) return false;
      const fp = getRotatedFootprint(hDef.widthCells, hDef.depthCells, p.rotation);
      return (
        cell.gridX >= p.gridX &&
        cell.gridX < p.gridX + fp.rotatedWidthCells &&
        cell.gridZ >= p.gridZ &&
        cell.gridZ < p.gridZ + fp.rotatedDepthCells
      );
    });
    if (!host) return null;
    const hDef = getHomeItemDef(host.itemKey)!;
    const fp = getRotatedFootprint(def.widthCells, def.depthCells, rotation);
    return {
      instanceId: existingId ?? `preview-${itemKey}`,
      itemKey,
      isCoreFurniture: def.isCoreFurniture,
      surfaceType: "surface",
      parentInstanceId: host.instanceId,
      gridX: clamp(cell.gridX - host.gridX, 0, Math.max(0, hDef.widthCells - fp.rotatedWidthCells)),
      gridY: 0,
      gridZ: clamp(cell.gridZ - host.gridZ, 0, Math.max(0, hDef.depthCells - fp.rotatedDepthCells)),
      rotation,
    };
  }

  if (def.surfaceType === "wall") {
    const distNorth = cell.gridZ - INDOOR_START_ROW;
    const distEast = GRID_COLS - 1 - cell.gridX;
    const distWest = cell.gridX;
    let wallRot: HomeRotation = 0;
    if (distEast < distNorth && distEast <= distWest) wallRot = 270;
    else if (distWest < distNorth && distWest < distEast) wallRot = 90;

    return {
      instanceId: existingId ?? `preview-${itemKey}`,
      itemKey,
      isCoreFurniture: def.isCoreFurniture,
      surfaceType: "wall",
      parentInstanceId: null,
      gridX:
        wallRot === 0
          ? clamp(cell.gridX, 0, GRID_COLS - def.widthCells)
          : wallRot === 90
            ? 0
            : GRID_COLS - 1,
      gridY: Math.min(MAX_WALL_GRID_Y - 1, 3),
      gridZ:
        wallRot === 0
          ? INDOOR_START_ROW
          : clamp(cell.gridZ, INDOOR_START_ROW, GRID_ROWS - def.widthCells),
      rotation: wallRot,
    };
  }

  const fp = getRotatedFootprint(def.widthCells, def.depthCells, rotation);
  return {
    instanceId: existingId ?? `preview-${itemKey}`,
    itemKey,
    isCoreFurniture: def.isCoreFurniture,
    surfaceType: "floor",
    parentInstanceId: null,
    gridX: clamp(cell.gridX - grabOffset.dx, 0, GRID_COLS - fp.rotatedWidthCells),
    gridY: 0,
    gridZ: clamp(cell.gridZ - grabOffset.dz, INDOOR_START_ROW, GRID_ROWS - fp.rotatedDepthCells),
    rotation,
  };
}

function FurnitureSpriteItem({
  placement,
  allPlacements,
  manifest,
  buildMode,
  isSelected,
  isHovered,
  isBeingDragged,
  nightGlow,
  onHover,
  onClick,
  onBuildPointerDown,
}: {
  placement: HomePlacementDTO;
  allPlacements: HomePlacementDTO[];
  manifest: SpriteManifest;
  buildMode: boolean;
  isSelected: boolean;
  isHovered: boolean;
  isBeingDragged: boolean;
  nightGlow: number;
  onHover: (id: string | null) => void;
  onClick: (placement: HomePlacementDTO) => void;
  onBuildPointerDown: (placement: HomePlacementDTO, e: ThreeEvent<PointerEvent>) => void;
}) {
  const spriteId = ITEM_KEY_TO_SPRITE[placement.itemKey];
  const entry = spriteId ? manifest[spriteId] : undefined;
  const def = getHomeItemDef(placement.itemKey);

  const tf = useMemo(() => placementToWorldTransform(placement, allPlacements), [placement, allPlacements]);
  const [lx, ly, lz] = useMemo(() => toRoomLocal(tf.position[0], tf.position[1], tf.position[2]), [tf.position]);

  const geo = useMemo(() => (entry ? getSpriteGeometry(entry) : null), [entry]);
  const mat = useMemo(() => {
    if (!entry) return null;
    return getSpriteMaterial(entry.file).clone();
  }, [entry]);

  useEffect(() => {
    return () => {
      mat?.dispose();
    };
  }, [mat]);

  if (!entry || !def || !geo || !mat || isBeingDragged) return null;

  const scale = computeFurnitureScale(entry, placement.itemKey);
  const mirror = entry.mirrorable !== false && shouldMirrorForRotation(placement.rotation, def.surfaceType);
  const { rotatedWidthCells: widthCells, rotatedDepthCells: depthCells } = getRotatedFootprint(
    def.widthCells,
    def.depthCells,
    placement.rotation,
  );
  const isInteractive = buildMode || Boolean(def.zoneId);

  if (isSelected) {
    mat.color.set("#ffe6a3");
  } else if (isHovered && isInteractive) {
    mat.color.set("#fff4cc");
  } else {
    mat.color.set("#ffffff");
  }

  const posVec = new THREE.Vector3(lx, ly, lz);
  const baseDepth = def.walkable
    ? -3000 + depthOf(posVec) * 0.1
    : def.surfaceType === "wall"
      ? -1200 + depthOf(posVec)
      : def.surfaceType === "surface"
        ? depthOf(posVec) + 0.65
        : depthOf(posVec);

  const showGlow = nightGlow > 0.15 && GLOWING_ITEM_KEYS.has(placement.itemKey);

  return (
    <group>
      {(isSelected || (isHovered && isInteractive)) && (
        <FootprintPad
          position={[lx, ly, lz]}
          widthM={widthCells * CELL_SIZE}
          depthM={depthCells * CELL_SIZE}
          color={isSelected ? "#f59e0b" : "#fde68a"}
          opacity={isSelected ? 0.44 : 0.24}
          renderOrder={-3500}
        />
      )}
      <mesh
        geometry={geo}
        material={mat}
        position={[lx, ly, lz]}
        quaternion={spriteQuat}
        scale={[mirror ? -scale : scale, scale, 1]}
        renderOrder={baseDepth}
        onPointerOver={(e) => {
          if (!isInteractive) return;
          e.stopPropagation();
          onHover(placement.instanceId);
          document.body.style.cursor = buildMode ? "grab" : "pointer";
        }}
        onPointerOut={(e) => {
          if (!isInteractive) return;
          e.stopPropagation();
          onHover(null);
          document.body.style.cursor = "auto";
        }}
        onPointerDown={(e) => {
          if (!buildMode || e.button !== 0) return;
          e.stopPropagation();
          onBuildPointerDown(placement, e);
        }}
        onClick={(e) => {
          if (buildMode || !isInteractive || e.delta > 6) return;
          e.stopPropagation();
          onClick(placement);
        }}
      />
      {showGlow && (
        <mesh
          position={[lx, ly + def.heightM * 0.65, lz]}
          quaternion={spriteQuat}
          renderOrder={baseDepth + 12}
        >
          <planeGeometry args={[1.85, 1.85]} />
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

export interface SelectedScreenOverlayInfo {
  placement: HomePlacementDTO;
  screenX: number;
  screenY: number;
  isDragging: boolean;
}

export interface Interior2DStageProps {
  manifest: SpriteManifest;
  placements: HomePlacementDTO[];
  onUpdatePlacements: (nextPlacements: HomePlacementDTO[]) => Promise<void> | void;
  isLoft: boolean;
  nightGlow: number;
  boyPos: THREE.Vector3;
  onWalkIndoor: (localX: number, localZ: number) => void;
  onExitCottage: () => void;
  onSelectedOverlayChange?: (info: SelectedScreenOverlayInfo | null) => void;
}

interface ActiveDragState {
  placement: HomePlacementDTO;
  rotation: HomeRotation;
  grabOffset: { dx: number; dz: number };
  startClient: { x: number; y: number };
  hasDragged: boolean;
  candidate: HomePlacementDTO | null;
  valid: boolean;
  reason?: string;
}

export function Interior2DStage({
  manifest,
  placements,
  onUpdatePlacements,
  isLoft,
  nightGlow,
  boyPos,
  onWalkIndoor,
  onExitCottage,
  onSelectedOverlayChange,
}: Interior2DStageProps) {
  const { camera, size, gl } = useThree();
  const buildMode = useHome3DStore((s) => s.buildMode);
  const selectedPlacementId = useHome3DStore((s) => s.selectedPlacementId);
  const selectPlacement = useHome3DStore((s) => s.selectPlacement);
  const movingPlacementId = useHome3DStore((s) => s.movingPlacementId);
  const placingItemKey = useHome3DStore((s) => s.placingItemKey);
  const startPlacingItem = useHome3DStore((s) => s.startPlacingItem);
  const previewRotation = useHome3DStore((s) => s.previewRotation);
  const rotatePreview90 = useHome3DStore((s) => s.rotatePreview90);
  const setPlacementFeedback = useHome3DStore((s) => s.setPlacementFeedback);
  const setDraggingPlacement = useHome3DStore((s) => s.setDraggingPlacement);
  const activeZone = useHome3DStore((s) => s.activeZone);
  const boyExpression = useHome3DStore((s) => s.boyExpression);
  const openZone = useHome3DStore((s) => s.openZone);
  const closeZone = useHome3DStore((s) => s.closeZone);
  const setBoyWorldPos = useHome3DStore((s) => s.setBoyWorldPos);
  const setBoyAnimState = useHome3DStore((s) => s.setBoyAnimState);
  const setNearbyPrompt = useHome3DStore((s) => s.setNearbyPrompt);
  const triggerBoyReaction = useHome3DStore((s) => s.triggerBoyReaction);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<{ gridX: number; gridZ: number } | null>(null);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const zoomMulRef = useRef(1);
  const panOffsetRef = useRef({ sx: 0, sy: 0 });
  const isPinchingRef = useRef(false);
  const lastPinchEndRef = useRef(0);
  const [cameraVersion, setCameraVersion] = useState(0);

  const indoorPos = useRef(new THREE.Vector3(0, 0, 2.2));
  const walkTarget = useRef<THREE.Vector3 | null>(null);
  const walkDist = useRef(0);
  const face = useRef<"fl" | "bl">("fl");
  const mirrorRef = useRef(false);
  const keys = useRef(new Set<string>());
  const boyMeshRef = useRef<THREE.Mesh>(null);
  const boyShadowRef = useRef<THREE.Mesh>(null);
  const emoteMeshRef = useRef<THREE.Mesh>(null);
  const [boyEntry, setBoyEntry] = useState<ManifestEntry | null>(() => manifest["boy-idle-fl"] ?? null);
  const [boyMirror, setBoyMirror] = useState(false);

  const indoorPlacements = useMemo(() => {
    if (isLoft) return [];
    const indoorIds = new Set(
      placements
        .filter((p) => p.surfaceType !== "surface" && p.gridZ >= INDOOR_START_ROW)
        .map((p) => p.instanceId),
    );
    return placements.filter((p) => {
      if (p.surfaceType === "surface") return p.parentInstanceId ? indoorIds.has(p.parentInstanceId) : false;
      return isIndoorPlacement(p);
    });
  }, [placements, isLoft]);

  // Helper: project client pointer to indoor grid cell on y=0 plane
  const clientToGridCell = useCallback(
    (clientX: number, clientY: number): { gridX: number; gridZ: number } | null => {
      const rect = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(FLOOR_PLANE, hit)) return null;
      const gx = clamp(Math.floor((hit.x - WORLD_MIN_X) / CELL_SIZE), 0, GRID_COLS - 1);
      const wz = hit.z + ROOM_CENTER_Z;
      const gz = clamp(Math.floor((wz - WORLD_MIN_Z) / CELL_SIZE), INDOOR_START_ROW, GRID_ROWS - 1);
      return { gridX: gx, gridZ: gz };
    },
    [camera, gl.domElement],
  );

  // Camera framing: roomy & crisp, lifted gently when bottom build panel is open, with wheel + pinch zoom & pan
  const updateCamera = useCallback(() => {
    const cam = camera as THREE.OrthographicCamera;
    cam.near = 0.1;
    cam.far = 2000;
    cam.left = -size.width / 2;
    cam.right = size.width / 2;
    cam.top = size.height / 2;
    cam.bottom = -size.height / 2;
    const roomSpanW = 18.2;
    const roomSpanH = buildMode ? 21.5 : 17.2;
    const baseZoom = Math.min(size.width / roomSpanW, size.height / roomSpanH) * 0.94;
    cam.zoom = baseZoom * zoomMulRef.current;

    const panLimit = Math.max(0, (zoomMulRef.current - 0.85) * 6.5);
    panOffsetRef.current = {
      sx: clamp(panOffsetRef.current.sx, -panLimit, panLimit),
      sy: clamp(panOffsetRef.current.sy, -panLimit, panLimit),
    };

    // Shift camera target slightly down when build panel is open so room floats cleanly above panel
    const center = new THREE.Vector3(0, buildMode ? -0.35 : 1.75, 0)
      .addScaledVector(screenRight, panOffsetRef.current.sx)
      .addScaledVector(screenUp, panOffsetRef.current.sy);
    cam.position.copy(center).addScaledVector(cameraDir, 260);
    cam.lookAt(center);
    cam.updateProjectionMatrix();
  }, [camera, size, buildMode]);

  useEffect(() => {
    // Re-center gently when switching floors or toggling build mode
    panOffsetRef.current = { sx: 0, sy: 0 };
    updateCamera();
  }, [updateCamera, isLoft]);

  useEffect(() => {
    const dom = gl.domElement;

    const onWheel = (e: WheelEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && !targetEl.closest("canvas")) return;
      zoomMulRef.current = clamp(zoomMulRef.current * (e.deltaY > 0 ? 0.94 : 1.07), 0.72, 2.2);
      updateCamera();
      setCameraVersion((v) => v + 1);
    };

    let pinchStartDist = 0;
    let pinchStartZoom = zoomMulRef.current;
    let lastMidX = 0;
    let lastMidY = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        isPinchingRef.current = true;
        // Abort any single-finger furniture drag when user starts pinching to zoom
        if (dragRef.current) {
          dragRef.current = null;
          setDragState(null);
          setDraggingPlacement(false);
          document.body.style.cursor = "auto";
        }
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        pinchStartZoom = zoomMulRef.current;
        lastMidX = (t0.clientX + t1.clientX) / 2;
        lastMidY = (t0.clientY + t1.clientY) / 2;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        if (pinchStartDist > 0 && dist > 0) {
          zoomMulRef.current = clamp(pinchStartZoom * (dist / pinchStartDist), 0.72, 2.2);
        }
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const dx = midX - lastMidX;
        const dy = midY - lastMidY;
        lastMidX = midX;
        lastMidY = midY;
        const cam = camera as THREE.OrthographicCamera;
        const curZoom = Math.max(12, cam.zoom || 40);
        panOffsetRef.current = {
          sx: panOffsetRef.current.sx - dx / curZoom,
          sy: panOffsetRef.current.sy + dy / curZoom,
        };
        updateCamera();
        setCameraVersion((v) => v + 1);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && isPinchingRef.current) {
        isPinchingRef.current = false;
        lastPinchEndRef.current = performance.now();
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
  }, [gl.domElement, camera, updateCamera, setDraggingPlacement]);

  // Direct drag pointermove & pointerup listeners
  useEffect(() => {
    if (!buildMode) {
      dragRef.current = null;
      setDragState(null);
      setDraggingPlacement(false);
      return;
    }

    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dist = Math.hypot(e.clientX - cur.startClient.x, e.clientY - cur.startClient.y);
      const hasDragged = cur.hasDragged || dist > 5;
      if (!hasDragged) return;

      const cell = clientToGridCell(e.clientX, e.clientY);
      if (!cell) return;
      const candidate = buildCandidateForCell(
        cur.placement.itemKey,
        cur.rotation,
        cell,
        placements,
        indoorPlacements,
        cur.placement.instanceId,
        cur.grabOffset,
      );
      const validation = candidate
        ? validatePlacementCandidate(candidate, placements, cur.placement.instanceId)
        : { valid: false, reason: "请拖至可用的桌面或有效位置" };

      const nextDrag: ActiveDragState = {
        ...cur,
        hasDragged: true,
        candidate,
        valid: validation.valid,
        reason: validation.reason,
      };
      dragRef.current = nextDrag;
      setDragState(nextDrag);
      document.body.style.cursor = "grabbing";
    };

    const onUp = async () => {
      const cur = dragRef.current;
      if (!cur) return;
      dragRef.current = null;
      setDragState(null);
      setDraggingPlacement(false);
      document.body.style.cursor = "auto";

      if (!cur.hasDragged) {
        // Simple click -> select this furniture and show floating toolbar
        selectPlacement(cur.placement.instanceId);
        setPlacementFeedback(null);
        return;
      }

      if (cur.candidate && cur.valid) {
        const next = placements.map((p) =>
          p.instanceId === cur.placement.instanceId ? cur.candidate! : p,
        );
        await onUpdatePlacements(next);
        selectPlacement(cur.placement.instanceId);
        setPlacementFeedback(null);
      } else {
        setPlacementFeedback(cur.reason ?? "该位置无法摆放，已恢复原位");
        selectPlacement(cur.placement.instanceId);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [
    buildMode,
    clientToGridCell,
    placements,
    indoorPlacements,
    onUpdatePlacements,
    selectPlacement,
    setPlacementFeedback,
    setDraggingPlacement,
  ]);

  // Keyboard shortcuts in build mode: R to rotate, Delete/Backspace to stow/delete
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      keys.current.add(e.code);
      if (!buildMode) return;

      if (e.code === "KeyR" && !e.repeat) {
        e.preventDefault();
        if (dragRef.current) {
          const cur = dragRef.current;
          const nextRot = ((cur.rotation + 90) % 360) as HomeRotation;
          const nextCand = cur.candidate ? { ...cur.candidate, rotation: nextRot } : null;
          const val = nextCand
            ? validatePlacementCandidate(nextCand, placements, cur.placement.instanceId)
            : { valid: false, reason: cur.reason };
          const updated = { ...cur, rotation: nextRot, candidate: nextCand, valid: val.valid, reason: val.reason };
          dragRef.current = updated;
          setDragState(updated);
          return;
        }
        if (placingItemKey) {
          rotatePreview90();
          return;
        }
        if (selectedPlacementId) {
          const sel = placements.find((p) => p.instanceId === selectedPlacementId);
          if (!sel) return;
          const def = getHomeItemDef(sel.itemKey);
          if (def?.surfaceType === "wall") return;
          const nextRot = ((sel.rotation + 90) % 360) as HomeRotation;
          const cand = { ...sel, rotation: nextRot };
          const val = validatePlacementCandidate(cand, placements, sel.instanceId);
          if (val.valid) {
            void onUpdatePlacements(placements.map((p) => (p.instanceId === sel.instanceId ? cand : p)));
            setPlacementFeedback(null);
          } else {
            setPlacementFeedback(val.reason ?? "旋转后位置冲突");
          }
        }
      }

      if ((e.code === "Delete" || e.code === "Backspace") && !e.repeat && selectedPlacementId && !dragRef.current) {
        const sel = placements.find((p) => p.instanceId === selectedPlacementId);
        if (!sel) return;
        e.preventDefault();
        if (sel.isCoreFurniture) {
          setPlacementFeedback("核心功能区家具不可删除，可直接拖动调整位置");
          return;
        }
        const next = placements.filter(
          (p) => p.instanceId !== sel.instanceId && p.parentInstanceId !== sel.instanceId,
        );
        void onUpdatePlacements(next);
        selectPlacement(null);
        setPlacementFeedback("已移除并放回家具仓库");
      }
    };
    const onUp = (e: KeyboardEvent) => keys.current.delete(e.code);
    const onBlur = () => keys.current.clear();
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    buildMode,
    placements,
    placingItemKey,
    selectedPlacementId,
    rotatePreview90,
    onUpdatePlacements,
    selectPlacement,
    setPlacementFeedback,
  ]);

  const handleBuildPointerDown = useCallback(
    (placement: HomePlacementDTO, e: ThreeEvent<PointerEvent>) => {
      if (!buildMode || placingItemKey) return;
      if (isPinchingRef.current || performance.now() - lastPinchEndRef.current < 280) return;
      if (e.nativeEvent.pointerType === "mouse" && e.button !== 0) return;
      const cell = clientToGridCell(e.clientX, e.clientY);
      const grabOffset =
        placement.surfaceType === "floor" && cell
          ? {
              dx: clamp(cell.gridX - placement.gridX, 0, 4),
              dz: clamp(cell.gridZ - placement.gridZ, 0, 4),
            }
          : { dx: 0, dz: 0 };
      const initial: ActiveDragState = {
        placement,
        rotation: placement.rotation,
        grabOffset,
        startClient: { x: e.clientX, y: e.clientY },
        hasDragged: false,
        candidate: placement,
        valid: true,
      };
      dragRef.current = initial;
      setDragState(initial);
      setDraggingPlacement(true);
    },
    [buildMode, placingItemKey, clientToGridCell, setDraggingPlacement],
  );

  // Project selected furniture's top-center to screen pixels for the floating Rotate / Delete pill
  useEffect(() => {
    if (!onSelectedOverlayChange) return;
    if (!buildMode || isLoft || !selectedPlacementId || dragState?.hasDragged) {
      onSelectedOverlayChange(null);
      return;
    }
    const sel = indoorPlacements.find((p) => p.instanceId === selectedPlacementId);
    if (!sel) {
      onSelectedOverlayChange(null);
      return;
    }
    const def = getHomeItemDef(sel.itemKey);
    const tf = placementToWorldTransform(sel, placements);
    const [lx, ly, lz] = toRoomLocal(tf.position[0], tf.position[1], tf.position[2]);
    const topPos = new THREE.Vector3(lx, ly + (def?.heightM ?? 0.9) + 0.35, lz);
    const projected = topPos.project(camera);
    const screenX = ((projected.x + 1) / 2) * size.width;
    const screenY = ((1 - projected.y) / 2) * size.height;
    onSelectedOverlayChange({
      placement: sel,
      screenX,
      screenY,
      isDragging: false,
    });
  }, [
    onSelectedOverlayChange,
    buildMode,
    isLoft,
    selectedPlacementId,
    dragState,
    indoorPlacements,
    placements,
    camera,
    size,
    cameraVersion,
  ]);

  const roomEntry = manifest[isLoft ? "room-loft" : "room-ground"];
  const roomGeo = useMemo(() => {
    if (!roomEntry) return null;
    // Scale room artwork cleanly to fit the expanded 22x22 (11m x 11m) isometric floor diamond
    const roomW = 16.35;
    const roomH = roomW * (roomEntry.h / roomEntry.w);
    const g = new THREE.PlaneGeometry(roomW, roomH);
    g.translate(0, roomH * 0.18, 0);
    return g;
  }, [roomEntry]);

  // Placing new item from warehouse/shop OR legacy movingPlacementId preview
  const activePlacingGhost = useMemo(() => {
    if (!buildMode || dragState?.hasDragged || !hoverCell) return null;
    const moving = movingPlacementId ? placements.find((p) => p.instanceId === movingPlacementId) : null;
    const itemKey = moving?.itemKey ?? placingItemKey;
    if (!itemKey) return null;
    const rotation: HomeRotation = moving ? moving.rotation : previewRotation;
    const candidate = buildCandidateForCell(
      itemKey,
      rotation,
      hoverCell,
      placements,
      indoorPlacements,
      moving?.instanceId,
    );
    if (!candidate) return null;
    const validation = validatePlacementCandidate(candidate, placements, moving?.instanceId);
    return { candidate, valid: validation.valid, reason: validation.reason, moving };
  }, [buildMode, dragState, hoverCell, movingPlacementId, placements, placingItemKey, previewRotation, indoorPlacements]);

  const ghostToRender = useMemo(
    () =>
      dragState?.hasDragged && dragState.candidate
        ? { candidate: dragState.candidate, valid: dragState.valid, isDrag: true }
        : activePlacingGhost
          ? { candidate: activePlacingGhost.candidate, valid: activePlacingGhost.valid, isDrag: false }
          : null,
    [dragState, activePlacingGhost],
  );

  const handleFloorPointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!buildMode || dragRef.current) return;
      const p = e.point;
      const gx = clamp(Math.floor((p.x - WORLD_MIN_X) / CELL_SIZE), 0, GRID_COLS - 1);
      const wz = p.z + ROOM_CENTER_Z;
      const gz = clamp(Math.floor((wz - WORLD_MIN_Z) / CELL_SIZE), INDOOR_START_ROW, GRID_ROWS - 1);
      setHoverCell((prev) => (prev && prev.gridX === gx && prev.gridZ === gz ? prev : { gridX: gx, gridZ: gz }));
    },
    [buildMode],
  );

  const handleFloorClick = useCallback(
    async (e: ThreeEvent<MouseEvent>) => {
      if (e.delta > 8) return;
      if (isPinchingRef.current || performance.now() - lastPinchEndRef.current < 280) return;
      e.stopPropagation();
      if (buildMode) {
        if (activePlacingGhost) {
          if (!activePlacingGhost.valid) {
            setPlacementFeedback(activePlacingGhost.reason || "该位置无法摆放");
            return;
          }
          if (activePlacingGhost.moving) {
            const next = placements.map((p) =>
              p.instanceId === activePlacingGhost.moving!.instanceId ? activePlacingGhost.candidate : p,
            );
            await onUpdatePlacements(next);
            selectPlacement(activePlacingGhost.moving.instanceId);
            setPlacementFeedback(null);
          } else {
            const created: HomePlacementDTO = {
              ...activePlacingGhost.candidate,
              instanceId: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            };
            await onUpdatePlacements([...placements, created]);
            startPlacingItem(null);
            selectPlacement(created.instanceId);
            setPlacementFeedback(null);
          }
        } else {
          selectPlacement(null);
        }
        return;
      }
      if (activeZone) closeZone();
      const lx = clamp(e.point.x, -ROOM_HALF_X + 0.6, ROOM_HALF_X - 0.6);
      const lz = clamp(e.point.z, -ROOM_HALF_Z + 0.6, ROOM_HALF_Z - 0.6);
      walkTarget.current = new THREE.Vector3(lx, 0, lz);
      onWalkIndoor(lx, lz);
    },
    [
      buildMode,
      activePlacingGhost,
      placements,
      onUpdatePlacements,
      selectPlacement,
      startPlacingItem,
      setPlacementFeedback,
      activeZone,
      closeZone,
      onWalkIndoor,
    ],
  );

  const handleFurnitureClick = useCallback(
    (placement: HomePlacementDTO) => {
      if (buildMode) {
        selectPlacement(placement.instanceId);
        return;
      }
      const def = getHomeItemDef(placement.itemKey);
      if (def?.zoneId) {
        openZone(def.zoneId);
        triggerBoyReaction(def.zoneId === "desk_study" ? "focus" : "happy", 2.4);
      }
    },
    [buildMode, selectPlacement, openZone, triggerBoyReaction],
  );

  // Indoor walking & activity poses
  useFrame(({ clock }, delta) => {
    const dt = Math.min(0.05, delta);
    const st = useHome3DStore.getState();

    const modeZone: HomeZoneId | null =
      st.companionMode === "nap"
        ? "sleep_bed"
        : st.companionMode === "pomodoro"
          ? "desk_study"
          : null;
    const focusZone = st.activeZone ?? modeZone;

    let mx = 0;
    let mz = 0;
    if (!st.buildMode) {
      const k = keys.current;
      let inF = st.joystickVector.y;
      let inR = st.joystickVector.x;
      if (k.has("KeyW") || k.has("ArrowUp")) inF += 1;
      if (k.has("KeyS") || k.has("ArrowDown")) inF -= 1;
      if (k.has("KeyD") || k.has("ArrowRight")) inR += 1;
      if (k.has("KeyA") || k.has("ArrowLeft")) inR -= 1;
      if (Math.hypot(inF, inR) > 0.12) {
        mx = FWD.x * inF + RGT.x * inR;
        mz = FWD.y * inF + RGT.y * inR;
        walkTarget.current = null;
        if (st.activeZone) closeZone();
      } else if (walkTarget.current) {
        const dx = walkTarget.current.x - indoorPos.current.x;
        const dz = walkTarget.current.z - indoorPos.current.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.14) {
          walkTarget.current = null;
        } else {
          mx = dx / dist;
          mz = dz / dist;
        }
      }
    }

    const moving = Math.hypot(mx, mz) > 0.05;
    const running = keys.current.has("ShiftLeft") || keys.current.has("ShiftRight");
    if (moving) {
      const speed = running ? 2.8 : 1.75;
      const stepX = mx * speed * dt;
      const stepZ = mz * speed * dt;
      indoorPos.current.x = clamp(indoorPos.current.x + stepX, -ROOM_HALF_X + 0.6, ROOM_HALF_X - 0.6);
      indoorPos.current.z = clamp(indoorPos.current.z + stepZ, -ROOM_HALF_Z + 0.6, ROOM_HALF_Z - 0.6);
      walkDist.current += Math.hypot(stepX, stepZ);
      const sx = mx * RGT.x + mz * RGT.y;
      const away = mx * FWD.x + mz * FWD.y;
      if (Math.abs(away) > 0.14) face.current = away > 0 ? "bl" : "fl";
      if (Math.abs(sx) > 0.14) mirrorRef.current = sx > 0;
    }

    const stride = running ? 0.54 : 0.74;
    const walkPhase = (walkDist.current / stride) % 1;
    let desiredEntry: ManifestEntry | undefined;
    let desiredMirror = mirrorRef.current;
    const displayPos = indoorPos.current.clone();

    if (moving) {
      const f = WALK_T[Math.floor(walkPhase * 4) % 4];
      desiredEntry = manifest[`boy-walk-${face.current}-${f}`] ?? manifest["boy-idle-fl"];
      if (st.boyAnimState !== "Walk") setBoyAnimState("Walk");
    } else if (focusZone && !isLoft) {
      const corePlacement = indoorPlacements.find((p) => getHomeItemDef(p.itemKey)?.zoneId === focusZone);
      const def = corePlacement ? getHomeItemDef(corePlacement.itemKey) : undefined;
      if (corePlacement && def?.boyAnim) {
        const tf = placementToWorldTransform(corePlacement, placements);
        const [fx, fy, fz] = toRoomLocal(tf.position[0], tf.position[1], tf.position[2]);
        displayPos.set(fx, fy + (focusZone === "sleep_bed" ? 0.38 : 0.12), fz + 0.2);
        const actId = getBoyActivitySpriteId(def.boyAnim);
        desiredEntry = (actId ? manifest[actId] : undefined) ?? manifest["boy-idle-fl"];
        desiredMirror = false;
        if (st.boyAnimState !== def.boyAnim) setBoyAnimState(def.boyAnim);
      }
    }

    if (!desiredEntry) {
      desiredEntry = manifest[`boy-idle-${face.current}`] ?? manifest["boy-idle-fl"];
      if (!moving && st.boyAnimState !== "Idle") setBoyAnimState("Idle");
    }

    if (desiredEntry && (desiredEntry.id !== boyEntry?.id || desiredMirror !== boyMirror)) {
      setBoyEntry(desiredEntry);
      setBoyMirror(desiredMirror);
    }

    const bob = moving ? Math.abs(Math.sin(walkPhase * Math.PI * 2)) * (running ? 0.08 : 0.048) : 0;
    const breathe = moving ? 1 : 1 + Math.sin(clock.elapsedTime * 2.4) * 0.012;
    if (boyMeshRef.current) {
      boyMeshRef.current.position.set(displayPos.x, displayPos.y + bob, displayPos.z);
      boyMeshRef.current.renderOrder = depthOf(displayPos) + 0.9;
      boyMeshRef.current.scale.set(desiredMirror ? -1.05 : 1.05, 1.05 * breathe, 1);
    }
    if (boyShadowRef.current) {
      boyShadowRef.current.position.set(displayPos.x, 0.02, displayPos.z);
      boyShadowRef.current.renderOrder = depthOf(displayPos) - 0.2;
      const shScale = Math.max(0.75, 1 - bob * 1.6);
      boyShadowRef.current.scale.set(shScale, shScale, 1);
    }
    if (emoteMeshRef.current) {
      emoteMeshRef.current.position.set(
        displayPos.x,
        displayPos.y + 2.45 + Math.sin(clock.elapsedTime * 2.4) * 0.05,
        displayPos.z,
      );
      emoteMeshRef.current.renderOrder = depthOf(displayPos) + 5;
    }

    if (!st.buildMode && !st.activeZone && !isLoft) {
      let bestDist = 1.95;
      let bestZone: { zoneId: HomeZoneId; label: string } | null = null;
      for (const p of indoorPlacements) {
        const def = getHomeItemDef(p.itemKey);
        if (!def?.zoneId) continue;
        const tf = placementToWorldTransform(p, placements);
        const [fx, , fz] = toRoomLocal(tf.position[0], tf.position[1], tf.position[2]);
        const d = Math.hypot(fx - indoorPos.current.x, fz - indoorPos.current.z);
        if (d < bestDist) {
          bestDist = d;
          bestZone = { zoneId: def.zoneId, label: `${def.name} · 打开` };
        }
      }
      const nextLabel = bestZone?.label ?? null;
      if ((st.nearbyPrompt?.label ?? null) !== nextLabel) {
        setNearbyPrompt(bestZone ? { label: bestZone.label, zoneId: bestZone.zoneId } : null);
      }
    }
    void boyPos;
    void setBoyWorldPos;
    void onExitCottage;
  });

  const boyGeo = useMemo(() => (boyEntry ? getSpriteGeometry(boyEntry) : null), [boyEntry]);
  const boyMat = useMemo(() => (boyEntry ? getSpriteMaterial(boyEntry.file) : null), [boyEntry]);
  const emoteEntry = boyExpression !== "default" ? manifest[`emote-${boyExpression}`] : undefined;
  const emoteGeo = useMemo(() => (emoteEntry ? getSpriteGeometry(emoteEntry) : null), [emoteEntry]);
  const emoteMat = useMemo(() => (emoteEntry ? getSpriteMaterial(emoteEntry.file) : null), [emoteEntry]);

  const ghostSpriteId = ghostToRender ? ITEM_KEY_TO_SPRITE[ghostToRender.candidate.itemKey] : undefined;
  const ghostEntry = ghostSpriteId ? manifest[ghostSpriteId] : undefined;
  const ghostDef = ghostToRender ? getHomeItemDef(ghostToRender.candidate.itemKey) : undefined;
  const ghostTf = useMemo(
    () => (ghostToRender ? placementToWorldTransform(ghostToRender.candidate, placements) : null),
    [ghostToRender, placements],
  );

  return (
    <group>
      {/* Painted 1F or Loft cutaway room background */}
      {roomEntry && roomGeo && (
        <mesh geometry={roomGeo} position={[0, 0, 0]} quaternion={spriteQuat} renderOrder={-10000}>
          <meshBasicMaterial
            map={getSpriteTexture(roomEntry.file)}
            transparent
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* Interactive floor hit plane spanning the spacious 22x22 indoor floor */}
      <mesh
        position={[0, 0, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={handleFloorPointerMove}
        onClick={handleFloorClick}
        visible={false}
      >
        <planeGeometry args={[ROOM_SPAN_X, ROOM_SPAN_Z]} />
        <meshBasicMaterial transparent opacity={0} side={THREE.DoubleSide} />
      </mesh>

      {buildMode && <FloorGridOverlay />}

      {indoorPlacements.map((placement) => (
        <FurnitureSpriteItem
          key={placement.instanceId}
          placement={placement}
          allPlacements={placements}
          manifest={manifest}
          buildMode={buildMode}
          isSelected={selectedPlacementId === placement.instanceId}
          isHovered={hoveredId === placement.instanceId}
          isBeingDragged={Boolean(
            dragState?.hasDragged && dragState.placement.instanceId === placement.instanceId,
          )}
          nightGlow={nightGlow}
          onHover={setHoveredId}
          onClick={handleFurnitureClick}
          onBuildPointerDown={handleBuildPointerDown}
        />
      ))}

      {/* Live drag or placement ghost preview */}
      {buildMode && ghostToRender && ghostEntry && ghostDef && ghostTf && (() => {
        const [gx, gy, gz] = toRoomLocal(ghostTf.position[0], ghostTf.position[1], ghostTf.position[2]);
        const fp = getRotatedFootprint(
          ghostDef.widthCells,
          ghostDef.depthCells,
          ghostToRender.candidate.rotation,
        );
        const sc = computeFurnitureScale(ghostEntry, ghostToRender.candidate.itemKey);
        const mir = shouldMirrorForRotation(ghostToRender.candidate.rotation, ghostDef.surfaceType);
        const liftY = ghostToRender.isDrag ? 0.14 : 0.06;
        return (
          <group>
            <FootprintPad
              position={[gx, gy, gz]}
              widthM={fp.rotatedWidthCells * CELL_SIZE}
              depthM={fp.rotatedDepthCells * CELL_SIZE}
              color={ghostToRender.valid ? "#22c55e" : "#ef4444"}
              opacity={0.48}
              renderOrder={2000}
            />
            <mesh
              geometry={getSpriteGeometry(ghostEntry)}
              position={[gx, gy + liftY, gz]}
              quaternion={spriteQuat}
              scale={[mir ? -sc : sc, sc, 1]}
              renderOrder={2005}
            >
              <meshBasicMaterial
                map={getSpriteTexture(ghostEntry.file)}
                color={ghostToRender.valid ? "#d9f9e5" : "#fecaca"}
                transparent
                opacity={0.86}
                depthTest={false}
                depthWrite={false}
                toneMapped={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        );
      })()}

      {/* Boy character & soft shadow */}
      {!buildMode && boyGeo && boyMat && (
        <>
          <mesh ref={boyShadowRef} quaternion={spriteQuat} renderOrder={-2000}>
            <planeGeometry args={[0.76, 0.38]} />
            <meshBasicMaterial
              map={getShadowTexture()}
              transparent
              depthTest={false}
              depthWrite={false}
            />
          </mesh>
          <mesh ref={boyMeshRef} geometry={boyGeo} material={boyMat} quaternion={spriteQuat} />
          {emoteGeo && emoteMat && (
            <mesh ref={emoteMeshRef} geometry={emoteGeo} material={emoteMat} quaternion={spriteQuat} />
          )}
        </>
      )}

      {nightGlow > 0.25 && (
        <mesh position={[-3.0, 2.5, -5.2]} quaternion={spriteQuat} renderOrder={3000}>
          <planeGeometry args={[3.8, 3.2]} />
          <meshBasicMaterial
            map={getWarmGlowTexture()}
            transparent
            opacity={nightGlow * 0.28}
            blending={THREE.AdditiveBlending}
            depthTest={false}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

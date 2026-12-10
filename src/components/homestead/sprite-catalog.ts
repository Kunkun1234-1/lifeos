"use client";

import * as THREE from "three";
import type { BoyAnimState } from "@lifeos/contracts";
import { cameraDir, screenRight, screenUp } from "./iso";

export interface ManifestEntry {
  id: string;
  file: string;
  w: number;
  h: number;
  /** anchor in image pixels (x from left, y from top) */
  anchor: [number, number];
  /** authored px/m (192 sprites, 96 terrain/rooms) */
  ppm: number;
  /** tight alpha bbox [x0, y0, x1, y1] in image px */
  bbox?: [number, number, number, number];
  /** 16x16 alpha occupancy (0-255), row-major over the image */
  occ?: number[];
  mirrorable?: boolean;
}

export type SpriteManifest = Record<string, ManifestEntry>;

/** Maps every HOME_ITEM_CATALOG itemKey to its 2D sprite manifest id */
export const ITEM_KEY_TO_SPRITE: Record<string, string> = {
  core_desk_study: "desk",
  core_finance_desk: "small-table",
  core_bookshelf_notes: "bookshelf",
  core_lounge_sofa: "sofa",
  core_sleep_bed: "bed",
  core_courtyard_workout: "yoga-mat",
  core_courtyard_stroll: "observation-pavilion",
  decor_checker_rug: "checker-rug",
  wall_cork_board: "wall-board",
  decor_window_tree: "potted-tree",
  surface_cube_lamp: "cube-lamp-small",
  surface_book_stack: "book-stack",
  wall_pixel_art: "picture-frame",
  decor_shiba_cushion: "corgi-cushion",
  surface_gramophone: "gramophone",
  surface_gold_bank: "gold-bank",
  surface_bonsai: "bonsai",
  decor_monstera: "monstera",
  surface_coffee_set: "coffee-set",
  surface_mecha_figure: "mecha-figure",
  surface_trophy: "trophy",
  surface_cat_pillow: "cat-pillow",
  decor_round_rug: "round-rug",
  decor_floor_lamp: "floor-lamp",
  wall_pixel_clock: "pixel-clock",
  wall_photo_grid: "photo-grid",
  decor_dog_bowl: "dog-bowl",
  decor_garden_fountain: "garden-fountain",
  decor_flower_rack: "flower-rack",
  decor_telescope: "telescope",
};

/** Items that emit warm light at dusk/night */
export const GLOWING_ITEM_KEYS = new Set([
  "surface_cube_lamp",
  "decor_floor_lamp",
  "core_finance_desk",
]);

/** Sprite plane normal faces the camera; local +X/+Y align with screenRight/screenUp */
export const spriteQuat = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(screenRight, screenUp, cameraDir),
);

const texCache = new Map<string, THREE.Texture>();
export function getSpriteTexture(url: string): THREE.Texture {
  let t = texCache.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    texCache.set(url, t);
  }
  return t;
}

const matCache = new Map<string, THREE.MeshBasicMaterial>();
export function getSpriteMaterial(file: string): THREE.MeshBasicMaterial {
  let m = matCache.get(file);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      map: getSpriteTexture(file),
      transparent: true,
      alphaTest: 0.02,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    matCache.set(file, m);
  }
  return m;
}

const geoCache = new Map<string, THREE.PlaneGeometry>();
/**
 * Builds an anchored PlaneGeometry for a manifest entry.
 * Image pixel (ax, ay) maps cleanly to local (0, 0):
 *   tx = w / 2 - ax / ppm
 *   ty = ay / ppm - h / 2
 */
export function getSpriteGeometry(entry: ManifestEntry): THREE.PlaneGeometry {
  const key = `${entry.id}:${entry.w}x${entry.h}:${entry.anchor[0]},${entry.anchor[1]}:${entry.ppm}`;
  let g = geoCache.get(key);
  if (!g) {
    const w = entry.w / entry.ppm;
    const h = entry.h / entry.ppm;
    g = new THREE.PlaneGeometry(w, h);
    g.translate(w / 2 - entry.anchor[0] / entry.ppm, entry.anchor[1] / entry.ppm - h / 2, 0);
    geoCache.set(key, g);
  }
  return g;
}

let shadowTex: THREE.Texture | null = null;
export function getShadowTexture(): THREE.Texture {
  if (shadowTex) return shadowTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, "rgba(22, 18, 28, 0.42)");
  grad.addColorStop(0.7, "rgba(22, 18, 28, 0.16)");
  grad.addColorStop(1, "rgba(22, 18, 28, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

let glowTex: THREE.Texture | null = null;
export function getWarmGlowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, "rgba(255, 224, 130, 0.92)");
  grad.addColorStop(0.35, "rgba(255, 178, 72, 0.48)");
  grad.addColorStop(0.72, "rgba(255, 140, 44, 0.14)");
  grad.addColorStop(1, "rgba(255, 120, 30, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

let streakTex: THREE.Texture | null = null;
/** Soft vertical streaks used for the waterfall shimmer overlay */
export function getStreakTexture(): THREE.Texture {
  if (streakTex) return streakTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 128, 128);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 128;
    const w = 1.5 + rnd() * 4.5;
    const a = 0.1 + rnd() * 0.3;
    const grd = g.createLinearGradient(x - w, 0, x + w, 0);
    grd.addColorStop(0, "rgba(255,255,255,0)");
    grd.addColorStop(0.5, `rgba(255,255,255,${a})`);
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(x - w, 0, w * 2, 128);
  }
  streakTex = new THREE.CanvasTexture(c);
  streakTex.wrapS = streakTex.wrapT = THREE.RepeatWrapping;
  return streakTex;
}

export function getBoyActivitySpriteId(anim: BoyAnimState): string | null {
  switch (anim) {
    case "TypeAtDesk":
    case "CheckLedger":
      return "boy-sit-desk";
    case "ReadOnSofa":
      return "boy-read-sofa";
    case "SleepOnBed":
      return "boy-sleep-bed";
    case "Workout":
      return "boy-workout";
    default:
      return null;
  }
}

import * as THREE from "three";

/**
 * Single source of truth for the 2D painted homestead camera.
 *
 * Fixed orthographic dimetric view (2:1): elevation atan(0.5) = 26.565°,
 * azimuth -45°, camera sits on the world (-x, +y, +z) side looking at the
 * origin, so we see the +Z fronts and -X west sides of objects.
 *
 * Pixel density: terrain background 96 px/m, sprites 192 px/m (rendered 2x,
 * displayed at 0.5 for sharpness on hi-dpi).
 */

export const PX_PER_M_TERRAIN = 96;
export const PX_PER_M_SPRITE = 192;

/** Unit vector from the scene origin toward the camera. */
export const cameraDir = new THREE.Vector3(-1, Math.SQRT1_2 * 0.5 * Math.SQRT2, 1)
  .setY(Math.tan(Math.atan(0.5)) * Math.SQRT2)
  .normalize();
// cameraDir = normalize(-1, 0.7071, 1) -> (-0.6325, 0.4472, 0.6325)

/** View direction into the scene (camera -> origin). */
export const viewDir = cameraDir.clone().negate();

/**
 * Camera roll convention: the camera's up vector is always world (0,1,0) and
 * the camera is placed at target + cameraDir*dist, then lookAt(target). With
 * this up vector world +Y projects exactly to screen-up (no roll); the
 * blockout renderer, post-processing and the runtime must all build cameras
 * this way.
 */
export const CAMERA_UP = new THREE.Vector3(0, 1, 0);

/**
 * VS-1 slice: the 2x2 terrain tiles (1024px each incl. 128px overlap, shot at
 * 96 px/m) cover a screen-aligned square centred on the projection of this
 * world point. Half-extent in screen-metres: (2*896/96)/2 = 9.33.
 */
export const SLICE_CENTER = new THREE.Vector3(-4.0, 1.5, 1.5);
export const SLICE_HALF_SCREEN_M = 896 / 96;

/** Screen-space right vector (world). +x on screen. */
export const screenRight = new THREE.Vector3()
  .crossVectors(viewDir, new THREE.Vector3(0, 1, 0))
  .normalize();

/** Screen-space up vector (world). +y on screen. */
export const screenUp = new THREE.Vector3()
  .crossVectors(screenRight, viewDir)
  .normalize();

/**
 * Painter-sort depth: larger = closer to the camera (drawn later / in front).
 * Equal to the signed distance of the point along the camera direction.
 */
export function depthOf(p: THREE.Vector3): number {
  return p.dot(cameraDir);
}

/**
 * Orthographic camera spanning `width`x`height` device pixels at `pxPerM`,
 * centered on world point `center` (projected to screen center).
 */
export function makeIsoCamera(
  pxPerM: number,
  width: number,
  height: number,
  center: THREE.Vector3 = new THREE.Vector3(),
): THREE.OrthographicCamera {
  const hw = width / (2 * pxPerM);
  const hh = height / (2 * pxPerM);
  const cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 0.1, 1000);
  cam.up.copy(CAMERA_UP);
  cam.position.copy(center).addScaledVector(cameraDir, 200);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

/** Project a world point to CSS/device pixels inside a pxPerM view. */
export function worldToScreen(
  p: THREE.Vector3,
  cam: THREE.OrthographicCamera,
  width: number,
  height: number,
): { x: number; y: number } {
  const v = p.clone().project(cam);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
}

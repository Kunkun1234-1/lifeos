// Mapping between object-position (focal point, %) and the visible crop
// window of an object-fit:cover rendering, expressed as fractions of the
// source image.

export type Focal = { x: number; y: number }; // object-position, 0–100

/** Size of the cover crop window as fractions of the image (w, h). */
export function coverWindowSize(
  imgAspect: number,
  viewAspect: number,
): { w: number; h: number } {
  if (imgAspect > viewAspect) {
    // Image wider than viewport: full height visible, crop horizontally.
    return { w: viewAspect / imgAspect, h: 1 };
  }
  return { w: 1, h: imgAspect / viewAspect };
}

/**
 * Top-left offset (fractions of the image) of the visible window for a given
 * object-position. For cover, object-position p% places the visible window at
 * p% of the overflow on each axis.
 */
export function focalToWindow(
  focal: Focal,
  imgAspect: number,
  viewAspect: number,
): { x: number; y: number; w: number; h: number } {
  const { w, h } = coverWindowSize(imgAspect, viewAspect);
  return {
    x: (focal.x / 100) * (1 - w),
    y: (focal.y / 100) * (1 - h),
    w,
    h,
  };
}

/** Inverse of focalToWindow: window offset fractions → object-position %. */
export function windowToFocal(
  wx: number,
  wy: number,
  imgAspect: number,
  viewAspect: number,
): Focal {
  const { w, h } = coverWindowSize(imgAspect, viewAspect);
  const clampTo = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const x = w >= 1 ? 50 : (clampTo(wx, 1 - w) / (1 - w)) * 100;
  const y = h >= 1 ? 50 : (clampTo(wy, 1 - h) / (1 - h)) * 100;
  return { x, y };
}

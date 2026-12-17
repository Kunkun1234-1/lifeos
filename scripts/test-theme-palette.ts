import assert from "node:assert/strict";
import { contrastRatio, extractPalette } from "../src/lib/theme-palette";

const W = 64;
const H = 36;

function hex(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function solidImage(h: number, s: number, l: number): Uint8ClampedArray {
  const [r, g, b] = hex(h, s, l);
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255;
  }
  return px;
}

function mixedImage(parts: Array<[number, number, number, number]>): Uint8ClampedArray {
  // parts: [hue, sat, light, fractionOfHeight]
  const px = new Uint8ClampedArray(W * H * 4);
  let row = 0;
  for (const [h, s, l, frac] of parts) {
    const [r, g, b] = hex(h, s, l);
    const end = Math.min(H, row + Math.round(frac * H));
    for (; row < end; row++) {
      for (let x = 0; x < W; x++) {
        const i = (row * W + x) * 4;
        px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
      }
    }
  }
  return px;
}

function hexHue(hexColor: string): number {
  const n = parseInt(hexColor.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h: number;
  if (max === r) h = 60 * (((g - b) / d) % 6);
  else if (max === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  return (h + 360) % 360;
}

function hueDist(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

const HEX_RE = /^#[0-9a-f]{6}$/i;

// 1. Mostly blue image → accent hue ≈ 215.
const blue = extractPalette(solidImage(215, 0.7, 0.5), W, H);
assert.ok(hueDist(hexHue(blue.accent), 215) <= 15, `blue accent hue ${hexHue(blue.accent)}`);
assert.ok(HEX_RE.test(blue.accent) && HEX_RE.test(blue.bgCard) && HEX_RE.test(blue.panelInk));

// 2. Red/orange autumn mix → primary hue in 0–40°.
const autumn = extractPalette(
  mixedImage([
    [10, 0.75, 0.5, 0.5],
    [30, 0.7, 0.55, 0.35],
    [60, 0.5, 0.9, 0.15],
  ]),
  W,
  H,
);
assert.ok(hexHue(autumn.accent) <= 40 || hexHue(autumn.accent) >= 360, `autumn accent hue ${hexHue(autumn.accent)}`);

// 3. Pure grey → slate fallback.
const grey = extractPalette(solidImage(0, 0, 0.5), W, H);
assert.ok(hueDist(hexHue(grey.accent), 210) <= 10, `grey accent hue ${hexHue(grey.accent)}`);
assert.ok(HEX_RE.test(grey.accent));

// 4. Contrast guards on all outputs.
for (const [name, t] of Object.entries({ blue, autumn, grey })) {
  assert.ok(
    contrastRatio("#ffffff", t.accentStrong) >= 4.5,
    `${name} accentStrong contrast ${contrastRatio("#ffffff", t.accentStrong).toFixed(2)}`,
  );
  assert.ok(
    contrastRatio(t.accent, t.bgCard) >= 4.5,
    `${name} accent/bgCard contrast ${contrastRatio(t.accent, t.bgCard).toFixed(2)}`,
  );
}

// Transparent pixels must not overwhelm a small visible subject.
const transparent = solidImage(20, 0.8, 0.5);
for (let i = 3; i < transparent.length; i += 4) transparent[i] = 0;
transparent.set(solidImage(215, 0.7, 0.5).slice(0, 40));
assert.equal(extractPalette(transparent, W, H).accent, blue.accent);
for (let h = 0; h < 360; h += 5) {
  const t = extractPalette(solidImage(h, 0.8, 0.5), W, H);
  assert.ok(contrastRatio(t.accent, "#ffffff") >= 4.5, `white button text at hue ${h}`);
  assert.ok(contrastRatio(t.accentStrong, t.bgCard) >= 4.5);
}

console.log("theme-palette: all assertions passed");
console.log("  blue accent", blue.accent, "strong", blue.accentStrong);
console.log("  autumn accent", autumn.accent, "gold", autumn.gold);
console.log("  grey accent", grey.accent, "panelInk", grey.panelInk);

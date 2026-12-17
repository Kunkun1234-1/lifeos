import type { ThemeTokens } from "@/lib/theme";

type Hsl = { h: number; s: number; l: number };

function rgbToHsl(r: number, g: number, b: number): Hsl {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = 60 * (((g - b) / d) % 6);
  else if (max === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return { h, s, l };
}

function hslToHex({ h, s, l }: Hsl): string {
  h = ((h % 360) + 360) % 360;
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
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const l1 = relLuminance(a), l2 = relLuminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const BUCKETS = 24;

/** Extract a full theme token set from raw RGBA pixels (downsample by caller to <=64x36). */
export function extractPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): ThemeTokens {
  const count = width * height;
  const weight = new Float64Array(BUCKETS);
  const meanX = new Float64Array(BUCKETS);
  const meanY = new Float64Array(BUCKETS);
  let totalW = 0, visible = 0;
  for (let i = 0; i < count; i++) {
    const alpha = rgba[i * 4 + 3] / 255;
    if (!alpha) continue;
    visible += alpha;
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    if (l < 0.06 || l > 0.96) continue;
    const w = alpha * s * (1 - Math.abs(2 * l - 1));
    if (w <= 0) continue;
    const bucket = Math.min(BUCKETS - 1, Math.floor(h / (360 / BUCKETS)));
    const rad = (h * Math.PI) / 180;
    weight[bucket] += w;
    meanX[bucket] += w * Math.cos(rad);
    meanY[bucket] += w * Math.sin(rad);
    totalW += w;
  }

  // Smooth weights with neighbours.
  const smooth = new Float64Array(BUCKETS);
  for (let i = 0; i < BUCKETS; i++) {
    smooth[i] =
      weight[i] +
      0.5 * (weight[(i - 1 + BUCKETS) % BUCKETS] + weight[(i + 1) % BUCKETS]);
  }

  const bucketHue = (i: number) =>
    weight[i] > 0
      ? (((Math.atan2(meanY[i], meanX[i]) * 180) / Math.PI) % 360 + 360) % 360
      : i * (360 / BUCKETS) + 360 / BUCKETS / 2;

  let peak = 0;
  for (let i = 1; i < BUCKETS; i++) if (smooth[i] > smooth[peak]) peak = i;

  let H = bucketHue(peak);
  const hueDist = (a: number, b: number) => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  };
  let H2: number | null = null;
  let best = -1;
  for (let i = 0; i < BUCKETS; i++) {
    if (hueDist(bucketHue(i), H) < 40) continue;
    if (smooth[i] < smooth[peak] * 0.35) continue;
    if (smooth[i] > best) { best = smooth[i]; H2 = bucketHue(i); }
  }
  if (H2 === null) H2 = (H + 35) % 360;

  // Peak bucket saturation proxy: weighted mean saturation within peak.
  let sPeak = 0, sCount = 0;
  for (let i = 0; i < count; i++) {
    const alpha = rgba[i * 4 + 3] / 255;
    if (!alpha) continue;
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    if (l < 0.06 || l > 0.96) continue;
    if (hueDist(h, H) <= 360 / BUCKETS / 2) { sPeak += s * alpha; sCount += alpha; }
  }
  sPeak = sCount ? sPeak / sCount : 0.4;

  const V = totalW / Math.max(1, visible);
  const greyscale = V < 0.06;
  if (greyscale) {
    H = 210;
    sPeak = Math.min(sPeak, 0.22);
  }

  const satAccent = greyscale ? 0.22 : clampF(sPeak, 0.45, 0.70);
  const satGold = greyscale ? 0.22 : 0.60;

  let accentL = 0.42;
  let accent = hslToHex({ h: H, s: satAccent, l: accentL });
  const bgCard = hslToHex({ h: H, s: greyscale ? 0.1 : 0.30, l: 0.985 });
  while (contrastRatio(accent, bgCard) < 4.5 && accentL > 0.15) {
    accentL -= 0.02;
    accent = hslToHex({ h: H, s: satAccent, l: accentL });
  }

  let strongL = Math.min(0.26, accentL - 0.055);
  let accentStrong = hslToHex({ h: H, s: satAccent * 0.9, l: strongL });
  while (contrastRatio("#ffffff", accentStrong) < 4.5 && strongL > 0.10) {
    strongL -= 0.02;
    accentStrong = hslToHex({ h: H, s: satAccent * 0.9, l: strongL });
  }

  const [ar, ag, ab] = hexToRgb(accent);
  const [sr, sg, sb] = hexToRgb(accentStrong);

  return {
    accent,
    accentStrong,
    accentGlow: `rgba(${ar}, ${ag}, ${ab}, 0.22)`,
    accentStrongRgb: `${sr}, ${sg}, ${sb}`,
    panelInk: hslToHex({ h: H, s: Math.min(satAccent, 0.5), l: 0.12 }),
    gold: hslToHex({ h: H2, s: satGold, l: 0.58 }),
    goldDeep: hslToHex({ h: H2, s: greyscale ? 0.22 : 0.55, l: 0.36 }),
    goldBright: hslToHex({ h: H2, s: greyscale ? 0.22 : 0.70, l: 0.72 }),
    goldPale: hslToHex({ h: H2, s: greyscale ? 0.22 : 0.65, l: 0.90 }),
    borderStrong: hslToHex({ h: H, s: greyscale ? 0.18 : 0.30, l: 0.62 }),
    success: accent,
    bgPage: hslToHex({ h: H, s: greyscale ? 0.08 : 0.22, l: 0.95 }),
    bgCard,
    bgRaised: hslToHex({ h: H, s: greyscale ? 0.09 : 0.25, l: 0.97 }),
    bgSunken: hslToHex({ h: H, s: greyscale ? 0.1 : 0.18, l: 0.92 }),
  };
}

function clampF(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

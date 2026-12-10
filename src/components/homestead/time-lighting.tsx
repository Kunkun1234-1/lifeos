import * as THREE from "three";
import type { LightingPreviewMode } from "@/stores/home-3d";

export type TimeOfDayPhase = "dawn" | "day" | "sunset" | "night";

export interface TimeOfDayLighting {
  phase: TimeOfDayPhase;
  phaseLabel: string;
  hourFloat: number;
  sunPosition: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  skyTopColor: string;
  skyMidColor: string;
  skyHorizonColor: string;
  fogColor: string;
  nightFactor: number;
  indoorLampIntensity: number;
  nightGlowIntensity: number;
}

interface LightingKeyframe {
  hour: number;
  sunPosition: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  skyTopColor: string;
  skyMidColor: string;
  skyHorizonColor: string;
  fogColor: string;
  nightFactor: number;
  indoorLampIntensity: number;
  nightGlowIntensity: number;
}

const KEYFRAMES: readonly LightingKeyframe[] = [
  {
    hour: 0,
    sunPosition: [5, 11, -8],
    sunColor: "#8cb0eb",
    sunIntensity: 0.65,
    ambientColor: "#484561",
    ambientIntensity: 0.56,
    hemiSkyColor: "#4b6699",
    hemiGroundColor: "#63462d",
    hemiIntensity: 0.64,
    skyTopColor: "#0c1733",
    skyMidColor: "#14244a",
    skyHorizonColor: "#1d3461",
    fogColor: "#18284a",
    nightFactor: 1,
    indoorLampIntensity: 1.95,
    nightGlowIntensity: 1.0,
  },
  {
    hour: 5.2,
    sunPosition: [7, 8, -9],
    sunColor: "#98b5e8",
    sunIntensity: 0.68,
    ambientColor: "#504e6b",
    ambientIntensity: 0.58,
    hemiSkyColor: "#536fa6",
    hemiGroundColor: "#694a30",
    hemiIntensity: 0.66,
    skyTopColor: "#132145",
    skyMidColor: "#213663",
    skyHorizonColor: "#334b78",
    fogColor: "#23365c",
    nightFactor: 0.9,
    indoorLampIntensity: 1.8,
    nightGlowIntensity: 0.92,
  },
  {
    hour: 6.8,
    sunPosition: [8.8, 5.2, -9.5],
    sunColor: "#ffc794",
    sunIntensity: 1.75,
    ambientColor: "#ffe0cc",
    ambientIntensity: 0.68,
    hemiSkyColor: "#b5d2f7",
    hemiGroundColor: "#8a6849",
    hemiIntensity: 0.78,
    skyTopColor: "#4f8ed6",
    skyMidColor: "#98ccf5",
    skyHorizonColor: "#fad6b4",
    fogColor: "#c5dff2",
    nightFactor: 0.22,
    indoorLampIntensity: 0.65,
    nightGlowIntensity: 0.45,
  },
  {
    hour: 8.8,
    sunPosition: [6.2, 10.0, -8.5],
    sunColor: "#fff2db",
    sunIntensity: 2.15,
    ambientColor: "#f7f2ea",
    ambientIntensity: 0.76,
    hemiSkyColor: "#bde0ff",
    hemiGroundColor: "#967858",
    hemiIntensity: 0.86,
    skyTopColor: "#4a97e6",
    skyMidColor: "#94d1ff",
    skyHorizonColor: "#d9efff",
    fogColor: "#cce6fa",
    nightFactor: 0.04,
    indoorLampIntensity: 0.25,
    nightGlowIntensity: 0.18,
  },
  {
    hour: 12.5,
    sunPosition: [-3.8, 14.5, -6.5],
    sunColor: "#fff9ed",
    sunIntensity: 2.4,
    ambientColor: "#ffffff",
    ambientIntensity: 0.8,
    hemiSkyColor: "#b2ddff",
    hemiGroundColor: "#a68968",
    hemiIntensity: 0.9,
    skyTopColor: "#63ace8",
    skyMidColor: "#9dd0f3",
    skyHorizonColor: "#d6edfa",
    fogColor: "#cce8fc",
    nightFactor: 0,
    indoorLampIntensity: 0.18,
    nightGlowIntensity: 0.14,
  },
  {
    hour: 15.6,
    sunPosition: [-8.2, 5.8, -8.0],
    sunColor: "#ffcf85",
    sunIntensity: 2.55,
    ambientColor: "#ffedd6",
    ambientIntensity: 0.76,
    hemiSkyColor: "#99cdf7",
    hemiGroundColor: "#9d7450",
    hemiIntensity: 0.84,
    skyTopColor: "#4c95e2",
    skyMidColor: "#94cbf6",
    skyHorizonColor: "#f5e4c8",
    fogColor: "#badcf5",
    nightFactor: 0.12,
    indoorLampIntensity: 1.05,
    nightGlowIntensity: 0.68,
  },
  {
    hour: 16.5,
    sunPosition: [-8.2, 5.4, -7.8],
    sunColor: "#ffc67d",
    sunIntensity: 2.65,
    ambientColor: "#ffe4c4",
    ambientIntensity: 0.74,
    hemiSkyColor: "#92c6f5",
    hemiGroundColor: "#966942",
    hemiIntensity: 0.82,
    skyTopColor: "#4c8fd8",
    skyMidColor: "#8ec3f0",
    skyHorizonColor: "#f5dfbe",
    fogColor: "#b8dbf5",
    nightFactor: 0.24,
    indoorLampIntensity: 1.45,
    nightGlowIntensity: 0.84,
  },
  {
    hour: 18.2,
    sunPosition: [-9.0, 4.6, -9.2],
    sunColor: "#ffa259",
    sunIntensity: 1.85,
    ambientColor: "#ffc9a3",
    ambientIntensity: 0.64,
    hemiSkyColor: "#6e8bc2",
    hemiGroundColor: "#7a5337",
    hemiIntensity: 0.72,
    skyTopColor: "#2d4c85",
    skyMidColor: "#6386bd",
    skyHorizonColor: "#eb9e70",
    fogColor: "#b5958c",
    nightFactor: 0.58,
    indoorLampIntensity: 1.72,
    nightGlowIntensity: 0.92,
  },
  {
    hour: 19.3,
    sunPosition: [-6.5, 7.5, -9],
    sunColor: "#96aee6",
    sunIntensity: 0.76,
    ambientColor: "#4b4b69",
    ambientIntensity: 0.56,
    hemiSkyColor: "#4c6699",
    hemiGroundColor: "#66482f",
    hemiIntensity: 0.64,
    skyTopColor: "#14224a",
    skyMidColor: "#233663",
    skyHorizonColor: "#364878",
    fogColor: "#243257",
    nightFactor: 0.9,
    indoorLampIntensity: 1.88,
    nightGlowIntensity: 0.98,
  },
  {
    hour: 21.0,
    sunPosition: [5, 11, -8],
    sunColor: "#8cb0eb",
    sunIntensity: 0.65,
    ambientColor: "#484561",
    ambientIntensity: 0.56,
    hemiSkyColor: "#4b6699",
    hemiGroundColor: "#63462d",
    hemiIntensity: 0.64,
    skyTopColor: "#0c1733",
    skyMidColor: "#14244a",
    skyHorizonColor: "#1d3461",
    fogColor: "#18284a",
    nightFactor: 1,
    indoorLampIntensity: 1.95,
    nightGlowIntensity: 1.0,
  },
  {
    hour: 24,
    sunPosition: [5, 11, -8],
    sunColor: "#8cb0eb",
    sunIntensity: 0.65,
    ambientColor: "#484561",
    ambientIntensity: 0.56,
    hemiSkyColor: "#4b6699",
    hemiGroundColor: "#63462d",
    hemiIntensity: 0.64,
    skyTopColor: "#0c1733",
    skyMidColor: "#14244a",
    skyHorizonColor: "#1d3461",
    fogColor: "#18284a",
    nightFactor: 1,
    indoorLampIntensity: 1.95,
    nightGlowIntensity: 1.0,
  },
];

function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColorHex(hexA: string, hexB: string, t: number): string {
  const colorA = new THREE.Color(hexA);
  const colorB = new THREE.Color(hexB);
  colorA.lerp(colorB, t);
  return `#${colorA.getHexString()}`;
}

export function resolveLightingDate(
  preview: LightingPreviewMode,
  now: Date = new Date(),
): Date {
  if (preview === "auto") return now;
  const d = new Date(now);
  if (preview === "sunset") {
    d.setHours(16, 20, 0, 0);
  } else if (preview === "day") {
    d.setHours(12, 30, 0, 0);
  } else if (preview === "dawn") {
    d.setHours(7, 15, 0, 0);
  } else {
    d.setHours(21, 30, 0, 0);
  }
  return d;
}

export function getTimeOfDayPhase(hourFloat: number): {
  phase: TimeOfDayPhase;
  phaseLabel: string;
} {
  if (hourFloat >= 6 && hourFloat < 9) {
    return { phase: "dawn", phaseLabel: "清晨微曦" };
  }
  if (hourFloat >= 9 && hourFloat < 16) {
    return { phase: "day", phaseLabel: "日光晴朗" };
  }
  if (hourFloat >= 16 && hourFloat < 19) {
    return { phase: "sunset", phaseLabel: "傍晚暖阳" };
  }
  return { phase: "night", phaseLabel: "静谧夜晚" };
}

export function getTimeOfDayLighting(date: Date = new Date()): TimeOfDayLighting {
  const hourFloat =
    date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const clampedHour = Math.max(0, Math.min(24, hourFloat));

  let prev = KEYFRAMES[0];
  let next = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (clampedHour >= KEYFRAMES[i].hour && clampedHour <= KEYFRAMES[i + 1].hour) {
      prev = KEYFRAMES[i];
      next = KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.hour - prev.hour);
  const rawT = Math.max(0, Math.min(1, (clampedHour - prev.hour) / span));
  const t = rawT * rawT * (3 - 2 * rawT);

  const { phase, phaseLabel } = getTimeOfDayPhase(clampedHour);

  return {
    phase,
    phaseLabel,
    hourFloat: clampedHour,
    sunPosition: [
      lerpNumber(prev.sunPosition[0], next.sunPosition[0], t),
      lerpNumber(prev.sunPosition[1], next.sunPosition[1], t),
      lerpNumber(prev.sunPosition[2], next.sunPosition[2], t),
    ],
    sunColor: lerpColorHex(prev.sunColor, next.sunColor, t),
    sunIntensity: lerpNumber(prev.sunIntensity, next.sunIntensity, t),
    ambientColor: lerpColorHex(prev.ambientColor, next.ambientColor, t),
    ambientIntensity: lerpNumber(prev.ambientIntensity, next.ambientIntensity, t),
    hemiSkyColor: lerpColorHex(prev.hemiSkyColor, next.hemiSkyColor, t),
    hemiGroundColor: lerpColorHex(prev.hemiGroundColor, next.hemiGroundColor, t),
    hemiIntensity: lerpNumber(prev.hemiIntensity, next.hemiIntensity, t),
    skyTopColor: lerpColorHex(prev.skyTopColor, next.skyTopColor, t),
    skyMidColor: lerpColorHex(prev.skyMidColor, next.skyMidColor, t),
    skyHorizonColor: lerpColorHex(prev.skyHorizonColor, next.skyHorizonColor, t),
    fogColor: lerpColorHex(prev.fogColor, next.fogColor, t),
    nightFactor: lerpNumber(prev.nightFactor, next.nightFactor, t),
    indoorLampIntensity: lerpNumber(
      prev.indoorLampIntensity,
      next.indoorLampIntensity,
      t,
    ),
    nightGlowIntensity: lerpNumber(
      prev.nightGlowIntensity,
      next.nightGlowIntensity,
      t,
    ),
  };
}

export function getEffectiveTimeOfDayLighting(
  preview: LightingPreviewMode,
  now: Date = new Date(),
): TimeOfDayLighting {
  return getTimeOfDayLighting(resolveLightingDate(preview, now));
}

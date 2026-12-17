import { z } from "zod";
import {
  THEME_TOKENS,
  type ThemeColorKey,
} from "@/lib/settings-prefs";

export type ThemeTokens = {
  accent: string;
  accentStrong: string;
  accentGlow: string;
  accentStrongRgb: string;
  panelInk: string;
  gold: string;
  goldDeep: string;
  goldBright: string;
  goldPale: string;
  borderStrong: string;
  success: string;
  bgPage: string;
  bgCard: string;
  bgRaised: string;
  bgSunken: string;
};

export type ThemeWallpaper = {
  kind: "none" | "image" | "video";
  src: string | null;
  poster: string | null;
  presetId: string | null;
  focalX: number;
  focalY: number;
  /** Portrait-viewport crop; null falls back to focalX/focalY. */
  mobileFocalX: number | null;
  mobileFocalY: number | null;
  visibility: number;
  blur: number;
  videoOnMobile: boolean;
};

export type ThemeConfig = {
  version: 1;
  updatedAt: number;
  wallpaper: ThemeWallpaper;
  palette: { mode: "auto" | ThemeColorKey; auto: ThemeTokens | null };
  surface: { opacity: number };
  portraitUrl: string | null;
  /** 立绘 object-position; null keeps the element default. */
  portraitFocalX: number | null;
  portraitFocalY: number | null;
};

const nullableUrl = z
  .string()
  .max(2048)
  .nullable()
  .catch(null);

const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/);
const glowColor = z
  .string()
  .regex(
    /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+))?\s*\))$/
  );
const rgbList = z.string().regex(/^\d{1,3},\s?\d{1,3},\s?\d{1,3}$/);

const ThemeTokensSchema = z.object({
  accent: hexColor,
  accentStrong: hexColor,
  accentGlow: glowColor,
  accentStrongRgb: rgbList,
  panelInk: hexColor,
  gold: hexColor,
  goldDeep: hexColor,
  goldBright: hexColor,
  goldPale: hexColor,
  borderStrong: hexColor,
  success: hexColor,
  bgPage: hexColor,
  bgCard: hexColor,
  bgRaised: hexColor,
  bgSunken: hexColor,
});

const clamp = (min: number, max: number, fallback: number) =>
  z.number().min(min).max(max).catch(fallback);
const clampNull = (min: number, max: number) =>
  z.number().min(min).max(max).nullable().catch(null);

export const ThemeConfigSchema = z.object({
  version: z.literal(1).catch(1),
  updatedAt: z.number().nonnegative().catch(0),
  wallpaper: z
    .object({
      kind: z.enum(["none", "image", "video"]).catch("none"),
      src: nullableUrl,
      poster: nullableUrl,
      presetId: z.string().max(128).nullable().catch(null),
      focalX: clamp(0, 100, 50),
      focalY: clamp(0, 100, 50),
      mobileFocalX: clampNull(0, 100),
      mobileFocalY: clampNull(0, 100),
      visibility: clamp(0.2, 1, 0.7),
      blur: clamp(0, 20, 0),
      videoOnMobile: z.boolean().catch(false),
    })
    .catch(() => defaultWallpaper()),
  palette: z
    .object({
      mode: z
        .union([z.literal("auto"), z.enum(["green", "blue", "purple", "yellow", "pink"])])
        .catch("green"),
      auto: ThemeTokensSchema.nullable().catch(null),
    })
    .catch(() => ({ mode: "green" as const, auto: null })),
  surface: z
    .object({ opacity: clamp(0.55, 0.98, 0.82) })
    .catch(() => ({ opacity: 0.82 })),
  portraitUrl: nullableUrl,
  portraitFocalX: clampNull(0, 100),
  portraitFocalY: clampNull(0, 100),
});

function defaultWallpaper(): ThemeWallpaper {
  return {
    kind: "none",
    src: null,
    poster: null,
    presetId: null,
    focalX: 50,
    focalY: 50,
    mobileFocalX: null,
    mobileFocalY: null,
    visibility: 0.7,
    blur: 0,
    videoOnMobile: false,
  };
}

export function defaultThemeConfig(colorKey: ThemeColorKey = "green"): ThemeConfig {
  return {
    version: 1,
    updatedAt: 0,
    wallpaper: defaultWallpaper(),
    palette: { mode: colorKey, auto: null },
    surface: { opacity: 0.82 },
    portraitUrl: null,
    portraitFocalX: null,
    portraitFocalY: null,
  };
}

export const THEME_STORAGE_KEY = "life-game-theme-v1";
export const DEFAULT_PORTRAIT_URL =
  "/art-packs/legacy-lifeos/life-game/profile-panel-v2.png";

export function resolveTokens(config: ThemeConfig): ThemeTokens {
  if (config.palette.mode === "auto" && config.palette.auto) {
    return config.palette.auto;
  }
  const preset = THEME_TOKENS[
    config.palette.mode === "auto" ? "green" : config.palette.mode
  ];
  return preset;
}

export function applyTheme(config: ThemeConfig, root?: HTMLElement | null) {
  const el =
    root ??
    (typeof document !== "undefined" ? document.documentElement : null);
  if (!el) return;
  const tokens = resolveTokens(config);
  if (typeof document !== "undefined" && el === document.documentElement) {
    // The inline bootstrap only covers the first paint. Its wallpaper rules can
    // otherwise survive a switch back to a solid background.
    document.getElementById("theme-init")?.remove();
    const chrome = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (chrome) chrome.content = tokens.bgPage;
  }
  el.style.setProperty("--accent", tokens.accent);
  el.style.setProperty("--accent-strong", tokens.accentStrong);
  el.style.setProperty("--accent-glow", tokens.accentGlow);
  el.style.setProperty("--accent-strong-rgb", tokens.accentStrongRgb);
  el.style.setProperty("--bg-panel-ink", tokens.panelInk);
  el.style.setProperty("--gold", tokens.gold);
  el.style.setProperty("--gold-deep", tokens.goldDeep);
  el.style.setProperty("--gold-bright", tokens.goldBright);
  el.style.setProperty("--gold-pale", tokens.goldPale);
  el.style.setProperty("--border-strong", tokens.borderStrong);
  el.style.setProperty("--success", tokens.success);
  const wp = config.wallpaper;
  const wallpaperOn = wp.kind !== "none" && !!wp.src;
  el.style.setProperty("--surface-opacity", String(config.surface.opacity));
  const mix = (v: string) =>
    `color-mix(in srgb, ${v} calc(var(--surface-opacity) * 100%), transparent)`;
  el.style.setProperty("--bg", tokens.bgPage);
  el.style.setProperty("--bg-page", tokens.bgPage);
  el.style.setProperty("--bg-card", wallpaperOn ? mix(tokens.bgCard) : tokens.bgCard);
  el.style.setProperty("--bg-raised", wallpaperOn ? mix(tokens.bgRaised) : tokens.bgRaised);
  el.style.setProperty("--bg-elevated", wallpaperOn ? mix(tokens.bgCard) : tokens.bgCard);
  el.style.setProperty("--bg-sunken", tokens.bgSunken);
  el.style.setProperty("--bg-panel", wallpaperOn ? mix(tokens.bgCard) : tokens.bgCard);
  el.dataset.wallpaper = wallpaperOn ? "on" : "off";
  el.style.setProperty("--wallpaper-blur", `${wp.blur}px`);
  el.style.setProperty("--wallpaper-wash", String(1 - wp.visibility));
  el.dataset.themeColor =
    config.palette.mode === "auto" ? "auto" : config.palette.mode;
}

export function loadLocalTheme(): ThemeConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return null;
    return ThemeConfigSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveLocalTheme(config: ThemeConfig) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(config));
  } catch {}
}

"use client";

import type { ReactNode } from "react";

export type PixelPanelVariant = "wood" | "parchment" | "dark" | "green";
export type PixelButtonVariant =
  | "gold"
  | "green"
  | "wood"
  | "parchment"
  | "red";
export type PixelBarTone = "gold" | "green" | "sky" | "red";

export const PIXEL_ASCII_FONT_STYLE = {
  fontVariantNumeric: "tabular-nums",
} as const;

const PANEL_VARIANT_CLASSES: Record<PixelPanelVariant, string> = {
  wood: "rounded-3xl border border-white/85 bg-[#fffaf0]/92 text-[#3a2617] backdrop-blur-xl shadow-[0_18px_42px_-12px_rgba(61,40,23,0.24),inset_0_1px_0_rgba(255,255,255,0.95)]",
  parchment:
    "rounded-2xl border border-[#ebd9bc] bg-[#fffdf8] text-[#3a2617] shadow-[0_6px_16px_-6px_rgba(78,52,26,0.12)]",
  dark: "rounded-2xl border border-white/15 bg-[#362519]/88 text-[#fff8ee] backdrop-blur-xl shadow-[0_14px_34px_-10px_rgba(24,14,7,0.4)]",
  green:
    "rounded-2xl border border-[#bde3c2] bg-[#effaf0]/95 text-[#1f4d28] shadow-[0_8px_20px_-8px_rgba(38,108,52,0.2)]",
};

export function PixelPanel({
  children,
  variant = "wood",
  className = "",
  rivets = false,
  testId,
  ariaLabel,
}: {
  children: ReactNode;
  variant?: PixelPanelVariant;
  className?: string;
  rivets?: boolean;
  testId?: string;
  ariaLabel?: string;
}) {
  void rivets;
  const hasExplicitPosition = /\b(fixed|absolute|sticky|static)\b/.test(
    className,
  );
  return (
    <div
      data-testid={testId}
      aria-label={ariaLabel}
      data-panel={variant}
      className={`${hasExplicitPosition ? "" : "relative "}${PANEL_VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </div>
  );
}

export function PixelParchmentCard({
  children,
  className = "",
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={`rounded-2xl border border-[#ebdac0] bg-[#fffdf9] text-[#3a2617] shadow-[0_4px_14px_-6px_rgba(88,58,28,0.14)] transition-shadow hover:shadow-[0_8px_20px_-6px_rgba(88,58,28,0.2)] ${className}`}
    >
      {children}
    </div>
  );
}

const BUTTON_VARIANT_CLASSES: Record<PixelButtonVariant, string> = {
  gold: "rounded-xl border border-[#e3a329] border-b-[3px] border-b-[#c78512] bg-gradient-to-b from-[#ffe082] to-[#f6bd41] text-[#452605] shadow-[0_4px_12px_-4px_rgba(227,163,41,0.5)] hover:brightness-105",
  green:
    "rounded-xl border border-[#45a657] border-b-[3px] border-b-[#328542] bg-gradient-to-b from-[#74d684] to-[#4eb962] text-white shadow-[0_4px_12px_-4px_rgba(78,185,98,0.45)] hover:brightness-105",
  wood: "rounded-xl border border-[#e3d2b8] border-b-[3px] border-b-[#ccb593] bg-[#f7ecdc] text-[#4a321e] hover:bg-[#f0e0c7]",
  parchment:
    "rounded-xl border border-[#e8d9c2] border-b-[3px] border-b-[#d2be9e] bg-white text-[#3d2817] hover:bg-[#fffaf0]",
  red: "rounded-xl border border-[#cf5248] border-b-[3px] border-b-[#ad3a31] bg-gradient-to-b from-[#f3857b] to-[#de5f55] text-white shadow-[0_4px_12px_-4px_rgba(222,95,85,0.4)] hover:brightness-105",
};

export function PixelButton({
  children,
  variant = "wood",
  type = "button",
  className = "",
  disabled = false,
  onClick,
  title,
  ariaLabel,
  ariaPressed,
  testId,
}: {
  children: ReactNode;
  variant?: PixelButtonVariant;
  type?: "button" | "submit" | "reset";
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  testId?: string;
}) {
  return (
    <button
      type={type}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      data-variant={variant}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function PixelKeycap({
  label,
  accent = false,
}: {
  label: string;
  accent?: boolean;
}) {
  return (
    <kbd
      style={PIXEL_ASCII_FONT_STYLE}
      className={`flex h-8 min-w-8 items-center justify-center rounded-lg border border-b-[3px] px-2 text-xs font-bold ${
        accent
          ? "border-[#dca028] border-b-[#be8210] bg-[#ffe082] text-[#452605]"
          : "border-[#dfd0b8] border-b-[#c7b292] bg-white text-[#4a321e]"
      }`}
    >
      {label}
    </kbd>
  );
}

const BAR_LIT_COLORS: Record<PixelBarTone, { fill: string; shade: string }> = {
  gold: { fill: "from-[#ffe082] to-[#f4b73f]", shade: "bg-[#f4b73f]" },
  green: { fill: "from-[#76d887] to-[#4eb962]", shade: "bg-[#4eb962]" },
  sky: { fill: "from-[#7ec8f7] to-[#4aa4e6]", shade: "bg-[#4aa4e6]" },
  red: { fill: "from-[#f48b82] to-[#de5f55]", shade: "bg-[#de5f55]" },
};

export function PixelBar({
  percent,
  segments = 10,
  tone = "green",
  cellHeight = "h-2.5",
}: {
  percent: number;
  segments?: number;
  tone?: PixelBarTone;
  cellHeight?: string;
}) {
  void segments;
  const clamped = Math.max(0, Math.min(100, percent));
  const colors = BAR_LIT_COLORS[tone];

  return (
    <div
      className={`w-full overflow-hidden rounded-full border border-[#e5d5bc] bg-[#efe3cf] p-[2px]`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        style={{ width: `${clamped}%` }}
        className={`${cellHeight} rounded-full bg-gradient-to-r ${colors.fill} transition-all duration-300`}
      />
    </div>
  );
}

export type PixelIconName =
  | "cube"
  | "coin"
  | "bolt"
  | "sun"
  | "sunrise"
  | "sunset"
  | "moon"
  | "eye"
  | "compass"
  | "calendar"
  | "gear"
  | "grid"
  | "pin"
  | "hammer"
  | "bag"
  | "note"
  | "play"
  | "pause"
  | "prev"
  | "next"
  | "speaker"
  | "desk"
  | "ledger"
  | "sofa"
  | "bed"
  | "book"
  | "dumbbell"
  | "tree"
  | "shiba"
  | "heart"
  | "timer"
  | "flame"
  | "check"
  | "plus"
  | "minus"
  | "close"
  | "arrowUpRight"
  | "rotate"
  | "stow"
  | "reset"
  | "alert"
  | "sparkle"
  | "layers"
  | "shop"
  | "lamp"
  | "floorLamp"
  | "frame"
  | "foot"
  | "gramophone"
  | "goldBank"
  | "coffee"
  | "trophy"
  | "rug"
  | "roundRug"
  | "mecha"
  | "cat"
  | "clock"
  | "photos"
  | "bowl"
  | "fountain"
  | "flower"
  | "telescope"
  | "bonsai"
  | "monstera"
  | "corkboard"
  | "bench"
  | "island"
  | "exprDefault"
  | "exprFocus"
  | "exprThinking"
  | "exprSurprised"
  | "exprHappy"
  | "exprTired";

export function PixelIcon({
  name,
  size = 16,
  className = "",
}: {
  name: PixelIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {renderPixelGlyph(name)}
    </svg>
  );
}

function renderPixelGlyph(name: PixelIconName): ReactNode {
  switch (name) {
    case "cube":
      return (
        <>
          <rect x="6" y="1" width="4" height="1" fill="#140c07" />
          <rect x="4" y="2" width="8" height="1" fill="#ffe17d" />
          <rect x="2" y="3" width="12" height="2" fill="#f7cb5e" />
          <rect x="1" y="5" width="7" height="7" fill="#d98d26" />
          <rect x="8" y="5" width="7" height="7" fill="#a86214" />
          <rect x="3" y="12" width="5" height="2" fill="#d98d26" />
          <rect x="8" y="12" width="5" height="2" fill="#a86214" />
          <rect x="6" y="14" width="4" height="1" fill="#140c07" />
        </>
      );
    case "coin":
      return (
        <>
          <rect x="5" y="1" width="6" height="1" fill="#140c07" />
          <rect x="3" y="2" width="10" height="2" fill="#ffe384" />
          <rect x="2" y="4" width="12" height="8" fill="#f7be38" />
          <rect x="3" y="12" width="10" height="2" fill="#c98014" />
          <rect x="5" y="14" width="6" height="1" fill="#140c07" />
          <rect x="7" y="4" width="2" height="8" fill="#fff6c7" />
          <rect x="5" y="5" width="2" height="2" fill="#fff6c7" />
        </>
      );
    case "bolt":
      return (
        <>
          <rect x="8" y="1" width="4" height="3" fill="#ffe169" />
          <rect x="6" y="4" width="5" height="3" fill="#ffd23f" />
          <rect x="3" y="7" width="10" height="2" fill="#ffbe26" />
          <rect x="6" y="9" width="5" height="3" fill="#ffd23f" />
          <rect x="5" y="12" width="3" height="3" fill="#f59e0b" />
        </>
      );
    case "sun":
      return (
        <>
          <rect x="7" y="1" width="2" height="2" fill="#ffe066" />
          <rect x="7" y="13" width="2" height="2" fill="#ffe066" />
          <rect x="1" y="7" width="2" height="2" fill="#ffe066" />
          <rect x="13" y="7" width="2" height="2" fill="#ffe066" />
          <rect x="3" y="3" width="2" height="2" fill="#ffd23f" />
          <rect x="11" y="3" width="2" height="2" fill="#ffd23f" />
          <rect x="3" y="11" width="2" height="2" fill="#ffd23f" />
          <rect x="11" y="11" width="2" height="2" fill="#ffd23f" />
          <rect x="5" y="5" width="6" height="6" fill="#ffbe26" />
          <rect x="6" y="6" width="3" height="3" fill="#fff3b0" />
        </>
      );
    case "sunrise":
      return (
        <>
          <rect x="7" y="2" width="2" height="2" fill="#ffd97d" />
          <rect x="3" y="5" width="2" height="2" fill="#ffb784" />
          <rect x="11" y="5" width="2" height="2" fill="#ffb784" />
          <rect x="5" y="7" width="6" height="4" fill="#ff9e64" />
          <rect x="1" y="11" width="14" height="2" fill="#f7cb5e" />
          <rect x="3" y="14" width="10" height="1" fill="#d98d26" />
        </>
      );
    case "sunset":
      return (
        <>
          <rect x="5" y="4" width="6" height="5" fill="#ff8a3d" />
          <rect x="6" y="5" width="4" height="3" fill="#ffd166" />
          <rect x="1" y="9" width="14" height="2" fill="#ff9d2e" />
          <rect x="2" y="12" width="12" height="2" fill="#c95b2b" />
          <rect x="4" y="14" width="8" height="1" fill="#7a321b" />
        </>
      );
    case "moon":
      return (
        <>
          <rect x="6" y="2" width="5" height="2" fill="#a8d1ff" />
          <rect x="4" y="4" width="4" height="2" fill="#a8d1ff" />
          <rect x="3" y="6" width="3" height="4" fill="#8bb9f0" />
          <rect x="4" y="10" width="4" height="2" fill="#8bb9f0" />
          <rect x="6" y="12" width="6" height="2" fill="#6f9ed8" />
          <rect x="12" y="4" width="2" height="2" fill="#ffe680" />
          <rect x="10" y="7" width="1" height="1" fill="#ffe680" />
        </>
      );
    case "eye":
      return (
        <>
          <rect x="4" y="4" width="8" height="2" fill="#f7ebd2" />
          <rect x="2" y="6" width="12" height="4" fill="#fff8eb" />
          <rect x="4" y="10" width="8" height="2" fill="#f7ebd2" />
          <rect x="6" y="6" width="4" height="4" fill="#2f75ab" />
          <rect x="7" y="7" width="2" height="2" fill="#140c07" />
          <rect x="6" y="6" width="1" height="1" fill="#ffffff" />
        </>
      );
    case "compass":
      return (
        <>
          <rect x="4" y="2" width="8" height="2" fill="#f7cb5e" />
          <rect x="2" y="4" width="12" height="8" fill="#5c3d24" />
          <rect x="4" y="4" width="8" height="8" fill="#f7ebd2" />
          <rect x="4" y="12" width="8" height="2" fill="#d48e1c" />
          <rect x="8" y="5" width="2" height="3" fill="#e06358" />
          <rect x="6" y="8" width="2" height="3" fill="#2f75ab" />
        </>
      );
    case "calendar":
      return (
        <>
          <rect x="4" y="1" width="2" height="2" fill="#f7ebd2" />
          <rect x="10" y="1" width="2" height="2" fill="#f7ebd2" />
          <rect x="2" y="3" width="12" height="3" fill="#e06358" />
          <rect x="2" y="6" width="12" height="8" fill="#f7ebd2" />
          <rect x="4" y="8" width="2" height="2" fill="#593922" />
          <rect x="7" y="8" width="2" height="2" fill="#593922" />
          <rect x="10" y="8" width="2" height="2" fill="#593922" />
          <rect x="4" y="11" width="2" height="2" fill="#d98d26" />
          <rect x="7" y="11" width="2" height="2" fill="#593922" />
        </>
      );
    case "gear":
      return (
        <>
          <rect x="6" y="1" width="4" height="2" fill="#d9c6a8" />
          <rect x="6" y="13" width="4" height="2" fill="#d9c6a8" />
          <rect x="1" y="6" width="2" height="4" fill="#d9c6a8" />
          <rect x="13" y="6" width="2" height="4" fill="#d9c6a8" />
          <rect x="3" y="3" width="10" height="10" fill="#bba584" />
          <rect x="5" y="5" width="6" height="6" fill="#3b2516" />
          <rect x="6" y="6" width="4" height="4" fill="#f7cb5e" />
        </>
      );
    case "grid":
      return (
        <>
          <rect x="2" y="2" width="5" height="5" fill="#f7cb5e" />
          <rect x="9" y="2" width="5" height="5" fill="#62c972" />
          <rect x="2" y="9" width="5" height="5" fill="#5cb8f2" />
          <rect x="9" y="9" width="5" height="5" fill="#e06358" />
        </>
      );
    case "pin":
      return (
        <>
          <rect x="5" y="1" width="6" height="2" fill="#5cb8f2" />
          <rect x="4" y="3" width="8" height="5" fill="#7cd0ff" />
          <rect x="6" y="4" width="4" height="3" fill="#ffffff" />
          <rect x="5" y="8" width="6" height="3" fill="#2f75ab" />
          <rect x="7" y="11" width="2" height="4" fill="#2f75ab" />
        </>
      );
    case "hammer":
      return (
        <>
          <rect x="4" y="2" width="8" height="4" fill="#d9c6a8" />
          <rect x="5" y="3" width="6" height="2" fill="#fff4de" />
          <rect x="7" y="6" width="2" height="8" fill="#c98038" />
          <rect x="7" y="12" width="2" height="2" fill="#8c5830" />
        </>
      );
    case "bag":
      return (
        <>
          <rect x="6" y="1" width="4" height="2" fill="#a8f0b2" />
          <rect x="3" y="3" width="10" height="11" fill="#46a85a" />
          <rect x="3" y="7" width="10" height="2" fill="#275c31" />
          <rect x="7" y="7" width="2" height="3" fill="#f7cb5e" />
          <rect x="4" y="10" width="8" height="3" fill="#62c972" />
        </>
      );
    case "note":
      return (
        <>
          <rect x="7" y="2" width="6" height="2" fill="#ff9e94" />
          <rect x="7" y="4" width="2" height="7" fill="#ff9e94" />
          <rect x="11" y="4" width="2" height="6" fill="#ff9e94" />
          <rect x="4" y="10" width="4" height="3" fill="#ffd1cc" />
          <rect x="9" y="9" width="4" height="3" fill="#ffd1cc" />
        </>
      );
    case "play":
      return (
        <>
          <rect x="4" y="2" width="2" height="12" fill="currentColor" />
          <rect x="6" y="3" width="2" height="10" fill="currentColor" />
          <rect x="8" y="4" width="2" height="8" fill="currentColor" />
          <rect x="10" y="6" width="2" height="4" fill="currentColor" />
          <rect x="12" y="7" width="1" height="2" fill="currentColor" />
        </>
      );
    case "pause":
      return (
        <>
          <rect x="4" y="3" width="3" height="10" fill="currentColor" />
          <rect x="9" y="3" width="3" height="10" fill="currentColor" />
        </>
      );
    case "prev":
      return (
        <>
          <rect x="3" y="3" width="2" height="10" fill="currentColor" />
          <rect x="11" y="3" width="2" height="10" fill="currentColor" />
          <rect x="9" y="4" width="2" height="8" fill="currentColor" />
          <rect x="7" y="6" width="2" height="4" fill="currentColor" />
        </>
      );
    case "next":
      return (
        <>
          <rect x="11" y="3" width="2" height="10" fill="currentColor" />
          <rect x="3" y="3" width="2" height="10" fill="currentColor" />
          <rect x="5" y="4" width="2" height="8" fill="currentColor" />
          <rect x="7" y="6" width="2" height="4" fill="currentColor" />
        </>
      );
    case "speaker":
      return (
        <>
          <rect x="2" y="6" width="3" height="4" fill="#d9c6a8" />
          <rect x="5" y="4" width="2" height="8" fill="#d9c6a8" />
          <rect x="7" y="2" width="2" height="12" fill="#f7ebd2" />
          <rect x="11" y="5" width="1" height="6" fill="#62c972" />
          <rect x="13" y="3" width="1" height="10" fill="#62c972" />
        </>
      );
    case "desk":
      return (
        <>
          <rect x="2" y="2" width="12" height="7" fill="#5cb8f2" />
          <rect x="3" y="3" width="10" height="5" fill="#1b3a54" />
          <rect x="4" y="4" width="5" height="1" fill="#8ce697" />
          <rect x="4" y="6" width="7" height="1" fill="#ffe17d" />
          <rect x="6" y="9" width="4" height="2" fill="#d9c6a8" />
          <rect x="2" y="11" width="12" height="2" fill="#c98038" />
          <rect x="3" y="13" width="2" height="2" fill="#8c5830" />
          <rect x="11" y="13" width="2" height="2" fill="#8c5830" />
        </>
      );
    case "ledger":
      return (
        <>
          <rect x="3" y="2" width="10" height="12" fill="#d9932e" />
          <rect x="5" y="4" width="6" height="8" fill="#f7ebd2" />
          <rect x="7" y="5" width="2" height="6" fill="#c98014" />
          <rect x="6" y="6" width="4" height="1" fill="#c98014" />
          <rect x="6" y="9" width="4" height="1" fill="#c98014" />
        </>
      );
    case "sofa":
      return (
        <>
          <rect x="3" y="4" width="10" height="5" fill="#6285a8" />
          <rect x="1" y="7" width="3" height="5" fill="#466380" />
          <rect x="12" y="7" width="3" height="5" fill="#466380" />
          <rect x="4" y="8" width="8" height="4" fill="#7ea3c7" />
          <rect x="2" y="12" width="2" height="2" fill="#8c5830" />
          <rect x="12" y="12" width="2" height="2" fill="#8c5830" />
        </>
      );
    case "bed":
      return (
        <>
          <rect x="1" y="4" width="2" height="10" fill="#8c5830" />
          <rect x="13" y="7" width="2" height="7" fill="#8c5830" />
          <rect x="3" y="6" width="4" height="3" fill="#fff7e8" />
          <rect x="7" y="7" width="6" height="4" fill="#3a6896" />
          <rect x="3" y="10" width="10" height="2" fill="#c98038" />
        </>
      );
    case "book":
      return (
        <>
          <rect x="2" y="3" width="5" height="10" fill="#f7ebd2" />
          <rect x="9" y="3" width="5" height="10" fill="#efe0c2" />
          <rect x="7" y="4" width="2" height="9" fill="#8c5830" />
          <rect x="3" y="5" width="3" height="1" fill="#7a5b3e" />
          <rect x="3" y="7" width="3" height="1" fill="#7a5b3e" />
          <rect x="10" y="5" width="3" height="1" fill="#7a5b3e" />
          <rect x="10" y="7" width="3" height="1" fill="#7a5b3e" />
        </>
      );
    case "dumbbell":
      return (
        <>
          <rect x="1" y="5" width="2" height="6" fill="#4f5d6b" />
          <rect x="3" y="4" width="2" height="8" fill="#6f8294" />
          <rect x="5" y="7" width="6" height="2" fill="#c7d0d9" />
          <rect x="11" y="4" width="2" height="8" fill="#6f8294" />
          <rect x="13" y="5" width="2" height="6" fill="#4f5d6b" />
        </>
      );
    case "tree":
      return (
        <>
          <rect x="6" y="1" width="4" height="2" fill="#80d95e" />
          <rect x="4" y="3" width="8" height="3" fill="#62bf48" />
          <rect x="2" y="6" width="12" height="4" fill="#469e38" />
          <rect x="7" y="10" width="2" height="5" fill="#8c5830" />
          <rect x="5" y="14" width="6" height="1" fill="#62bf48" />
        </>
      );
    case "shiba":
      return (
        <>
          <rect x="3" y="2" width="3" height="3" fill="#e68a2e" />
          <rect x="10" y="2" width="3" height="3" fill="#e68a2e" />
          <rect x="3" y="5" width="10" height="7" fill="#f09c3e" />
          <rect x="4" y="8" width="8" height="4" fill="#fff6e6" />
          <rect x="5" y="6" width="2" height="2" fill="#140c07" />
          <rect x="9" y="6" width="2" height="2" fill="#140c07" />
          <rect x="7" y="9" width="2" height="1" fill="#140c07" />
          <rect x="4" y="12" width="8" height="2" fill="#d94436" />
          <rect x="7" y="13" width="2" height="2" fill="#ffe169" />
        </>
      );
    case "heart":
      return (
        <>
          <rect x="2" y="3" width="4" height="3" fill="#ff6b6b" />
          <rect x="10" y="3" width="4" height="3" fill="#ff6b6b" />
          <rect x="2" y="5" width="12" height="4" fill="#e04848" />
          <rect x="4" y="9" width="8" height="2" fill="#e04848" />
          <rect x="6" y="11" width="4" height="2" fill="#b82e2e" />
          <rect x="7" y="13" width="2" height="1" fill="#b82e2e" />
          <rect x="3" y="4" width="2" height="2" fill="#ffb8b8" />
        </>
      );
    case "timer":
      return (
        <>
          <rect x="6" y="1" width="4" height="2" fill="#f7cb5e" />
          <rect x="4" y="3" width="8" height="2" fill="#d9c6a8" />
          <rect x="3" y="5" width="10" height="8" fill="#f7ebd2" />
          <rect x="4" y="13" width="8" height="2" fill="#d9c6a8" />
          <rect x="7" y="6" width="2" height="4" fill="#e06358" />
          <rect x="9" y="9" width="2" height="1" fill="#e06358" />
        </>
      );
    case "flame":
      return (
        <>
          <rect x="7" y="1" width="2" height="3" fill="#ffe169" />
          <rect x="5" y="4" width="6" height="4" fill="#ff9d2e" />
          <rect x="3" y="8" width="10" height="5" fill="#e06358" />
          <rect x="6" y="9" width="4" height="4" fill="#ffe169" />
          <rect x="5" y="13" width="6" height="2" fill="#c94035" />
        </>
      );
    case "check":
      return (
        <>
          <rect x="11" y="4" width="2" height="2" fill="currentColor" />
          <rect x="9" y="6" width="2" height="2" fill="currentColor" />
          <rect x="7" y="8" width="2" height="2" fill="currentColor" />
          <rect x="5" y="10" width="2" height="2" fill="currentColor" />
          <rect x="3" y="8" width="2" height="2" fill="currentColor" />
        </>
      );
    case "plus":
      return (
        <>
          <rect x="7" y="3" width="2" height="10" fill="currentColor" />
          <rect x="3" y="7" width="10" height="2" fill="currentColor" />
        </>
      );
    case "minus":
      return <rect x="3" y="7" width="10" height="2" fill="currentColor" />;
    case "close":
      return (
        <>
          <rect x="3" y="3" width="2" height="2" fill="currentColor" />
          <rect x="11" y="3" width="2" height="2" fill="currentColor" />
          <rect x="5" y="5" width="2" height="2" fill="currentColor" />
          <rect x="9" y="5" width="2" height="2" fill="currentColor" />
          <rect x="7" y="7" width="2" height="2" fill="currentColor" />
          <rect x="5" y="9" width="2" height="2" fill="currentColor" />
          <rect x="9" y="9" width="2" height="2" fill="currentColor" />
          <rect x="3" y="11" width="2" height="2" fill="currentColor" />
          <rect x="11" y="11" width="2" height="2" fill="currentColor" />
        </>
      );
    case "arrowUpRight":
      return (
        <>
          <rect x="6" y="3" width="7" height="2" fill="currentColor" />
          <rect x="11" y="3" width="2" height="7" fill="currentColor" />
          <rect x="9" y="5" width="2" height="2" fill="currentColor" />
          <rect x="7" y="7" width="2" height="2" fill="currentColor" />
          <rect x="5" y="9" width="2" height="2" fill="currentColor" />
          <rect x="3" y="11" width="2" height="2" fill="currentColor" />
        </>
      );
    case "rotate":
      return (
        <>
          <rect x="4" y="3" width="7" height="2" fill="currentColor" />
          <rect x="10" y="2" width="2" height="4" fill="currentColor" />
          <rect x="12" y="3" width="1" height="2" fill="currentColor" />
          <rect x="3" y="5" width="2" height="6" fill="currentColor" />
          <rect x="4" y="11" width="8" height="2" fill="currentColor" />
          <rect x="11" y="9" width="2" height="2" fill="currentColor" />
        </>
      );
    case "stow":
      return (
        <>
          <rect x="7" y="2" width="2" height="6" fill="currentColor" />
          <rect x="5" y="6" width="6" height="2" fill="currentColor" />
          <rect x="3" y="10" width="10" height="4" fill="currentColor" />
          <rect x="5" y="11" width="6" height="1" fill="#24160d" />
        </>
      );
    case "reset":
      return (
        <>
          <rect x="5" y="3" width="7" height="2" fill="currentColor" />
          <rect x="3" y="2" width="2" height="5" fill="currentColor" />
          <rect x="11" y="5" width="2" height="6" fill="currentColor" />
          <rect x="4" y="11" width="7" height="2" fill="currentColor" />
        </>
      );
    case "alert":
      return (
        <>
          <rect x="7" y="2" width="2" height="2" fill="#ffe169" />
          <rect x="5" y="4" width="6" height="4" fill="#f7cb5e" />
          <rect x="3" y="8" width="10" height="5" fill="#e06358" />
          <rect x="7" y="5" width="2" height="4" fill="#140c07" />
          <rect x="7" y="10" width="2" height="2" fill="#140c07" />
        </>
      );
    case "sparkle":
      return (
        <>
          <rect x="7" y="1" width="2" height="14" fill="#ffe484" />
          <rect x="1" y="7" width="14" height="2" fill="#ffe484" />
          <rect x="5" y="5" width="6" height="6" fill="#fff7c2" />
        </>
      );
    case "layers":
      return (
        <>
          <rect x="4" y="2" width="8" height="3" fill="#f7cb5e" />
          <rect x="3" y="7" width="10" height="3" fill="#5cb8f2" />
          <rect x="2" y="12" width="12" height="2" fill="#62c972" />
        </>
      );
    case "shop":
      return (
        <>
          <rect x="2" y="2" width="12" height="3" fill="#e06358" />
          <rect x="4" y="2" width="2" height="3" fill="#fff4de" />
          <rect x="8" y="2" width="2" height="3" fill="#fff4de" />
          <rect x="12" y="2" width="2" height="3" fill="#fff4de" />
          <rect x="3" y="5" width="10" height="9" fill="#f7ebd2" />
          <rect x="6" y="8" width="4" height="6" fill="#c98038" />
        </>
      );
    case "lamp":
      return (
        <>
          <rect x="5" y="2" width="6" height="5" fill="#ffe3a3" />
          <rect x="6" y="3" width="4" height="3" fill="#ffbe55" />
          <rect x="7" y="7" width="2" height="5" fill="#8c5830" />
          <rect x="5" y="12" width="6" height="2" fill="#593922" />
        </>
      );
    case "frame":
      return (
        <>
          <rect x="2" y="3" width="12" height="10" fill="#8c5830" />
          <rect x="4" y="5" width="8" height="6" fill="#9cd3ff" />
          <rect x="4" y="9" width="8" height="2" fill="#62bf48" />
          <rect x="9" y="6" width="2" height="2" fill="#ffe169" />
        </>
      );
    case "foot":
      return (
        <>
          <rect x="3" y="3" width="4" height="6" fill="#8ce697" />
          <rect x="4" y="10" width="3" height="2" fill="#62c972" />
          <rect x="9" y="5" width="4" height="6" fill="#8ce697" />
          <rect x="10" y="12" width="3" height="2" fill="#62c972" />
        </>
      );
    case "floorLamp":
      return (
        <>
          <rect x="4" y="1" width="8" height="4" fill="#ffe3a3" />
          <rect x="5" y="2" width="6" height="2" fill="#ffbe55" />
          <rect x="7" y="5" width="2" height="8" fill="#8c5830" />
          <rect x="4" y="13" width="8" height="2" fill="#593922" />
        </>
      );
    case "gramophone":
      return (
        <>
          <rect x="7" y="1" width="6" height="4" fill="#ffe17d" />
          <rect x="9" y="2" width="4" height="2" fill="#d98d26" />
          <rect x="10" y="5" width="2" height="4" fill="#c98014" />
          <rect x="3" y="8" width="9" height="2" fill="#222222" />
          <rect x="5" y="8" width="2" height="1" fill="#e06358" />
          <rect x="2" y="10" width="12" height="4" fill="#704321" />
          <rect x="4" y="11" width="8" height="2" fill="#a86a38" />
        </>
      );
    case "goldBank":
      return (
        <>
          <rect x="6" y="2" width="4" height="2" fill="#ffe17d" />
          <rect x="2" y="4" width="12" height="3" fill="#f7be38" />
          <rect x="2" y="7" width="12" height="6" fill="#d98d26" />
          <rect x="3" y="5" width="10" height="1" fill="#fff3b0" />
          <rect x="7" y="6" width="2" height="3" fill="#140c07" />
          <rect x="3" y="13" width="2" height="2" fill="#a86214" />
          <rect x="11" y="13" width="2" height="2" fill="#a86214" />
        </>
      );
    case "coffee":
      return (
        <>
          <rect x="5" y="2" width="1" height="2" fill="#fff4de" />
          <rect x="9" y="1" width="1" height="3" fill="#fff4de" />
          <rect x="3" y="5" width="8" height="6" fill="#fff7e8" />
          <rect x="4" y="6" width="6" height="2" fill="#6f4321" />
          <rect x="11" y="6" width="2" height="4" fill="#e8d5b5" />
          <rect x="2" y="12" width="12" height="2" fill="#c98038" />
        </>
      );
    case "trophy":
      return (
        <>
          <rect x="4" y="2" width="8" height="5" fill="#ffe17d" />
          <rect x="2" y="3" width="2" height="3" fill="#d98d26" />
          <rect x="12" y="3" width="2" height="3" fill="#d98d26" />
          <rect x="6" y="7" width="4" height="3" fill="#f7be38" />
          <rect x="7" y="10" width="2" height="2" fill="#d98d26" />
          <rect x="4" y="12" width="8" height="3" fill="#704321" />
          <rect x="6" y="3" width="2" height="2" fill="#fff9d6" />
        </>
      );
    case "rug":
      return (
        <>
          <rect x="1" y="3" width="14" height="10" fill="#f7ebd2" />
          <rect x="2" y="4" width="3" height="2" fill="#4f9cd9" />
          <rect x="8" y="4" width="3" height="2" fill="#4f9cd9" />
          <rect x="5" y="6" width="3" height="2" fill="#4f9cd9" />
          <rect x="11" y="6" width="3" height="2" fill="#4f9cd9" />
          <rect x="2" y="8" width="3" height="2" fill="#4f9cd9" />
          <rect x="8" y="8" width="3" height="2" fill="#4f9cd9" />
          <rect x="5" y="10" width="3" height="2" fill="#4f9cd9" />
          <rect x="11" y="10" width="3" height="2" fill="#4f9cd9" />
        </>
      );
    case "roundRug":
      return (
        <>
          <rect x="4" y="2" width="8" height="12" fill="#e6cfa8" />
          <rect x="2" y="4" width="12" height="8" fill="#e6cfa8" />
          <rect x="4" y="4" width="8" height="8" fill="#c99c62" />
          <rect x="6" y="6" width="4" height="4" fill="#fff4de" />
        </>
      );
    case "mecha":
      return (
        <>
          <rect x="4" y="2" width="8" height="5" fill="#e8f3ff" />
          <rect x="5" y="4" width="6" height="2" fill="#5cb8f2" />
          <rect x="7" y="1" width="2" height="2" fill="#ffe169" />
          <rect x="3" y="7" width="10" height="5" fill="#3a6896" />
          <rect x="1" y="8" width="2" height="4" fill="#d9e8f5" />
          <rect x="13" y="8" width="2" height="4" fill="#d9e8f5" />
          <rect x="4" y="12" width="3" height="3" fill="#ffe169" />
          <rect x="9" y="12" width="3" height="3" fill="#ffe169" />
        </>
      );
    case "cat":
      return (
        <>
          <rect x="3" y="2" width="3" height="3" fill="#ffdfba" />
          <rect x="10" y="2" width="3" height="3" fill="#ffdfba" />
          <rect x="2" y="5" width="12" height="8" fill="#fff4de" />
          <rect x="5" y="8" width="2" height="2" fill="#3b2516" />
          <rect x="9" y="8" width="2" height="2" fill="#3b2516" />
          <rect x="7" y="10" width="2" height="1" fill="#ff8f8f" />
        </>
      );
    case "clock":
      return (
        <>
          <rect x="4" y="2" width="8" height="12" fill="#8c5830" />
          <rect x="2" y="4" width="12" height="8" fill="#8c5830" />
          <rect x="4" y="4" width="8" height="8" fill="#fff7e8" />
          <rect x="7" y="5" width="2" height="4" fill="#140c07" />
          <rect x="8" y="8" width="3" height="2" fill="#e06358" />
        </>
      );
    case "photos":
      return (
        <>
          <rect x="2" y="2" width="5" height="5" fill="#fff7e8" />
          <rect x="3" y="3" width="3" height="2" fill="#5cb8f2" />
          <rect x="9" y="2" width="5" height="5" fill="#fff7e8" />
          <rect x="10" y="3" width="3" height="2" fill="#62c972" />
          <rect x="2" y="9" width="5" height="5" fill="#fff7e8" />
          <rect x="3" y="10" width="3" height="2" fill="#f7cb5e" />
          <rect x="9" y="9" width="5" height="5" fill="#fff7e8" />
          <rect x="10" y="10" width="3" height="2" fill="#e06358" />
        </>
      );
    case "bowl":
      return (
        <>
          <rect x="2" y="7" width="5" height="2" fill="#a86214" />
          <rect x="1" y="9" width="7" height="4" fill="#e06358" />
          <rect x="9" y="7" width="5" height="2" fill="#7cd0ff" />
          <rect x="8" y="9" width="7" height="4" fill="#4f9cd9" />
        </>
      );
    case "fountain":
      return (
        <>
          <rect x="7" y="1" width="2" height="4" fill="#80d8ff" />
          <rect x="4" y="4" width="8" height="2" fill="#5cb8f2" />
          <rect x="5" y="6" width="6" height="3" fill="#a6b3bf" />
          <rect x="2" y="9" width="12" height="2" fill="#5cb8f2" />
          <rect x="1" y="11" width="14" height="4" fill="#7c8a96" />
        </>
      );
    case "flower":
      return (
        <>
          <rect x="3" y="2" width="3" height="3" fill="#ffe169" />
          <rect x="10" y="2" width="3" height="3" fill="#d97eff" />
          <rect x="4" y="5" width="1" height="2" fill="#62c972" />
          <rect x="11" y="5" width="1" height="2" fill="#62c972" />
          <rect x="2" y="7" width="12" height="2" fill="#c98038" />
          <rect x="6" y="8" width="3" height="3" fill="#ff7d73" />
          <rect x="1" y="11" width="14" height="3" fill="#8c5830" />
        </>
      );
    case "telescope":
      return (
        <>
          <rect x="3" y="3" width="4" height="2" fill="#ffe17d" />
          <rect x="6" y="4" width="5" height="3" fill="#d98d26" />
          <rect x="10" y="6" width="3" height="2" fill="#7cd0ff" />
          <rect x="7" y="7" width="2" height="4" fill="#593922" />
          <rect x="4" y="11" width="2" height="4" fill="#8c5830" />
          <rect x="10" y="11" width="2" height="4" fill="#8c5830" />
        </>
      );
    case "bonsai":
      return (
        <>
          <rect x="2" y="3" width="6" height="3" fill="#54b349" />
          <rect x="8" y="4" width="6" height="3" fill="#469e38" />
          <rect x="5" y="6" width="3" height="4" fill="#8c5830" />
          <rect x="7" y="7" width="4" height="2" fill="#8c5830" />
          <rect x="3" y="10" width="10" height="4" fill="#4f9cd9" />
          <rect x="4" y="10" width="8" height="1" fill="#8cd1ff" />
        </>
      );
    case "monstera":
      return (
        <>
          <rect x="2" y="2" width="5" height="4" fill="#469e38" />
          <rect x="9" y="2" width="5" height="4" fill="#62bf48" />
          <rect x="4" y="6" width="8" height="3" fill="#2e7d3f" />
          <rect x="7" y="8" width="2" height="2" fill="#8c5830" />
          <rect x="4" y="10" width="8" height="5" fill="#d9c6a8" />
        </>
      );
    case "corkboard":
      return (
        <>
          <rect x="1" y="3" width="14" height="10" fill="#8c5830" />
          <rect x="2" y="4" width="12" height="8" fill="#d9a566" />
          <rect x="3" y="5" width="3" height="3" fill="#ffe169" />
          <rect x="7" y="6" width="3" height="3" fill="#ff9e94" />
          <rect x="10" y="5" width="3" height="2" fill="#8cd1ff" />
        </>
      );
    case "bench":
      return (
        <>
          <rect x="2" y="4" width="12" height="3" fill="#c98038" />
          <rect x="2" y="8" width="12" height="2" fill="#e0a958" />
          <rect x="3" y="10" width="2" height="4" fill="#3b2516" />
          <rect x="11" y="10" width="2" height="4" fill="#3b2516" />
        </>
      );
    case "island":
      return (
        <>
          <rect x="6" y="1" width="4" height="1" fill="#3e4b5b" />
          <rect x="4" y="2" width="8" height="2" fill="#4f5f73" />
          <rect x="2" y="4" width="12" height="2" fill="#63758c" />
          <rect x="4" y="6" width="8" height="4" fill="#f2eadf" />
          <rect x="7" y="7" width="2" height="3" fill="#8b5a36" />
          <rect x="1" y="10" width="14" height="2" fill="#54b349" />
          <rect x="3" y="12" width="7" height="3" fill="#8c5830" />
          <rect x="10" y="11" width="3" height="4" fill="#5cb8f2" />
          <rect x="11" y="12" width="1" height="3" fill="#d9f4ff" />
        </>
      );
    case "exprDefault":
      return (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#ffe1b8" />
          <rect x="4" y="5" width="2" height="3" fill="#140c07" />
          <rect x="10" y="5" width="2" height="3" fill="#140c07" />
          <rect x="6" y="10" width="4" height="2" fill="#c96b4b" />
        </>
      );
    case "exprFocus":
      return (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#d6ecfc" />
          <rect x="3" y="5" width="3" height="1" fill="#140c07" />
          <rect x="10" y="5" width="3" height="1" fill="#140c07" />
          <rect x="4" y="6" width="2" height="2" fill="#1d5e8a" />
          <rect x="10" y="6" width="2" height="2" fill="#1d5e8a" />
          <rect x="6" y="10" width="4" height="2" fill="#140c07" />
        </>
      );
    case "exprThinking":
      return (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#e6dbff" />
          <rect x="6" y="4" width="4" height="2" fill="#59348f" />
          <rect x="9" y="6" width="2" height="2" fill="#59348f" />
          <rect x="7" y="8" width="2" height="2" fill="#59348f" />
          <rect x="7" y="11" width="2" height="2" fill="#59348f" />
        </>
      );
    case "exprSurprised":
      return (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#ffe484" />
          <rect x="7" y="3" width="2" height="6" fill="#a8382f" />
          <rect x="7" y="11" width="2" height="2" fill="#a8382f" />
        </>
      );
    case "exprHappy":
      return (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#c9efc7" />
          <rect x="4" y="6" width="2" height="2" fill="#175927" />
          <rect x="10" y="6" width="2" height="2" fill="#175927" />
          <rect x="3" y="8" width="2" height="2" fill="#ff8f8f" />
          <rect x="11" y="8" width="2" height="2" fill="#ff8f8f" />
          <rect x="5" y="10" width="6" height="2" fill="#175927" />
        </>
      );
    case "exprTired":
      return (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#c7d6f5" />
          <rect x="4" y="4" width="4" height="1" fill="#28356b" />
          <rect x="6" y="5" width="2" height="1" fill="#28356b" />
          <rect x="4" y="6" width="4" height="1" fill="#28356b" />
          <rect x="9" y="8" width="4" height="1" fill="#28356b" />
          <rect x="11" y="9" width="2" height="1" fill="#28356b" />
          <rect x="9" y="10" width="4" height="1" fill="#28356b" />
        </>
      );
  }
}

export function getFurniturePixelIcon(
  category: string,
  itemKey: string,
): PixelIconName {
  const EXACT_MAP: Record<string, PixelIconName> = {
    core_desk_study: "desk",
    core_finance_desk: "ledger",
    core_bookshelf_notes: "book",
    core_lounge_sofa: "sofa",
    core_sleep_bed: "bed",
    core_courtyard_workout: "dumbbell",
    core_courtyard_stroll: "bench",
    decor_checker_rug: "rug",
    decor_round_rug: "roundRug",
    wall_cork_board: "corkboard",
    wall_pixel_art: "frame",
    wall_pixel_clock: "clock",
    wall_photo_grid: "photos",
    decor_window_tree: "tree",
    decor_monstera: "monstera",
    surface_bonsai: "bonsai",
    surface_cube_lamp: "lamp",
    decor_floor_lamp: "floorLamp",
    surface_book_stack: "book",
    decor_shiba_cushion: "shiba",
    decor_dog_bowl: "bowl",
    surface_gramophone: "gramophone",
    surface_gold_bank: "goldBank",
    surface_coffee_set: "coffee",
    surface_mecha_figure: "mecha",
    surface_trophy: "trophy",
    surface_cat_pillow: "cat",
    decor_garden_fountain: "fountain",
    decor_flower_rack: "flower",
    decor_telescope: "telescope",
  };
  if (EXACT_MAP[itemKey]) return EXACT_MAP[itemKey];
  if (category === "lighting") return "lamp";
  if (category === "plant") return "tree";
  if (category === "wall") return "frame";
  if (category === "pet") return "shiba";
  if (category === "outdoor") return "fountain";
  return "cube";
}

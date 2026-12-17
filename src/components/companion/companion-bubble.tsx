"use client";

import { useCallback, useRef, useState } from "react";
import { EnergyNudge } from "@/components/energy/companion";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useCompanionStore, formatMMSS, phaseDurationMs } from "@/stores/companion";
import { useHome3DStore } from "@/stores/home-3d";
import { CompanionSheet } from "./companion-sheet";
import styles from "./companion.module.css";

const STANDALONE_PREFIXES = ["/login", "/onboarding", "/desktop-pet"];
const Y_MIN = 14;
const Y_MAX = 76;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function CompanionBubble({ dockIdle = false }: { dockIdle?: boolean }) {
  const pathname = usePathname();
  const hydrated = useCompanionStore((s) => s.hydrated);
  const config = useCompanionStore((s) => s.config);
  const timer = useCompanionStore((s) => s.timer);
  const banner = useCompanionStore((s) => s.banner);
  const setSheetOpen = useCompanionStore((s) => s.setSheetOpen);
  const dismissBanner = useCompanionStore((s) => s.dismissBanner);
  const updateConfig = useCompanionStore((s) => s.updateConfig);
  const viewMode = useHome3DStore((s) => s.viewMode);
  const viewModeHydrated = useHome3DStore((s) => s.viewModeHydrated);

  const [drag, setDrag] = useState<{ side: "left" | "right"; y: number } | null>(null);
  const dragRef = useRef<{ startY: number; startX: number; moved: boolean } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      dragRef.current = { startY: e.clientY, startX: e.clientX, moved: false };
    },
    [],
  );
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = dragRef.current;
      if (!d) return;
      const dy = e.clientY - d.startY;
      if (!d.moved && Math.abs(dy) < 6 && Math.abs(e.clientX - d.startX) < 6) return;
      d.moved = true;
      // capture only once a real drag begins so taps still click
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      const y = clamp((e.clientY / window.innerHeight) * 100, Y_MIN, Y_MAX);
      const side = e.clientX > window.innerWidth / 2 ? "right" : "left";
      setDrag({ side, y });
    },
    [],
  );
  const onPointerEnd = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d?.moved) {
        const y = clamp((e.clientY / window.innerHeight) * 100, Y_MIN, Y_MAX);
        const side = e.clientX > window.innerWidth / 2 ? "right" : "left";
        updateConfig({ floating: { ...config.floating, side, y } });
      }
      setDrag(null);
    },
    [updateConfig, config.floating],
  );

  const hidden =
    !hydrated ||
    !config.floating.enabled ||
    STANDALONE_PREFIXES.some((r) => pathname.startsWith(r)) ||
    (pathname === "/" && viewModeHydrated && viewMode === "3d");

  if (hidden) {
    return (
      <>
        <CompanionBanner banner={banner} onTap={() => { dismissBanner(); setSheetOpen(true); }} />
        <CompanionSheet />
      </>
    );
  }

  const side = drag?.side ?? config.floating.side;
  const y = clamp(drag?.y ?? config.floating.y, Y_MIN, Y_MAX);
  const active = timer.status === "running" || timer.status === "paused";
  const total = phaseDurationMs(config, timer.phase);
  const frac = active && total > 0 ? clamp(timer.remainingMs / total, 0, 1) : 0;
  // Dock only the untouched default. Keep the timer and user-positioned bubbles floating.
  const docked = dockIdle && !drag && timer.status === "idle" && side === "left" && y === 62;
  const R = 24;
  const C = 2 * Math.PI * R;

  return (
    <>
      <CompanionBanner banner={banner} onTap={() => { dismissBanner(); setSheetOpen(true); }} />
      <EnergyNudge />
      <button
        type="button"
        aria-label="和猫猫聊天"
        title="猫猫问答与陪伴计时"
        className={`${styles.bubble} ${side === "right" ? styles.bubbleRight : ""} ${
          timer.status === "finished" ? styles.bubbleDone : ""
        } ${drag ? styles.bubbleDragging : ""}`}
        data-docked={docked || undefined}
        style={docked ? undefined : { top: `${y}vh` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={() => {
          if (dragRef.current?.moved) return;
          useCompanionStore.getState().setChatOpen(true);
        }}
      >
        <Image
          src="/art-packs/desktop-pet/cat-awake.webp" unoptimized
          alt=""
          width={44}
          height={44}
          className={styles.bubbleHead}
          draggable={false}
        />
        {active ? (
          <svg className={styles.ring} viewBox="0 0 56 56" aria-hidden>
            <circle cx="28" cy="28" r={R} className={styles.ringTrack} />
            <circle
              cx="28"
              cy="28"
              r={R}
              className={`${styles.ringFill} ${timer.phase === "rest" ? styles.ringRest : ""}`}
              strokeDasharray={C}
              strokeDashoffset={C * (1 - frac)}
            />
          </svg>
        ) : null}
        {active || timer.status === "finished" ? (
          <span className={styles.bubbleTime}>{formatMMSS(timer.remainingMs)}</span>
        ) : null}
      </button>
      <CompanionSheet />
    </>
  );
}

function CompanionBanner({
  banner,
  onTap,
}: {
  banner: { phase: "work" | "rest"; round: number } | null;
  onTap: () => void;
}) {
  if (!banner) return null;
  return (
    <button type="button" className={styles.banner} onClick={onTap}>
      <Image
        src="/art-packs/desktop-pet/cat-awake.webp" unoptimized
        alt=""
        width={30}
        height={30}
        className={styles.bannerIcon}
      />
      <span className={styles.bannerText}>
        <strong>{banner.phase === "work" ? "专注结束" : "休息结束"}</strong>
        <span>
          {banner.phase === "work"
            ? `第 ${banner.round} 轮完成，休息一下吧`
            : "准备好继续了吗"}
        </span>
      </span>
    </button>
  );
}

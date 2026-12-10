"use client";

import { useEffect, useState } from "react";
import { useThemeStore } from "@/stores/theme";

export function ThemeBackdrop({ vivid = false }: { vivid?: boolean } = {}) {
  const wallpaper = useThemeStore((s) => s.config.wallpaper);
  const hydrated = useThemeStore((s) => s.hydrated);
  const [isMobileWidth, setIsMobileWidth] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1050px)");
    const update = () => setIsMobileWidth(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait)");
    const update = () => setIsPortrait(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!videoEl) return;
    const onVisibility = () => {
      if (document.hidden) videoEl.pause();
      else void videoEl.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [videoEl]);

  if (!hydrated || wallpaper.kind === "none" || !wallpaper.src) return null;

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData =
    typeof navigator !== "undefined" &&
    (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const still =
    reducedMotion || !!saveData || (isMobileWidth && !wallpaper.videoOnMobile);
  const showVideo = wallpaper.kind === "video" && !still;
  const imageSrc = wallpaper.kind === "video" ? wallpaper.poster : wallpaper.src;
  const focalX =
    isPortrait && wallpaper.mobileFocalX != null
      ? wallpaper.mobileFocalX
      : wallpaper.focalX;
  const focalY =
    isPortrait && wallpaper.mobileFocalY != null
      ? wallpaper.mobileFocalY
      : wallpaper.focalY;
  const style = {
    objectFit: "cover" as const,
    objectPosition: `${focalX}% ${focalY}%`,
    filter: wallpaper.blur > 0 ? `blur(var(--wallpaper-blur))` : undefined,
  };

  return (
    <div
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }}
    >
      {showVideo ? (
        <video
          ref={setVideoEl}
          src={wallpaper.src}
          poster={wallpaper.poster ?? undefined}
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          style={{ width: "100%", height: "100%", ...style }}
        />
      ) : imageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc}
          alt=""
          style={{ width: "100%", height: "100%", ...style }}
        />
      ) : null}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: vivid
            ? "color-mix(in srgb, var(--bg-page) calc(var(--wallpaper-wash, 0.3) * 28%), transparent)"
            : "color-mix(in srgb, var(--bg-page) calc(var(--wallpaper-wash, 0.3) * 100%), transparent)",
        }}
      />
    </div>
  );
}

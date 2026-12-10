"use client";

import { useRef, useState, type PointerEvent } from "react";
import { focalToWindow, windowToFocal, type Focal } from "@/lib/focal";
import styles from "./focal-picker.module.css";

type Props = {
  src: string;
  /** Viewport aspect (w/h) the crop window simulates, e.g. 390/844. */
  aspect: number;
  /** object-position equivalent, 0–100 per axis. */
  value: Focal;
  onChange: (focal: Focal) => void;
  className?: string;
};

export function FocalPicker({ src, aspect, value, onChange, className }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [imgAspect, setImgAspect] = useState<number | null>(null);
  const grabRef = useRef<{ dx: number; dy: number } | null>(null);

  const win = imgAspect ? focalToWindow(value, imgAspect, aspect) : null;

  const apply = (e: PointerEvent<HTMLDivElement>) => {
    const box = boxRef.current;
    if (!box || !imgAspect || !win) return;
    const rect = box.getBoundingClientRect();
    let wx = (e.clientX - rect.left) / rect.width;
    let wy = (e.clientY - rect.top) / rect.height;
    const grab = grabRef.current;
    if (grab) {
      wx -= grab.dx;
      wy -= grab.dy;
    } else {
      wx -= win.w / 2;
      wy -= win.h / 2;
    }
    onChange(windowToFocal(wx, wy, imgAspect, aspect));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (win) {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const inside =
        px >= win.x && px <= win.x + win.w && py >= win.y && py <= win.y + win.h;
      grabRef.current = inside ? { dx: px - win.x, dy: py - win.y } : null;
    }
    apply(e);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return;
    if (!grabRef.current && win) {
      // Dragging started inside the window keeps the grab offset only via
      // pointer capture; treat continued moves as re-centering otherwise.
      grabRef.current = { dx: win.w / 2, dy: win.h / 2 };
    }
    apply(e);
  };

  return (
    <div className={`${styles.picker} ${className ?? ""}`}>
      <div
        ref={boxRef}
        className={styles.stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        role="slider"
        aria-label="裁剪位置"
        aria-valuenow={Math.round(value.x)}
        aria-valuetext={`${Math.round(value.x)}%, ${Math.round(value.y)}%`}
        tabIndex={0}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
          if (!move) return;
          e.preventDefault();
          onChange({
            x: Math.min(100, Math.max(0, value.x + move[0])),
            y: Math.min(100, Math.max(0, value.y + move[1])),
          });
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          draggable={false}
          className={styles.image}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setImgAspect(img.naturalWidth / img.naturalHeight);
            }
          }}
        />
        {win ? (
          <div
            className={styles.crop}
            style={{
              left: `${win.x * 100}%`,
              top: `${win.y * 100}%`,
              width: `${win.w * 100}%`,
              height: `${win.h * 100}%`,
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

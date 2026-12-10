"use client";

import { useRef } from "react";
import styles from "./notes-workspace.module.css";

export function SidebarResize({ side, width, onChange }: { side: "left" | "right"; width: number; onChange: (width: number) => void }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const change = (next: number) => onChange(Math.min(400, Math.max(220, next)));
  return <div
    className={`${styles.resizeHandle} ${side === "left" ? styles.resizeLeft : styles.resizeRight}`}
    role="separator"
    aria-label={side === "left" ? "调整文件树宽度" : "调整信息栏宽度"}
    aria-orientation="vertical"
    aria-valuemin={220}
    aria-valuemax={400}
    aria-valuenow={width}
    tabIndex={0}
    onDoubleClick={() => change(260)}
    onKeyDown={(event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      change(width + (event.key === "ArrowRight" ? 16 : -16) * (side === "left" ? 1 : -1));
    }}
    onPointerDown={(event) => {
      start.current = { x: event.clientX, width };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
    }}
    onPointerMove={(event) => {
      if (start.current) change(start.current.width + (event.clientX - start.current.x) * (side === "left" ? 1 : -1));
    }}
    onPointerUp={() => { start.current = null; }}
    onPointerCancel={() => { start.current = null; }}
    onLostPointerCapture={() => { start.current = null; }}
  />;
}

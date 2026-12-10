"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Sheet, SheetContent, SheetHeader } from "@/components/ui/sheet";
import sheetStyles from "@/components/ui/sheet.module.css";
import styles from "./avatar-crop-dialog.module.css";

const VIEW = 280; // viewport px (CSS)
const OUT = 512; // exported size px
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Local file or image URL to crop. */
  source: { file?: File; url?: string } | null;
  onConfirm: (blob: Blob) => void;
  busy?: boolean;
};

type Loaded = { img: CanvasImageSource; w: number; h: number; cleanup: () => void };

async function loadSource(source: NonNullable<Props["source"]>): Promise<Loaded> {
  if (source.file) {
    if (typeof createImageBitmap === "function") {
      try {
        const bmp = await createImageBitmap(source.file);
        return { img: bmp, w: bmp.width, h: bmp.height, cleanup: () => bmp.close() };
      } catch {
        // Fallback to HTMLImageElement below.
      }
    }
    const objUrl = URL.createObjectURL(source.file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("图片加载失败"));
        el.src = objUrl;
      });
      return { img, w: img.naturalWidth, h: img.naturalHeight, cleanup: () => URL.revokeObjectURL(objUrl) };
    } catch (e) {
      URL.revokeObjectURL(objUrl);
      throw e;
    }
  }
  const url = source.url!;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("图片加载失败"));
    el.src = url;
  });
  return { img, w: img.naturalWidth, h: img.naturalHeight, cleanup: () => {} };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export function AvatarCropDialog({ open, onOpenChange, source, onConfirm, busy }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const zoomRef = useRef(1);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  // base scale so the image covers the viewport at zoom=1
  const base = loaded ? Math.max(VIEW / loaded.w, VIEW / loaded.h) : 1;
  const scale = base * zoom;
  const dw = loaded ? loaded.w * scale : 0;
  const dh = loaded ? loaded.h * scale : 0;

  const clampForZoom = useCallback(
    (ox: number, oy: number, nextZoom: number) => {
      if (!loaded) return { x: 0, y: 0 };
      const ndw = loaded.w * base * nextZoom;
      const ndh = loaded.h * base * nextZoom;
      const maxX = Math.max(0, (ndw - VIEW) / 2);
      const maxY = Math.max(0, (ndh - VIEW) / 2);
      return { x: clamp(ox, -maxX, maxX), y: clamp(oy, -maxY, maxY) };
    },
    [loaded, base],
  );

  const applyZoom = useCallback(
    (rawZoom: number) => {
      const nextZoom = clamp(rawZoom, MIN_ZOOM, MAX_ZOOM);
      zoomRef.current = nextZoom;
      setZoom(nextZoom);
      setOffset((o) => clampForZoom(o.x, o.y, nextZoom));
    },
    [clampForZoom],
  );

  useEffect(() => {
    const pointers = pointersRef.current;
    pointers.clear();
    pinchRef.current = null;
    if (!open || !source) {
      setLoaded(null);
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    setError(null);
    zoomRef.current = 1;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    let objUrl: string | null = null;
    loadSource(source)
      .then((l) => {
        if (cancelled) {
          l.cleanup();
          return;
        }
        setLoaded(l);
        if (source.file) {
          objUrl = URL.createObjectURL(source.file);
          setPreviewUrl(objUrl);
        } else {
          setPreviewUrl(source.url!);
        }
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message || "图片加载失败");
      });
    return () => {
      cancelled = true;
      pointers.clear();
      pinchRef.current = null;
      setLoaded((l) => {
        l?.cleanup();
        return null;
      });
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [open, source]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const pts = pointersRef.current;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = Array.from(pts.values());
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist > 4) {
        pinchRef.current = { startDist: dist, startZoom: zoomRef.current };
      }
    }
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const pts = pointersRef.current;
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pts.size === 2) {
      const [a, b] = Array.from(pts.values());
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (!pinchRef.current && dist > 4) {
        pinchRef.current = { startDist: dist, startZoom: zoomRef.current };
      } else if (pinchRef.current && pinchRef.current.startDist > 4) {
        applyZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
      }
      return;
    }

    if (pts.size === 1) {
      setOffset((o) => clampForZoom(o.x + dx, o.y + dy, zoomRef.current));
    }
  };

  const endPointer = (e: PointerEvent<HTMLDivElement>) => {
    const pts = pointersRef.current;
    pts.delete(e.pointerId);
    if (pts.size < 2) {
      pinchRef.current = null;
    }
  };

  const confirm = async () => {
    if (!loaded) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const left = VIEW / 2 - dw / 2 + offset.x;
    const top = VIEW / 2 - dh / 2 + offset.y;
    ctx.drawImage(
      loaded.img,
      -left / scale,
      -top / scale,
      VIEW / scale,
      VIEW / scale,
      0,
      0,
      OUT,
      OUT,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.92),
    );
    const out =
      blob ??
      (await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.92),
      ));
    if (out) onConfirm(out);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={styles.panel}
        aria-describedby={undefined}
        header={
          <SheetHeader
            title="调整头像"
            left={
              <button type="button" className={sheetStyles.action} onClick={() => onOpenChange(false)}>
                取消
              </button>
            }
            right={
              <button
                type="button"
                className={`${sheetStyles.action} ${sheetStyles.actionStrong}`}
                disabled={!loaded || !!busy}
                onClick={() => void confirm()}
              >
                {busy ? "上传中…" : "保存"}
              </button>
            }
          />
        }
      >
        <Dialog.Title className={`${styles.title} ios-hide-mobile`}>调整头像</Dialog.Title>
        <div
          className={styles.viewport}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onLostPointerCapture={endPointer}
        >
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt=""
              draggable={false}
              className={styles.image}
              style={{
                width: dw,
                height: dh,
                transform: `translate(${VIEW / 2 - dw / 2 + offset.x}px, ${VIEW / 2 - dh / 2 + offset.y}px)`,
              }}
            />
          ) : null}
          <div className={styles.mask} aria-hidden />
        </div>
        <div className={styles.zoomRow}>
          <span className={styles.zoomLabel}>缩放</span>
          <input
            type="range"
            min={100}
            max={300}
            step={1}
            value={Math.round(zoom * 100)}
            className={styles.zoom}
            onChange={(e) => applyZoom(Number(e.target.value) / 100)}
            onInput={(e) => applyZoom(Number((e.target as HTMLInputElement).value) / 100)}
            aria-label="缩放"
          />
          <span className={styles.zoomValue}>{zoom.toFixed(2)}×</span>
        </div>
        {error ? <p className={styles.error}>{error}</p> : null}
        <div className={`${styles.actions} ios-hide-mobile`}>
          <Dialog.Close asChild>
            <button type="button" className={styles.btn}>取消</button>
          </Dialog.Close>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={!loaded || !!busy}
            onClick={() => void confirm()}
          >
            {busy ? "上传中…" : "保存头像"}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

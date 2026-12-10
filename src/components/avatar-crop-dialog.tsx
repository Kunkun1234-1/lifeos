"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Sheet, SheetContent, SheetHeader } from "@/components/ui/sheet";
import sheetStyles from "@/components/ui/sheet.module.css";
import styles from "./avatar-crop-dialog.module.css";

const VIEW = 280; // viewport px (CSS)
const OUT = 512; // exported size px

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Local file or same-origin URL to crop. */
  source: { file?: File; url?: string } | null;
  onConfirm: (blob: Blob) => void;
  busy?: boolean;
};

type Loaded = { img: CanvasImageSource; w: number; h: number; cleanup: () => void };

async function loadSource(source: NonNullable<Props["source"]>): Promise<Loaded> {
  if (source.file) {
    const bmp = await createImageBitmap(source.file);
    return { img: bmp, w: bmp.width, h: bmp.height, cleanup: () => bmp.close() };
  }
  const url = source.url!;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("图片加载失败"));
    el.src = url;
  });
  return { img, w: img.naturalWidth, h: img.naturalHeight, cleanup: () => {} };
}

export function AvatarCropDialog({ open, onOpenChange, source, onConfirm, busy }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const dragRef = useRef<{ px: number; py: number } | null>(null);

  // base scale so the image covers the viewport at zoom=1
  const base = loaded ? Math.max(VIEW / loaded.w, VIEW / loaded.h) : 1;
  const scale = base * zoom;
  const dw = loaded ? loaded.w * scale : 0;
  const dh = loaded ? loaded.h * scale : 0;

  const clampOffset = useCallback(
    (ox: number, oy: number) => {
      const maxX = Math.max(0, (dw - VIEW) / 2);
      const maxY = Math.max(0, (dh - VIEW) / 2);
      return { x: Math.min(maxX, Math.max(-maxX, ox)), y: Math.min(maxY, Math.max(-maxY, oy)) };
    },
    [dw, dh],
  );

  useEffect(() => {
    if (!open || !source) {
      setLoaded(null);
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    setError(null);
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
      setLoaded((l) => {
        l?.cleanup();
        return null;
      });
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [open, source]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { px: e.clientX, py: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    dragRef.current = { px: e.clientX, py: e.clientY };
    setOffset((o) => clampOffset(o.x + dx, o.y + dy));
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const confirm = async () => {
    if (!loaded) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // viewport → canvas scale factor
    // image top-left in viewport coords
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
            onPointerUp={onPointerUp}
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
              value={Math.round(zoom * 100)}
              className={styles.zoom}
              onChange={(e) => {
                const z = Number(e.target.value) / 100;
                setZoom(z);
                if (loaded) {
                  const ndw = loaded.w * base * z;
                  const ndh = loaded.h * base * z;
                  setOffset((o) => ({
                    x: Math.min(Math.max(0, (ndw - VIEW) / 2), Math.max(-Math.max(0, (ndw - VIEW) / 2), o.x)),
                    y: Math.min(Math.max(0, (ndh - VIEW) / 2), Math.max(-Math.max(0, (ndh - VIEW) / 2), o.y)),
                  }));
                }
              }}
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

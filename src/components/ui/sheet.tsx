"use client";

import {
  type CSSProperties,
  createContext,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import styles from "./sheet.module.css";

const SheetCtx = createContext<(open: boolean) => void>(() => {});

export function Sheet({ onOpenChange, ...props }: Dialog.DialogProps) {
  return (
    <SheetCtx.Provider value={onOpenChange ?? (() => {})}>
      <Dialog.Root onOpenChange={onOpenChange} {...props} />
    </SheetCtx.Provider>
  );
}

function useIsMobileSheet() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return mobile;
}

export function SheetHeader({
  title,
  left,
  right,
  className,
  onGrabArea,
}: {
  title: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
  onGrabArea?: (el: HTMLElement | null) => void;
}) {
  return (
    <div className={`${styles.header} ${className ?? ""}`} ref={onGrabArea}>
      <div className={styles.headerSide}>{left}</div>
      <Dialog.Title className={styles.headerTitle}>{title}</Dialog.Title>
      <div className={`${styles.headerSide} ${styles.headerRight}`}>{right}</div>
    </div>
  );
}

export const SheetTitle = Dialog.Title;

export function SheetContent({
  children,
  className,
  header,
  onOpenChange: onOpenChangeProp,
}: {
  children: ReactNode;
  /** Desktop (≥721px) dialog className — e.g. the existing modal style. */
  className?: string;
  header?: ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const ctxOnOpenChange = useContext(SheetCtx);
  const onOpenChange = onOpenChangeProp ?? ctxOnOpenChange;
  const mobile = useIsMobileSheet();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [dragY, setDragY] = useState(0);
  const dragging = useRef<{ startY: number; startT: number; id: number; captured: boolean } | null>(null);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!mobile) return;
    dragging.current = { startY: e.clientY, startT: Date.now(), id: e.pointerId, captured: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragging.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    // Only capture once a real drag starts so taps on header buttons still click.
    if (!d.captured && Math.abs(dy) > 6) {
      d.captured = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // pointer already released
      }
    }
    if (d.captured) setDragY(Math.max(0, dy));
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragging.current;
    if (!d || d.id !== e.pointerId) return;
    dragging.current = null;
    const dy = Math.max(0, e.clientY - d.startY);
    const dt = Math.max(1, Date.now() - d.startT);
    const velocity = dy / dt;
    const h = contentRef.current?.offsetHeight ?? 400;
    setDragY(0);
    if (dy > h * 0.25 || velocity > 0.5) close();
  };

  const grabProps = {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  };

  const cls = `${styles.content} ${mobile ? styles.sheet : ""} ${className ?? ""}`;
  const style: CSSProperties | undefined =
    mobile && dragY > 0
      ? { transform: `translateY(${dragY}px)`, transition: "none" }
      : undefined;

  return (
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay} />
      <Dialog.Content
        ref={contentRef}
        className={cls}
        style={style}
        aria-describedby={undefined}
      >
        {mobile ? (
          <div className={styles.grabZone} {...grabProps}>
            <div className={styles.grabber} />
          </div>
        ) : null}
        {mobile && header ? (
          <div {...grabProps} className={styles.headerDrag}>{header}</div>
        ) : null}
        <div className={styles.body}>{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

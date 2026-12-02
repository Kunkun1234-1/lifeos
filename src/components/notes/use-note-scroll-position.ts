"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

const SCROLL_KEY_PREFIX = "lifeos:notes:scroll:v1:";

function readPosition(noteId: string): number {
  try {
    const value = Number(window.localStorage.getItem(SCROLL_KEY_PREFIX + noteId) ?? "0");
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

function savePosition(noteId: string, value: number) {
  try {
    window.localStorage.setItem(SCROLL_KEY_PREFIX + noteId, String(Math.max(0, Math.round(value))));
  } catch {
    // Reading and scrolling still work if browser storage is unavailable.
  }
}

type ScrollSession = {
  noteId: string;
  pane: HTMLElement;
  target: number;
  restoring: boolean;
  started: boolean;
  frame: number | null;
  timer: number | null;
  observer: ResizeObserver | null;
};

function stopRestoring(session: ScrollSession) {
  session.restoring = false;
  if (session.frame !== null) window.cancelAnimationFrame(session.frame);
  if (session.timer !== null) window.clearTimeout(session.timer);
  session.observer?.disconnect();
  session.frame = null;
  session.timer = null;
  session.observer = null;
}

/** Each mounted document has its own scroll pane and saved position. */
export function useNoteScrollPosition(noteId: string | null) {
  const paneRef = useRef<HTMLElement | null>(null);
  const sessionRef = useRef<ScrollSession | null>(null);

  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!noteId || !pane) return;

    const session: ScrollSession = {
      noteId,
      pane,
      target: readPosition(noteId),
      restoring: true,
      started: false,
      frame: null,
      timer: null,
      observer: null,
    };
    sessionRef.current = session;

    const save = () => {
      if (!session.restoring && sessionRef.current === session) {
        savePosition(noteId, pane.scrollTop);
      }
    };
    // Never fight the reader if they start scrolling before a delayed image loads.
    const interrupt = () => {
      if (session.restoring) stopRestoring(session);
    };
    const interactionEvents = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    pane.addEventListener("scroll", save, { passive: true });
    for (const event of interactionEvents) pane.addEventListener(event, interrupt, { passive: true });
    window.addEventListener("pagehide", save);

    return () => {
      // Scroll events already persist the previous document. Only read the pane
      // while it remains attached; detached DOM elements can report zero.
      if (pane.isConnected) save();
      stopRestoring(session);
      pane.removeEventListener("scroll", save);
      for (const event of interactionEvents) pane.removeEventListener(event, interrupt);
      window.removeEventListener("pagehide", save);
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [noteId]);

  const onEditorReady = useCallback((readyNoteId: string) => {
    const session = sessionRef.current;
    if (!session || session.noteId !== readyNoteId || !session.restoring || session.started) return;
    session.started = true;

    const attempt = () => {
      if (sessionRef.current !== session || !session.restoring) return;
      const { pane, target } = session;
      const maxScroll = Math.max(0, pane.scrollHeight - pane.clientHeight);
      pane.scrollTop = Math.min(target, maxScroll);
      if (maxScroll + 1 >= target) stopRestoring(session);
    };

    // Wait until BlockNote has installed the parsed blocks and the browser has
    // performed layout. If content is still growing, retry on actual resizes.
    session.frame = window.requestAnimationFrame(() => {
      session.frame = window.requestAnimationFrame(() => {
        session.frame = null;
        attempt();
        if (!session.restoring) return;
        if (typeof ResizeObserver !== "undefined") {
          session.observer = new ResizeObserver(attempt);
          for (const child of session.pane.children) session.observer.observe(child);
        }
        // An edited/shortened document may never reach the old offset.
        session.timer = window.setTimeout(() => {
          attempt();
          stopRestoring(session);
        }, 1500);
      });
    });
  }, []);

  return { paneRef, onEditorReady };
}

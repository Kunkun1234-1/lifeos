"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useUpdateNote } from "@/hooks/queries";
import { NoteSaveQueue, type NotePatch } from "@/lib/notes/save-queue";

const PREFIX = "lifeos-note-recovery:";

// There is one persistent notes workspace. Flush its queue before the
// assistant reads the current document or confirms a change.
let activeFlush: (() => Promise<boolean>) | undefined;
export async function flushPendingNotes() {
  if (activeFlush && !await activeFlush()) throw new Error("当前笔记尚未保存，请先重试保存。");
}

export function useNoteAutosave() {
  const { mutateAsync } = useUpdateNote();
  const writeRef = useRef(mutateAsync);
  writeRef.current = mutateAsync;
  const listeners = useRef(new Set<() => void>());
  const restored = useRef(new Set<string>());
  const stored = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [queue] = useState(() => new NoteSaveQueue(
    (id, body) => writeRef.current({ id, body }),
    () => {
      // Retain unsent/in-flight edits across reloads, only for this browser tab.
      const entries = queue.entries();
      const remaining = new Set(entries.map(([id]) => id));
      try {
        for (const [id, patch] of entries) sessionStorage.setItem(PREFIX + id, JSON.stringify(patch));
        for (const id of stored.current) if (!remaining.has(id)) sessionStorage.removeItem(PREFIX + id);
        stored.current = remaining;
      } catch { /* Saving still works when browser storage is unavailable. */ }
      for (const listener of listeners.current) listener();
    },
  ));
  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => { listeners.current.delete(listener); };
  }, []);
  useSyncExternalStore(subscribe, () => queue.version, () => 0);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    return queue.flush();
  }, [queue]);
  const enqueue = useCallback((id: string, patch: NotePatch) => {
    queue.enqueue(id, patch);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void queue.flush(), 600);
  }, [queue]);
  const restore = useCallback((id: string) => {
    if (restored.current.has(id)) return;
    restored.current.add(id);
    try {
      const patch = JSON.parse(sessionStorage.getItem(PREFIX + id) ?? "null");
      if (patch && typeof patch === "object" && !Array.isArray(patch)) enqueue(id, patch);
    } catch { /* Ignore malformed recovery data. */ }
  }, [enqueue]);

  useEffect(() => {
    activeFlush = flush;
    const unload = (event: BeforeUnloadEvent) => {
      if (!queue.dirty) return;
      void flush();
      event.preventDefault();
      event.returnValue = "";
    };
    const hidden = () => { if (document.visibilityState === "hidden") void flush(); };
    const online = () => { if (queue.dirty) void flush(); };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      if (activeFlush === flush) activeFlush = undefined;
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hidden);
      void flush();
    };
  }, [queue, flush]);

  return { queue, enqueue, flush, restore, saving: queue.saving, dirty: queue.dirty, error: queue.error };
}

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Calibration, EnergyToday, EnergyReceipt, Feedback, PickReason } from "@lifeos/contracts/energy";
import { calibrate, rankEnergy, significant, needsRecovery } from "@lifeos/domain/energy";
import { useEnergyEvents } from "@/stores/energy";
import { useCompanionStore } from "@/stores/companion";
import { useHome3DStore } from "@/stores/home-3d";
import { api } from "@/lib/fetcher";
import styles from "./energy.module.css";

const key = ["energy", "today"];
function useController() {
  const qc = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: key, queryFn: ({ signal }) => api<EnergyToday>("/api/energy/today", { signal }),
    refetchInterval: 60000, refetchOnWindowFocus: true, staleTime: 20000,
  });
  const [draft, setDraft] = useState<Calibration>({});
  const [failure, setFailure] = useState(false);
  const [saving, setSaving] = useState(false);
  const [manual, setManual] = useState(0);
  const requested = useEnergyEvents(s => s.diagnosis);
  const pending = useRef<Calibration>({});
  const savingRef = useRef(false);
  const timer = useRef<number>(0);
  const save = useCallback(async function flush() {
    if (savingRef.current || !Object.keys(pending.current).length) return;
    savingRef.current = true;
    setSaving(true);
    const patch = pending.current;
    pending.current = {};
    const previous = qc.getQueryData<EnergyToday>(key);
    try {
      const next = await api<EnergyToday>("/api/energy/calibrate", { method: "POST", json: patch, keepalive: true });
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, next);
      qc.invalidateQueries({ queryKey: ["energy", "report"] });
      if (previous && significant(previous.current, next.current)) useEnergyEvents.setState({ diagnosis: Date.now() });
      setFailure(false);
    } catch {
      setFailure(true);
      void qc.invalidateQueries({ queryKey: key });
    } finally {
      savingRef.current = false;
      setSaving(false);
      setDraft(pending.current);
      if (Object.keys(pending.current).length) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 450);
      }
    }
  }, [qc]);
  useEffect(() => {
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      window.clearTimeout(timer.current);
      void save();
    };
  }, [save]);
  const update = (patch: Calibration) => {
    pending.current = { ...pending.current, ...patch };
    setDraft(d => ({ ...d, ...patch }));
    setFailure(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 450);
  };
  const current = useMemo(() => data && calibrate(data.current, draft), [data, draft]);
  const ranked = useMemo(() => current && data ? rankEnergy(current, data.candidates) : [], [current, data]);
  const recovery = !!current && needsRecovery(current);
  const signature = useMemo(() => JSON.stringify([current, ranked.slice(0, 8).map(r => r.task)]), [current, ranked]);
  const [ai, setAi] = useState<{ signature: string; picks: PickReason[] }>();
  const [busy, setBusy] = useState(false);
  const handled = useRef(0);
  const trigger = Math.max(manual, requested);
  const dirty = saving || !!Object.keys(draft).length;
  useEffect(() => {
    if (!data?.aiEnabled || !ranked.length || dirty) return;
    const storageKey = "lifeos-energy-rank:" + data.userId;
    let last = 0;
    try { last = Number(localStorage.getItem(storageKey)) || 0; } catch {}
    const newDay = new Intl.DateTimeFormat("en-CA", { timeZone: data.timezone }).format(last) !== data.localDate;
    const due = newDay || (Date.now() - last >= 10800000 && data.candidates.some(t => t.createdAt > last));
    if (!due && (trigger <= handled.current || (trigger !== manual && ai?.signature === signature))) return;
    const handle = window.setTimeout(async () => {
      handled.current = trigger;
      try { localStorage.setItem(storageKey, String(Date.now())); } catch {}
      setBusy(true);
      try {
        const result = await api<{ picks: PickReason[] }>("/api/energy/rank-top3", { method: "POST" });
        setAi({ signature, picks: result.picks });
      } catch {
        setAi({ signature, picks: [] });
      } finally {
        setBusy(false);
      }
    }, 3000);
    return () => window.clearTimeout(handle);
  }, [data, dirty, signature, trigger, manual, ranked.length, ai?.signature]);
  const picks = data?.aiEnabled && ai?.signature === signature ? ai.picks : undefined;
  const top = picks?.length ? picks.flatMap(p => {
    const item = ranked.find(r => r.id === p.id);
    return item ? [{ ...item, reason: p.reason }] : [];
  }) : ranked.slice(0, recovery ? 2 : 3);
  return {
    data, current, recovery, top, ranked, update, dirty, failure, isError, refetch,
    sleepDue: data?.sleepDue && !draft.sleepQuality, busy, diagnose: () => setManual(Date.now()),
    source: picks?.length ? "AI 建议" : picks ? "已用即时排序" : "即时排序",
  };
}

const Context = createContext<ReturnType<typeof useController> | null>(null);
export const useEnergy = () => useContext(Context);
export function EnergyProvider({ children }: { children: ReactNode }) {
  const value = useController();
  return <Context.Provider value={value}>{children}<FeedbackToast /></Context.Provider>;
}

export async function sendFeedback(receipt: EnergyReceipt, feedback: Feedback) {
  const path = receipt.focus ? "/api/energy/focus" : `/api/tasks/${receipt.taskId}/energy-feedback`;
  return api<{ abnormal: boolean }>(path, { method: "POST", json: { logId: receipt.logId, taskId: receipt.taskId, feedback } });
}

function FeedbackToast() {
  const qc = useQueryClient();
  const item = useEnergyEvents(s => s.queue[0]);
  const dismiss = useEnergyEvents(s => s.dismiss);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!item) return;
    const id = window.setTimeout(dismiss, 4000);
    return () => window.clearTimeout(id);
  }, [item, dismiss]);
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(""), 3500);
    return () => window.clearTimeout(id);
  }, [error]);
  useEffect(() => {
    const finish = async (deadline: number, minutes: number) => {
      try {
        const result = await api<EnergyReceipt>("/api/energy/focus", { method: "POST", json: { deadline, minutes } });
        const title = sessionStorage.getItem("lifeos-focus-title");
        sessionStorage.removeItem("lifeos-focus-title");
        useEnergyEvents.getState().receive(title ? { ...result, title: title + " · " + result.title } : result);
        void qc.invalidateQueries({ queryKey: ["energy"] });
      } catch { setError("本轮专注未能记录"); }
    };
    const unbind = useCompanionStore.subscribe(({ timer, config }, prev) => {
      if (prev.timer.status === "running" && timer.status === "finished" && timer.phase === "work") {
        void finish(prev.timer.endsAt ?? Date.now(), config.workMinutes);
      }
    });
    const home = useHome3DStore.subscribe((s, prev) => {
      if (prev.pomodoroRunning && s.pomodoroSecondsLeft === 0) void finish(Date.now(), s.pomodoroTotalSeconds / 60);
    });
    return () => { unbind(); home(); };
  }, [qc]);
  if (!item) return error ? <div className={styles.toast} role="alert">{error}</div> : null;
  const choose = async (feedback: Feedback) => {
    dismiss();
    try {
      await sendFeedback(item, feedback);
      await qc.invalidateQueries({ queryKey: ["energy"] });
      useEnergyEvents.setState({ diagnosis: Date.now() });
    } catch { setError("反馈未能保存，仍按预估结算"); }
  };
  return <div key={item.logId} className={styles.toast} role="status">
    <strong>已完成《{item.title}》 · 体感如何？</strong>
    <div>{(["great", "normal", "tired"] as const).map((f, i) =>
      <button type="button" key={f} onClick={() => void choose(f)}>{["优 · 超顺手", "不错 · 符合预期", "劳累 · 很吃力"][i]}</button>)}</div>
    <small>4 秒后按预估结算</small>
  </div>;
}

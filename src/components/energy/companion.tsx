"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCompanionStore } from "@/stores/companion";
import { useEnergyEvents } from "@/stores/energy";
import { isCore, overall } from "@lifeos/domain/energy";
import { api } from "@/lib/fetcher";
import { useEnergy } from "./provider";
import { startWork } from "./plan";
import styles from "./energy.module.css";

const path = "/api/desktop-pet/devices";
type Device = { id: string; deviceName: string; lastSeenAt: string };
export function EnergyDevices() {
  const qc = useQueryClient();
  const [pairing, setPairing] = useState(false);
  const config = useCompanionStore(s => s.config);
  const { data = [], isError } = useQuery({
    queryKey: [path], queryFn: () => api<Device[]>(path), refetchInterval: pairing ? 4000 : false,
    refetchOnWindowFocus: true, staleTime: 0,
  });
  const pair = useMutation({
    mutationFn: () => api<{code:string}>(path, { method: "POST" }),
    onSuccess: ({ code }) => {
      window.location.href = "lifeos-pet://connect?code=" + encodeURIComponent(code);
      setPairing(true);
      window.setTimeout(() => setPairing(false), 90000);
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(path + "?id=" + id, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [path] }),
  });
  return <div className={styles.planner}>
    <div className={styles.head}><strong>精力陪伴</strong>
      <label><input type="checkbox" checked={!!config.energyQuiet} onChange={e => useCompanionStore.getState().updateConfig({ energyQuiet: e.target.checked })} /> 免打扰</label>
    </div>
    <p>桌宠可读取当前精力、时段任务与前三项推荐，提交专注体感。随时可断开。</p>
    <div className={styles.controls}>
      <button type="button" onClick={() => pair.mutate()} disabled={pair.isPending}>连接账户精力状态</button>
      {pairing && <small>请在 90 秒内用桌宠确认连接</small>}
    </div>
    {(isError || pair.isError || revoke.isError) && <small role="alert">未能更新设备连接，请稍后重试</small>}
    {data.map(d => <div key={d.id} className={styles.controls}><span>{d.deviceName} · 上次同步 {new Date(d.lastSeenAt).toLocaleString("zh-CN")}</span>
      <button type="button" onClick={() => revoke.mutate(d.id)}>吊销</button></div>)}
  </div>;
}

type Notice = { kind: "low" | "peak" | "close"; text: string };
export function EnergyNudge() {
  const pathname = usePathname();
  const energy = useEnergy();
  const heavy = useEnergyEvents(s => s.heavyScheduled);
  const timer = useCompanionStore(s => s.timer.status);
  const work = useCompanionStore(s => s.timer.phase === "work");
  const quiet = useCompanionStore(s => s.config.energyQuiet);
  const [notice, setNotice] = useState<Notice>();
  const activity = useRef(Date.now());
  const highSince = useRef<number | null>(null);
  const lastHeavy = useRef(heavy);
  const wasWorking = useRef(false);
  const { current, data, top } = energy ?? {};
  const first = top?.[0]?.task.title;
  const dismiss = () => {
    if (notice && data) localStorage.setItem(`energy-snooze:${data.userId}:${notice.kind}`, String(Date.now() + 5400000));
    setNotice(undefined);
  };
  useEffect(() => {
    const mute = () => { if (document.fullscreenElement) setNotice(undefined); };
    document.addEventListener("fullscreenchange", mute);
    return () => document.removeEventListener("fullscreenchange", mute);
  }, []);
  useEffect(() => {
    if (!current || !data) return;
    const busy = timer === "running" || timer === "paused";
    const started = busy && work && !wasWorking.current;
    wasWorking.current = busy && work;
    const mounted = lastHeavy.current !== heavy;
    lastHeavy.current = heavy;
    if (busy) activity.current = Date.now();
    if (current.mind < 75 || data.minute < 540 || data.minute >= 1080) highSince.current = null;
    else highSince.current ??= Date.now();
    if (quiet || document.fullscreenElement || document.hidden) { setNotice(undefined); return; }
    let next: Notice | undefined;
    const low = Math.min(current.mind, current.body);
    if (low < 25 && (started || mounted)) {
      next = { kind: "low", text: `${current.mind <= current.body ? "思维" : "身体"}只剩 ${low}%，先散步 15 分钟，回来再继续吧。` };
    } else if (!busy && data.minute >= 1290 && (overall(current) < 45 || !data.candidates.some(isCore))) {
      next = { kind: "close", text: `今天完成了 ${data.todayCore} 项核心任务。写两句反思，安心收工吧。` };
    } else if (!busy && data.minute >= 540 && data.minute < 1080 && current.mind >= 75 && first &&
      Date.now() - Math.max(activity.current, highSince.current ?? Date.now(), data.lastCompletion ?? 0) >= 1800000) {
      next = { kind: "peak", text: `思维 ${current.mind}%，趁这段时间推进《${first}》吧。` };
    }
    if (next && Number(localStorage.getItem(`energy-snooze:${data.userId}:${next.kind}`)) < Date.now()) setNotice(next);
    else if (low >= 25 || !busy) setNotice(undefined);
  }, [current, data, first, heavy, quiet, timer, work]);
  if (!notice || quiet || (notice.kind === "close" && pathname === "/review")) return null;
  return <aside className={styles.nudge} role="status">
    <strong>{notice.kind === "low" ? "给自己一点缓冲" : notice.kind === "peak" ? "黄金专注窗口" : "晚间收工"}</strong>
    <p>{notice.text}</p>
    <div className={styles.controls}>
      {notice.kind === "peak" && <button onClick={() => { dismiss(); startWork(first); }}>开始专注</button>}
      {notice.kind === "close" && <Link onClick={dismiss} href="/review">写反思</Link>}
      <button type="button" onClick={dismiss}>稍后</button>
    </div>
  </aside>;
}

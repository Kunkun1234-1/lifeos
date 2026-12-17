"use client";

import { useMemo, useState } from "react";
import { Check, Play, TriangleAlert } from "lucide-react";
import type { Candidate, Energy, EnergyToday } from "@lifeos/contracts/energy";
import { initialProfile, overall, project, settle, baseline } from "@lifeos/domain/energy";
import { buildEntries, formatTime, timeToMinutes } from "@/app/routines/schedule-model";
import type { RoutineDTO } from "@/lib/types";
import { useCompleteCommission, useCompleteTask, useUpdateTask } from "@/hooks/queries";
import { useCompanionStore } from "@/stores/companion";
import { useEnergy } from "./provider";
import styles from "./energy.module.css";

export function startWork(title?: string) {
  const store = useCompanionStore.getState();
  if (store.timer.status === "running" || store.timer.status === "paused") return store.setSheetOpen(true);
  if (store.timer.phase !== "work") store.switchPhase();
  if (title) sessionStorage.setItem("lifeos-focus-title", title);
  else sessionStorage.removeItem("lifeos-focus-title");
  store.start();
  store.setSheetOpen(true);
}

type Block = {
  id: string; title: string; start: number; end: number; tasks: Candidate[]; routine?: RoutineDTO;
};

export function forecastBlocks(data: EnergyToday, date: string, routines: RoutineDTO[], current: Energy) {
  const today = data.localDate === date;
  const scheduled = data.candidates.filter(t => t.scheduledDate === date);
  const blocks: Block[] = [];
  for (const entry of buildEntries(routines, date)) {
    if (entry.start == null || entry.end == null) continue;
    const routine = entry.routine;
    blocks.push({ id: routine.id, title: routine.title, start: entry.start, end: entry.end, routine,
      tasks: scheduled.filter(t => t.routineId === routine.id) });
  }
  for (const task of scheduled) {
    if (task.scheduledStart == null || task.scheduledEnd == null) continue;
    blocks.push({ id: task.id, title: task.title, start: task.scheduledStart, end: task.scheduledEnd, tasks: [task] });
  }
  let at = 360;
  let state = today ? data.curve[0].predicted : baseline(at);
  let reachedNow = false;
  const predict = (minute: number) => today
    ? data.curve[Math.max(0, Math.min(36, Math.round((minute - 360) / 30)))].predicted : baseline(minute);
  return blocks.sort((a, b) => a.start - b.start).map(block => {
    const elapsed = date < data.localDate || (today && block.end <= data.minute);
    if (today && !elapsed && !reachedNow) {
      reachedNow = true;
      at = data.minute;
      state = current;
    }
    const active = today && data.minute >= block.start && data.minute < block.end;
    const done = today && block.tasks.length === 0 && (block.routine?.completedToday || data.coveredRoutines.includes(block.id));
    const start = Math.max(at, block.start);
    const before = project(state, predict(at), predict(start));
    at = Math.max(start, block.end);
    state = project(before, predict(start), predict(at));
    const costs = block.tasks.length ? block.tasks : done ? [] : [initialProfile(block.title, block.routine?.area?.attributeKey)];
    const delta = { mind: 0, body: 0, drive: 0 };
    for (const t of costs) {
      state = settle(state, t);
      delta.mind += t.mindDelta;
      delta.body += t.bodyDelta;
      delta.drive += t.driveDelta;
    }
    const warning = !elapsed && !done && (state.mind < 20 || state.body < 20);
    return { ...block, active, done, elapsed, before: overall(before), after: overall(state), delta, warning };
  });
}

export const signed = (n: number) => n > 0 ? "+" + n : String(n);
export function usePlan(routines: RoutineDTO[], date: string) {
  const energy = useEnergy();
  const data = energy?.data, current = energy?.current;
  return useMemo(() => data && current ? forecastBlocks(data, date, routines, current) : [], [data, current, routines, date]);
}

export function EnergyBlock({ block, compact = false, commissionId }: {
  block: ReturnType<typeof forecastBlocks>[number]; compact?: boolean; commissionId?: string;
}) {
  const commission = useCompleteCommission();
  const complete = useCompleteTask();
  const update = useUpdateTask();
  const { delta, warning, active } = block;
  return <div className={styles.block} data-active={active} data-warning={warning} data-compact={compact}>
    <div className={styles.head}><strong>{formatTime(block.start)}–{formatTime(block.end)} · {block.title}</strong>
      <b>{active ? "进行中 · " : block.elapsed && !block.done ? "原计划 · " : ""}{block.done ? "已完成" : block.before + "% → " + block.after + "%"}</b></div>
    {!block.done && <small>思维 {signed(delta.mind)}　身体 {signed(delta.body)}　动力 {signed(delta.drive)}</small>}
    {block.tasks.map(task => <div className={styles.controls} key={task.id} draggable={!compact}
      onDragStart={e => e.dataTransfer.setData("application/x-lifeos-task", task.id)}>
      <span>{block.routine ? task.title : "预计"} · {task.estimatedMinutes}m</span>
      <button type="button" onClick={() => startWork(task.title)} title="开启番茄钟"><Play size={13} />专注</button>
      <button type="button" onClick={() => complete.mutate(task.id)} disabled={complete.isPending} title="完成任务"><Check size={13} />完成</button>
      {!compact && <button type="button" onClick={() => update.mutate({ id: task.id, schedule: null })}>移出</button>}
    </div>)}
    {commissionId && !block.done && <button type="button" className={styles.action} disabled={commission.isPending}
      onClick={() => commission.mutate(commissionId)}>完成日程</button>}
    {warning && <p><TriangleAlert size={14} />{delta.mind > 0 && delta.body > 0
      ? "恢复后仍可能低于 20%，建议延长休息"
      : `预计 ${formatTime(block.end)} 透支，建议此前休息 20 分钟`}</p>}
    {(update.isError || complete.isError) && <small role="alert">未能更新，请重试</small>}
  </div>;
}

export function Planner({ date, routines }: { date: string; routines: RoutineDTO[] }) {
  const energy = useEnergy();
  const blocks = usePlan(routines, date);
  const update = useUpdateTask();
  const [taskId, setTaskId] = useState("");
  const [routineId, setRoutineId] = useState("");
  const [from, setFrom] = useState("10:00");
  const [until, setUntil] = useState("10:45");
  if (!energy?.data) return null;
  const ranked = energy.ranked.map(r => r.task);
  const selected = ranked.find(t => t.id === taskId) ?? ranked.find(t => !t.scheduledDate) ?? ranked[0];
  const routine = blocks.find(b => b.routine && b.id === routineId);
  const start = timeToMinutes(from), end = timeToMinutes(until);
  return <div className={styles.planner}>
    <div className={styles.head}><strong>精力排程</strong><small>拖至日视图时间轴，或选择时段</small></div>
    {selected && <>
      <div className={styles.controls} draggable onDragStart={e => e.dataTransfer.setData("application/x-lifeos-task", selected.id)}>
        <span className={styles.grip}>⠿</span>
        <select aria-label="待排任务" value={selected.id} onChange={e => setTaskId(e.target.value)}>
          {ranked.map(t => <option key={t.id} value={t.id}>{t.scheduledDate ? "已排 · " : ""}{t.title} · {t.estimatedMinutes}m</option>)}
        </select>
      </div>
      <div className={styles.controls}>
        <select style={{flexBasis: routine ? "130px" : "100%"}} aria-label="挂载日程" value={routine?.id ?? ""} onChange={e => setRoutineId(e.target.value)}>
          <option value="">直接指定时段</option>
          {blocks.filter(b => b.routine).map(b => <option key={b.id} value={b.id}>{formatTime(b.start)} · {b.title}</option>)}
        </select>
        {!routine && <><input aria-label="开始时间" type="time" value={from} onChange={e => setFrom(e.target.value)} />
          <input aria-label="结束时间" type="time" value={until} onChange={e => setUntil(e.target.value)} /></>}
        <button type="button" disabled={update.isPending || (!routine && (start == null || end == null || start >= end))}
          onClick={() => update.mutate({ id: selected.id, schedule: routine ? { scheduledDate: date, routineId: routine.id } :
            { scheduledDate: date, scheduledStart: start, scheduledEnd: end } })}>排入</button>
      </div>
      {update.isError && <p role="alert">未排入，请检查日期和时段</p>}
    </>}
    {blocks.filter(b => !b.elapsed).map(b => <EnergyBlock block={b} key={b.id} />)}
    {blocks.some(b => b.elapsed) && <details className={styles.elapsed}>
      <summary>已过时段 · {blocks.filter(b => b.elapsed).length} 项</summary>
      {blocks.filter(b => b.elapsed).map(b => <EnergyBlock block={b} key={b.id} />)}
    </details>}
  </div>;
}

"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, Footprints, MessagesSquare, Check, Compass, Leaf, RefreshCw, Zap } from "lucide-react";
import { anchors, dimensions, level, overall, presets, isCore } from "@lifeos/domain/energy";
import { useCompleteTask, useUpdateTask } from "@/hooks/queries";
import type { TaskDTO } from "@/lib/types";
import { useEnergy } from "./provider";
import styles from "./energy.module.css";

const labels = { mind: ["思维", "疲惫", "清晰"], body: ["身体", "疲惫", "充沛"], drive: ["动力", "低落", "积极"] };

export function EnergyCapsule({ className }: { className: string }) {
  const energy = useEnergy();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<number>();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const delay = useRef(0);
  const hovered = useRef(false);
  useEffect(() => {
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) { clearTimeout(delay.current); setOpen(false); }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      clearTimeout(delay.current);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);
  if (!energy) return null;
  const { current, update, data } = energy;
  const score = current ? overall(current) : 0;
  const low = dimensions.filter(k => current && current[k] <= 25);
  const last = data?.lastCalibration ? Math.floor((Date.now() - Date.parse(data.lastCalibration)) / 60000) : null;
  return <div ref={root} className={styles.root}
    style={{ "--tone": score >= 70 ? "var(--accent)" : score >= 40 ? "#c89b2b" : "#c95c3c" } as CSSProperties}
    onPointerEnter={e => {
      clearTimeout(delay.current);
      if (e.pointerType === "mouse" && !open) delay.current = window.setTimeout(() => { hovered.current = true; setOpen(true); }, 120);
    }}
    onPointerLeave={e => {
      clearTimeout(delay.current);
      if (e.pointerType === "mouse" && hovered.current) delay.current = window.setTimeout(() => setOpen(false), 260);
    }}
    onKeyDown={e => {
      if (e.key === "Escape") { clearTimeout(delay.current); setOpen(false); button.current?.focus(); }
    }}>
    <button ref={button} className={className} type="button" data-testid="header-energy" aria-expanded={open}
      aria-label={`综合精力 ${current ? score : "加载中"}，校准精力`} onClick={() => {
        clearTimeout(delay.current); hovered.current = false; setOpen(!open);
      }}>
      <Zap size={16} color="var(--tone)" fill="var(--tone)" />
      {current ? <span>{score}%<span className={styles.word}> · {score >= 70 ? "良好" : score >= 40 ? "平稳" : "疲惫"}</span></span> : "—"}
      {!!low.length && <i className={styles.alert} title={low.map(k => labels[k][0]).join("、") + "偏低"} />}
      {energy.failure && <span role="alert">未保存</span>}
    </button>
    <AnimatePresence>
      {open && <motion.div className={styles.pop} role="group" aria-label="精力校准"
        initial={{ opacity: 0, scale: 0.97, y: -3 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.14 }}>
        {!current ? <button type="button" onClick={() => void energy.refetch()}>{energy.isError ? "读取失败，点击重试" : "正在读取…"}</button> :
          <>
            <div className={styles.head}><strong>你现在感觉怎么样？</strong><b>综合 {score}{preview !== undefined && preview !== score ? " → " + preview : " / 100"}</b></div>
            <div className={styles.bar}><i style={{ width: score + "%" }} /></div>
            {dimensions.map(k => {
              const index = level(current[k]) - 1;
              const pick = (i: number) => {
                setPreview(undefined);
                update({ [k]: anchors[Math.max(0, Math.min(4, i))] });
              };
              const at = (e: PointerEvent<HTMLDivElement>) => {
                const rect = e.currentTarget.getBoundingClientRect();
                return Math.max(0, Math.min(4, Math.floor((e.clientX - rect.left) / rect.width * 5)));
              };
              return <div key={k} className={styles.row} data-low={current[k] <= 25}>
                <strong>{labels[k][0]} <small>{current[k]}</small></strong><span>{labels[k][1]}</span>
                <div role="slider" aria-label={labels[k][0]} tabIndex={0} className={styles.dots} aria-valuemin={1} aria-valuemax={5} aria-valuenow={index + 1}
                  onPointerDown={e => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pick(at(e));
                  }}
                  onPointerMove={e => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(at(e));
                    else if (e.pointerType === "mouse") setPreview(overall({ ...current, [k]: anchors[at(e)] }));
                  }}
                  onPointerLeave={() => setPreview(undefined)}
                  onKeyDown={e => {
                    const next = e.key === "ArrowRight" ? index + 1 : e.key === "ArrowLeft" ? index - 1 : /^[1-5]$/.test(e.key) ? Number(e.key) - 1 : null;
                    if (next !== null) { e.preventDefault(); pick(next); }
                  }}>
                  {anchors.map((n, i) => <i key={n} data-active={i === index} />)}
                </div><span>{labels[k][2]}</span>
              </div>;
            })}
            {energy.sleepDue && <div className={styles.sleep}><span>昨晚睡眠</span>
              {(["poor", "normal", "great"] as const).map((q, i) =>
                <button key={q} type="button" onClick={() => update({ sleepQuality: q })}>{["欠佳", "一般", "很好"][i]}</button>)}
            </div>}
            <small role="status">{energy.failure ? "保存失败，已恢复服务器记录" : energy.dirty ? "正在保存…" :
              last == null ? "点击或滑动圆点，自动保存" : `上次校准 · ${!last ? "刚刚" : last < 60 ? last + " 分钟前" : Math.floor(last / 60) + " 小时前"}`}</small>
          </>}
      </motion.div>}
    </AnimatePresence>
  </div>;
}

const modes = { light: "轻耗", medium: "中耗", heavy: "高耗", recharge: "充能", physical: "运动", social: "沟通" };
export function EnergyBadge({ task }: { task: Pick<TaskDTO, "id" | "title" | "energyCategory" | "estimatedMinutes" | "mindDelta" | "bodyDelta" | "driveDelta"> }) {
  const update = useUpdateTask();
  const profile = { ...presets.medium, ...task };
  const mode = profile.energyCategory === "recovery" ? "recharge" : profile.energyCategory === "physical" ? "physical" :
    profile.energyCategory === "social" ? "social" : !isCore(profile) ? "light" : profile.mindDelta <= -20 ? "heavy" : "medium";
  const Icon = mode === "recharge" ? Leaf : mode === "physical" ? Footprints : mode === "social" ? MessagesSquare : Brain;
  return <label className={styles.badge} title={`思维 ${profile.mindDelta} · 身体 ${profile.bodyDelta} · 动力 ${profile.driveDelta}，点击调整`}>
    <Icon size={15} />
    {update.isError ? "重试" : modes[mode]}
    <span className={styles.duration}>{profile.estimatedMinutes} 分钟</span>
    <select aria-label={`调整能耗：${task.title}`} value="" disabled={update.isPending} onChange={e => {
      const energy = presets[e.target.value as keyof typeof presets];
      if (energy) update.mutate({ id: task.id, energy });
    }}>
      <option value="" disabled>调整能耗</option>
      {Object.entries(modes).map(([key, name]) => <option key={key} value={key}>{name} · {presets[key as keyof typeof presets].estimatedMinutes} 分钟</option>)}
    </select>
  </label>;
}

export function EnergyTop({ compact = false }: { compact?: boolean }) {
  const energy = useEnergy();
  const complete = useCompleteTask();
  if (!energy?.data || (!energy.top.length && !energy.recovery)) return null;
  return <section className={styles.top} data-compact={compact} aria-label="精力导航">
    <div className={styles.head}>
      <div className={styles.navigationTitle}>
        <Compass size={32} strokeWidth={1.6} />
        <div><strong>精力导航</strong>
          <small>{energy.recovery ? "当前精力偏低，建议先休息一下" : "根据当前精力和任务进度，推荐接下来适合做的事"}</small>
        </div>
      </div>
      <button type="button" title={energy.source} disabled={energy.busy} onClick={() => energy.data?.aiEnabled ? energy.diagnose() : void energy.refetch()}>
        <RefreshCw size={15} />{energy.busy ? "分析中" : "重新诊断"}
      </button>
    </div>
    <div className={styles.picks}>
      {energy.recovery && <div className={styles.recover}><Leaf size={17} /><div><b>先闭目小憩 20 分钟</b><p>预计思维 +18 · 身体 +15 · 动力 +8</p></div></div>}
      {energy.top.map(({ task, reason }, i) => <div className={styles.pick} key={task.id}>
        <span>{String(i + (energy.recovery ? 2 : 1)).padStart(2, "0")}</span>
        <div><b title={task.title}>{task.title}</b><p>{reason.replace(/^预计 \d+ 分钟，/, "")}</p></div>
        <EnergyBadge task={task} />
        <button type="button" disabled={complete.isPending} aria-label={`完成推荐任务：${task.title}`} onClick={() => complete.mutate(task.id)}><Check size={15} /></button>
      </div>)}
    </div>
    {complete.isError && <small role="alert">未能完成任务，请重试</small>}
  </section>;
}

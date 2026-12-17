"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Minus, Plus } from "lucide-react";
import { Sheet, SheetContent, SheetHeader } from "@/components/ui/sheet";
import {
  useCompanionStore,
  formatMMSS,
  phaseDurationMs,
} from "@/stores/companion";
import { companionNative } from "@/lib/native-companion";
import type { CompanionPhase } from "@/lib/companion";
import styles from "./companion.module.css";

const MIN = 1;
const MAX = 180;

function Stepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });
  const stepBy = useCallback((delta: number) => {
    const { value: v, onChange: cb } = latest.current;
    cb(Math.min(MAX, Math.max(MIN, v + delta)));
  }, []);
  const stop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  const press = useCallback(
    (delta: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      stepBy(delta);
      stop();
      timerRef.current = setInterval(() => stepBy(delta), 140);
    },
    [stepBy, stop],
  );
  useEffect(() => stop, [stop]);

  return (
    <div className={styles.stepper} aria-label={label}>
      <button
        type="button"
        aria-label={`${label}减少`}
        className={styles.stepBtn}
        onPointerDown={press(-1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
      >
        <Minus size={16} />
      </button>
      <span className={styles.stepVal}>{value}</span>
      <button
        type="button"
        aria-label={`${label}增加`}
        className={styles.stepBtn}
        onPointerDown={press(1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

function Toggle({
  on,
  onChange,
  disabled,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={`${styles.toggle} ${on ? styles.toggleOn : ""}`}
      onClick={() => onChange(!on)}
    >
      <span className={styles.toggleThumb} />
    </button>
  );
}

export function CompanionSheet() {
  const open = useCompanionStore((s) => s.sheetOpen);
  const setOpen = useCompanionStore((s) => s.setSheetOpen);
  const config = useCompanionStore((s) => s.config);
  const timer = useCompanionStore((s) => s.timer);
  const updateConfig = useCompanionStore((s) => s.updateConfig);
  const start = useCompanionStore((s) => s.start);
  const pause = useCompanionStore((s) => s.pause);
  const resume = useCompanionStore((s) => s.resume);
  const reset = useCompanionStore((s) => s.reset);
  const switchPhase = useCompanionStore((s) => s.switchPhase);

  const [liveActivities, setLiveActivities] = useState<boolean | null>(null);
  useEffect(() => {
    if (!open) return;
    void companionNative.isSupported().then((s) => setLiveActivities(s.liveActivities));
  }, [open]);

  const total = phaseDurationMs(config, timer.phase);
  const display =
    timer.status === "idle" ? total : timer.remainingMs;
  const frac =
    timer.status === "idle" ? 1 : total > 0 ? Math.max(0, timer.remainingMs / total) : 0;

  const primary = () => {
    if (timer.status === "running") pause();
    else if (timer.status === "paused") resume();
    else start();
  };
  const primaryLabel =
    timer.status === "running"
      ? "暂停"
      : timer.status === "paused"
        ? "继续"
        : timer.status === "finished"
          ? "再开始一段"
          : "开始";

  const setPhase = (phase: CompanionPhase) => {
    if (phase !== timer.phase) switchPhase();
  };

  const toggleNotify = (v: boolean) => {
    if (v) void companionNative.requestNotifications();
    updateConfig({ notify: v });
  };

  const header = (
    <SheetHeader
      title="陪伴计时"
      right={<button type="button" className={styles.navBtn} onClick={() => useCompanionStore.getState().setChatOpen(true)}>问猫猫</button>}
      left={<button type="button" className={styles.navBtn} onClick={() => setOpen(false)}>完成</button>}
    />
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className={styles.sheet} header={header}>
        <div className={styles.tabletHeader}>{header}</div>
        <div className={styles.body}>
          <div className={styles.board}>
            <Image
              src={
                timer.phase === "work"
                  ? "/art-packs/desktop-pet/cat-awake.webp"
                  : "/art-packs/desktop-pet/cat-sleep.webp"
              }
              alt={timer.phase === "work" ? "专注的像素猫" : "熟睡的像素猫"}
              width={144}
              height={107}
              unoptimized
              className={styles.pose}
              priority
            />
            <div className={styles.segWrap}>
              <div className={styles.seg} role="group" aria-label="阶段">
                <button
                  type="button"
                  data-selected={timer.phase === "work" || undefined}
                  onClick={() => setPhase("work")}
                >
                  工作
                </button>
                <button
                  type="button"
                  data-selected={timer.phase === "rest" || undefined}
                  onClick={() => setPhase("rest")}
                >
                  休息
                </button>
              </div>
            </div>
            <div
              className={`${styles.clock} ${timer.status === "finished" ? styles.clockDone : ""}`}
            >
              {formatMMSS(display)}
            </div>
            <div className={styles.progressTrack}>
              <div
                className={`${styles.progressFill} ${timer.phase === "rest" ? styles.progressRest : ""}`}
                style={{ width: `${frac * 100}%` }}
              />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.btnFilled} onClick={primary}>
                {primaryLabel}
              </button>
              <button type="button" className={styles.btnTinted} onClick={reset}>
                重置
              </button>
            </div>
            {timer.status === "finished" ? (
              <button
                type="button"
                className={styles.btnTinted}
                onClick={switchPhase}
              >
                {timer.phase === "work" ? "切到休息" : "切到工作"}
              </button>
            ) : null}
            <p className={styles.footnote}>今日已完成 {timer.round} 轮专注</p>
          </div>

          <p className={styles.groupTitle}>设置</p>
          <div className={styles.group}>
            <div className={styles.row}>
              <span className={styles.rowTitle}>工作时长</span>
              <Stepper
                label="工作时长"
                value={config.workMinutes}
                onChange={(v) => updateConfig({ workMinutes: v })}
              />
              <span className={styles.rowUnit}>分钟</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowTitle}>休息时长</span>
              <Stepper
                label="休息时长"
                value={config.restMinutes}
                onChange={(v) => updateConfig({ restMinutes: v })}
              />
              <span className={styles.rowUnit}>分钟</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowTitle}>灵动岛与锁屏</span>
              <Toggle
                label="灵动岛与锁屏"
                on={config.liveActivity && liveActivities === true}
                disabled={liveActivities !== true}
                onChange={(v) => updateConfig({ liveActivity: v })}
              />
            </div>
            <div className={styles.row}>
              <span className={styles.rowTitle}>结束提醒</span>
              <Toggle label="结束提醒" on={config.notify} onChange={toggleNotify} />
            </div>
            <div className={styles.row}>
              <span className={styles.rowTitle}>悬浮小伙伴</span>
              <Toggle
                label="悬浮小伙伴"
                on={config.floating.enabled}
                onChange={(v) =>
                  updateConfig({ floating: { ...config.floating, enabled: v } })
                }
              />
            </div>
          </div>
          {liveActivities === false ? (
            <p className={styles.footnote}>灵动岛与锁屏需在 LifeOS iOS App 中使用。</p>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

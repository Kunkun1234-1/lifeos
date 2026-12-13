"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import type { HomeZoneId } from "@lifeos/contracts";
import { getHomeZoneMeta } from "@lifeos/domain";
import { buildEntries } from "@/app/routines/schedule-model";
import { useHomeData } from "@/components/homestead/home-data-context";
import {
  PIXEL_ASCII_FONT_STYLE,
  PixelBar,
  PixelButton,
  PixelIcon,
  type PixelIconName,
  PixelPanel,
  PixelParchmentCard,
} from "@/components/homestead/pixel-ui";
import { todayYMD } from "@/lib/date";
import type { CommissionItem } from "@/lib/commissions";
import type {
  DecisionDTO,
  PeriodicTaskFrequency,
  WalletPoolType,
} from "@/lib/types";
import { useHome3DStore } from "@/stores/home-3d";
import {
  selectCurrentTrack,
  useMusicPlayerStore,
} from "@/stores/music-player";

export const ROUTE_LABELS: Record<string, string> = {
  "/tasks": "任务计划",
  "/projects": "项目工坊",
  "/goals": "人生目标",
  "/assets": "财务资产",
  "/rewards": "奖励商店",
  "/gacha": "祈愿召唤",
  "/routines": "日程规划",
  "/notes": "知识库",
  "/review": "成长反思",
  "/habits": "习惯养成",
  "/events": "周期任务",
  "/principles": "人生原则",
  "/decisions": "决策记录",
};

const POOL_LABELS: Record<WalletPoolType, { label: string; color: string }> = {
  living: { label: "每月生活费", color: "text-[#1d5e8a]" },
  savings: { label: "长期储蓄", color: "text-[#1f6b3d]" },
  flexible: { label: "流动自由金", color: "text-[#9c5a12]" },
};

const ZONE_PIXEL_ICONS: Record<HomeZoneId, PixelIconName> = {
  desk_study: "desk",
  finance_desk: "ledger",
  lounge_sofa: "sofa",
  sleep_bed: "bed",
  bookshelf_notes: "book",
  courtyard_workout: "dumbbell",
  courtyard_stroll: "tree",
};

function formatYuan(cents: number): string {
  return `¥${(cents / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ZoneDrawers() {
  const activeZone = useHome3DStore((s) => s.activeZone);
  const closeZone = useHome3DStore((s) => s.closeZone);
  const buildMode = useHome3DStore((s) => s.buildMode);

  useEffect(() => {
    if (!activeZone || buildMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeZone();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeZone, buildMode, closeZone]);

  if (!activeZone || buildMode) return null;

  const meta = getHomeZoneMeta(activeZone);

  return (
    <aside
      data-testid={`zone-drawer-${activeZone}`}
      aria-label={meta.title}
      style={{
        bottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)",
        top: undefined,
      }}
      className="fixed left-3 right-3 z-30 flex h-[52dvh] flex-col sm:left-auto sm:right-4 sm:top-[calc(env(safe-area-inset-top,0px)+76px)] sm:h-auto sm:w-[min(420px,46vw)]"
    >
      <PixelPanel
        variant="wood"
        className="flex h-full flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="border-b border-[#efe2cc] bg-gradient-to-b from-[#fffdf9] to-[#faf2e3] px-5 py-4">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#e3a329] bg-gradient-to-br from-[#ffe28a] to-[#f5bc42] shadow-[0_4px_12px_-3px_rgba(227,163,41,0.45)]">
                <PixelIcon name={ZONE_PIXEL_ICONS[activeZone]} size={20} />
              </span>
              <div>
                <h2 className="text-sm font-bold tracking-tight text-[#3a2617]">
                  {meta.title}
                </h2>
                <p className="mt-0.5 text-xs text-[#7d6249]">
                  {meta.subtitle}
                </p>
              </div>
            </div>

            <PixelButton
              testId="zone-drawer-close"
              variant="parchment"
              onClick={closeZone}
              ariaLabel="关闭抽屉"
              className="h-8 w-8 rounded-full p-0"
            >
              <PixelIcon name="close" size={14} />
            </PixelButton>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Link
              href={meta.defaultRoute}
              data-testid="zone-drawer-fullpage-link"
              className="inline-flex items-center gap-1 rounded-full border border-[#e3a329] border-b-[2px] border-b-[#c78512] bg-gradient-to-b from-[#ffe082] to-[#f6bd41] px-3 py-1 text-xs font-bold text-[#452605] shadow-sm transition hover:brightness-105"
            >
              <span>进入完整页面</span>
              <PixelIcon name="arrowUpRight" size={12} />
            </Link>
            {meta.secondaryRoutes.map((route) => (
              <Link
                key={route}
                href={route}
                className="inline-flex items-center gap-1 rounded-full border border-[#e3d2b8] bg-[#f7ecdc] px-2.5 py-1 text-xs font-semibold text-[#4a321d] transition hover:bg-[#efe0c7]"
              >
                <span>{ROUTE_LABELS[route] ?? route}</span>
                <PixelIcon name="arrowUpRight" size={11} />
              </Link>
            ))}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="sidebar-scroll flex-1 space-y-4 overflow-y-auto p-4">
          <ZoneContent zone={activeZone} />
        </div>
      </PixelPanel>
    </aside>
  );
}

export function ZoneContent({zone,projectId=""}:{zone:HomeZoneId;projectId?:string}) {
  switch(zone) {
    case "desk_study": return <DeskStudyContent projectId={projectId} />;
    case "finance_desk": return <FinanceDeskContent />;
    case "lounge_sofa": return <LoungeSofaContent />;
    case "sleep_bed": return <SleepBedContent />;
    case "bookshelf_notes": return <BookshelfNotesContent />;
    case "courtyard_workout": return <CourtyardWorkoutContent />;
    case "courtyard_stroll": return <CourtyardStrollContent />;
  }
}

function DeskStudyContent({projectId}:{projectId:string}) {
  const {
    tasksTodo,
    projects,
    goals,
    completeTask,
    createTask,
    pendingOps,
  } = useHomeData();
  const companionMode = useHome3DStore((s) => s.companionMode);
  const startPomodoro = useHome3DStore((s) => s.startPomodoro);
  const stopCompanionMode = useHome3DStore((s) => s.stopCompanionMode);
  const pomodoroSecondsLeft = useHome3DStore((s) => s.pomodoroSecondsLeft);
  const triggerBoyReaction = useHome3DStore((s) => s.triggerBoyReaction);

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState(projectId);
  const visibleTasks = selectedProjectId ? tasksTodo.filter(t=>t.projectId===selectedProjectId) : tasksTodo;
  const [showAll,setShowAll] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);

  const handleCompleteTask = async (taskId: string) => {
    setTaskError(null);
    const result = await completeTask(taskId);
    if (!result.ok) {
      setTaskError(result.error ?? "未能完成任务，请重试");
      return;
    }
    triggerBoyReaction("happy", 2.6);
  };

  const handleAddTask = async (event: FormEvent) => {
    event.preventDefault();
    setTaskError(null);
    const res = await createTask({
      title: newTaskTitle,
      projectId: selectedProjectId || null,
      priority: 2,
    });
    if (!res.ok) {
      setTaskError(res.error ?? "创建任务失败");
      return;
    }
    setNewTaskTitle("");
  };

  const activeGoal = useMemo(
    () => goals.find((g) => g.status === "active") ?? goals[0] ?? null,
    [goals],
  );

  return (
    <>
      {/* Pomodoro Focus Box */}
      <PixelPanel variant="dark" rivets={false} className="p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#9a5c14]">
            <PixelIcon name="timer" size={15} />
            <span>沉浸番茄专注</span>
          </div>
          {companionMode === "pomodoro" ? (
            <span
              style={PIXEL_ASCII_FONT_STYLE}
              className="rounded-xl bg-[#3a2617] px-2 py-0.5 text-xs font-bold tabular-nums text-[#fff4de]"
            >
              {String(Math.floor(pomodoroSecondsLeft / 60)).padStart(2, "0")}:
              {String(pomodoroSecondsLeft % 60).padStart(2, "0")}
            </span>
          ) : null}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <PixelButton
            testId="desk-start-pomodoro-25"
            variant="gold"
            onClick={() => startPomodoro(25)}
            className="flex-1 px-3 py-1.5 text-xs"
          >
            开启 25 分钟番茄
          </PixelButton>
          <PixelButton
            testId="desk-start-pomodoro-45"
            variant="wood"
            onClick={() => startPomodoro(45)}
            className="flex-1 px-3 py-1.5 text-xs"
          >
            45 分钟深度
          </PixelButton>
          {companionMode === "pomodoro" ? (
            <PixelButton
              variant="red"
              onClick={stopCompanionMode}
              className="px-2.5 py-1.5 text-xs"
            >
              结束
            </PixelButton>
          ) : null}
        </div>
      </PixelPanel>

      {/* Quick Todo List */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
          待办任务 ({visibleTasks.length})
        </h3>

        <form onSubmit={handleAddTask} className="space-y-2">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="快速添加一条今日待办..."
              
              className="min-w-0 flex-1 rounded-xl border border-[#e2d0b4] bg-white px-3 py-2 text-xs font-bold text-[#2a1a0e] placeholder:text-[#8c7051] focus:outline-none"
            />
            <PixelButton
              type="submit"
              variant="green"
              disabled={pendingOps.task}
              ariaLabel="添加任务"
              className="gap-1 px-3 py-2 text-xs"
            >
              <PixelIcon name="plus" size={12} />
              <span>添加</span>
            </PixelButton>
          </div>

          {projects.length > 0 ? (
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="关联项目"
            >
              <PixelButton
                variant={selectedProjectId === "" ? "gold" : "wood"}
                onClick={() => setSelectedProjectId("")}
                className="px-2 py-1 text-[12px]"
              >
                全部待办
              </PixelButton>
              {projects.map((p) => {
                const active = selectedProjectId === p.id;
                return (
                  <PixelButton
                    key={p.id}
                    variant={active ? "green" : "wood"}
                    onClick={() => setSelectedProjectId(active ? "" : p.id)}
                    className="px-2 py-1 text-[12px]"
                  >
                    {p.title}
                  </PixelButton>
                );
              })}
            </div>
          ) : null}

          {taskError ? (
            <p role="alert" className="text-[12px] font-bold text-[#ad3530]">{taskError}</p>
          ) : null}
        </form>

        <div className="space-y-2">
          {visibleTasks.length === 0 ? (
            <PixelParchmentCard className="p-3 text-center text-xs text-[#6f5034]">
              当前待办已全部清零，去享受生活吧！
            </PixelParchmentCard>
          ) : (
            visibleTasks.slice(0, showAll ? visibleTasks.length : 6).map((task) => (
              <PixelParchmentCard
                key={task.id}
                className="flex items-start gap-2.5 p-2.5"
              >
                <PixelButton
                  testId={`desk-complete-task-${task.id}`}
                  variant="green"
                  disabled={pendingOps.task}
                  onClick={() => void handleCompleteTask(task.id)}
                  ariaLabel={`完成任务 ${task.title}`}
                  className="mt-0.5 h-6 w-6 shrink-0 p-0"
                >
                  <PixelIcon name="check" size={13} />
                </PixelButton>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#2a1a0e]">
                    {task.title}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] font-bold">
                    {task.project ? (
                      <span className="rounded-full bg-[#f2e4cc] px-1.5 py-0.5 leading-none text-[#4a301a]">
                        {task.project.title}
                      </span>
                    ) : null}
                    <span
                      style={PIXEL_ASCII_FONT_STYLE}
                      className="rounded-full bg-[#e3f5e6] px-1.5 py-0.5 leading-none text-[#175927]"
                    >
                      +{task.xpReward} XP
                    </span>
                    <span
                      style={PIXEL_ASCII_FONT_STYLE}
                      className="rounded-full bg-[#fff1c2] px-1.5 py-0.5 leading-none text-[#7a4408]"
                    >
                      +{task.goldReward} G
                    </span>
                  </div>
                </div>
              </PixelParchmentCard>
            ))
          )}
        </div>
        {visibleTasks.length > 6 && (
          <PixelButton onClick={()=>setShowAll(!showAll)} className="w-full py-2 text-xs">
            {showAll ? "收起" : "显示全部待办"}
          </PixelButton>
        )}
      </section>

      {/* Active Projects */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
          项目管理
        </h3>
        <div className="space-y-2">
          {projects.slice(0, 4).map((project) => {
            const pct =
              project.taskCount > 0
                ? Math.round((project.taskDoneCount / project.taskCount) * 100)
                : 0;
            return (
              <PixelPanel
                key={project.id}
                variant="dark"
                rivets={false}
                className="p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-[#fff4de]">
                    {project.title}
                  </span>
                  <span
                    style={PIXEL_ASCII_FONT_STYLE}
                    className="font-bold text-[#8fd3ff]"
                  >
                    {pct}%
                  </span>
                </div>
                <PixelBar
                  percent={pct}
                  segments={10}
                  tone="sky"
                  cellHeight="h-2.5"
                />
              </PixelPanel>
            );
          })}
        </div>
      </section>

      {/* Goal Key Results */}
      {activeGoal ? (
        <section className="space-y-2">
          <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
            目标 KR：{activeGoal.objective}
          </h3>
          <PixelPanel variant="dark" rivets={false} className="space-y-2 p-3">
            {activeGoal.keyResults.slice(0, 3).map((kr) => {
              const pct =
                kr.target > 0
                  ? Math.min(100, Math.round((kr.current / kr.target) * 100))
                  : 0;
              return (
                <div key={kr.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="truncate font-bold text-[#f7ebd2]">
                      {kr.description}
                    </span>
                    <span className="ml-2 shrink-0 font-bold text-[#8ce697]">
                      <span style={PIXEL_ASCII_FONT_STYLE}>
                        {kr.current}/{kr.target}
                      </span>
                      {kr.unit ?? ""}
                    </span>
                  </div>
                  <PixelBar
                    percent={pct}
                    segments={10}
                    tone="green"
                    cellHeight="h-2"
                  />
                </div>
              );
            })}
          </PixelPanel>
        </section>
      ) : null}
    </>
  );
}

function FinanceDeskContent() {
  const {
    gold,
    assets,
    walletTransactions,
    createWalletTransaction,
    pendingOps,
  } = useHomeData();
  const setBuildMode = useHome3DStore((s) => s.setBuildMode);

  const [txType, setTxType] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [necessity, setNecessity] = useState<"essential" | "optional">(
    "essential",
  );
  const [counterparty, setCounterparty] = useState("");
  const [txFeedback, setTxFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setTxFeedback(null);
    const val = Number(amount);
    const res = await createWalletTransaction({
      type: txType,
      amountYuan: val,
      necessity: txType === "expense" ? necessity : undefined,
      counterparty,
    });
    if (!res.ok) {
      setTxFeedback({ ok: false, msg: res.error ?? "记账失败" });
      return;
    }
    setAmount("");
    setCounterparty("");
    setTxFeedback({
      ok: true,
      msg: txType === "income" ? "已记入收入" : "已扣除对应资金池",
    });
  };

  const openHomeShop = () => {
    setBuildMode(true);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent("home3d:open-shop"));
    }, 30);
  };

  return (
    <>
      {/* Gold + 3 Pools */}
      <section className="space-y-2.5">
        <PixelPanel
          variant="dark"
          rivets={false}
          className="flex items-center justify-between px-3 py-2.5"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[#9a5c14]">
            <PixelIcon name="coin" size={16} />
            <span>游戏金币余额</span>
          </div>
          <span
            style={PIXEL_ASCII_FONT_STYLE}
            className="text-sm font-bold text-[#9a5c14]"
          >
            {gold.toLocaleString("zh-CN")} GOLD
          </span>
        </PixelPanel>

        <div className="grid grid-cols-3 gap-2">
          {(["living", "savings", "flexible"] as const).map((poolType) => {
            const pool = assets?.pools.find((p) => p.type === poolType);
            const meta = POOL_LABELS[poolType];
            return (
              <PixelParchmentCard key={poolType} className="p-2.5">
                <div className="text-[12px] font-bold text-[#6f5034]">
                  {meta.label}
                </div>
                <div className={`mt-1 text-xs font-bold ${meta.color}`}>
                  {pool ? formatYuan(pool.balanceCents) : "¥0.00"}
                </div>
              </PixelParchmentCard>
            );
          })}
        </div>
      </section>

      {/* Quick Ledger Form */}
      <PixelPanel variant="dark" rivets={false} className="p-3">
        <h3 className="text-xs font-bold text-[#fff4de]">快捷记一笔</h3>
        <form onSubmit={handleSubmit} className="mt-2.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <PixelButton
              variant={txType === "expense" ? "red" : "wood"}
              onClick={() => setTxType("expense")}
              className="py-1.5 text-xs"
            >
              记录支出
            </PixelButton>
            <PixelButton
              variant={txType === "income" ? "green" : "wood"}
              onClick={() => setTxType("income")}
              className="py-1.5 text-xs"
            >
              记录收入
            </PixelButton>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="金额 (元)"
              
              className="rounded-xl border border-[#e2d0b4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#2a1a0e] placeholder:text-[#8c7051] focus:outline-none"
            />
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="商家或说明"
              
              className="rounded-xl border border-[#e2d0b4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#2a1a0e] placeholder:text-[#8c7051] focus:outline-none"
            />
          </div>

          {txType === "expense" ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="font-bold text-[#cbb89e]">性质：</span>
              <PixelButton
                variant={necessity === "essential" ? "gold" : "wood"}
                onClick={() => setNecessity("essential")}
                className="px-2.5 py-1 text-[12px]"
              >
                必须（生活费）
              </PixelButton>
              <PixelButton
                variant={necessity === "optional" ? "gold" : "wood"}
                onClick={() => setNecessity("optional")}
                className="px-2.5 py-1 text-[12px]"
              >
                非必须（自由金）
              </PixelButton>
            </div>
          ) : null}

          <PixelButton
            type="submit"
            variant="green"
            disabled={pendingOps.wallet}
            className="w-full py-2 text-xs"
          >
            {pendingOps.wallet ? "记账中..." : "确认入账"}
          </PixelButton>

          {txFeedback ? (
            <p
              className={`text-[12px] font-bold ${
                txFeedback.ok ? "text-[#8ce697]" : "text-[#ff9f94]"
              }`}
            >
              {txFeedback.msg}
            </p>
          ) : null}
        </form>
      </PixelPanel>

      {/* Shortcut Actions */}
      <section className="grid grid-cols-2 gap-2">
        <Link
          href="/rewards"
          
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e3d2b8] border-b-[3px] border-b-[#cbb694] bg-[#f7ecdc] px-3 py-2 text-xs font-semibold text-[#4a321d] hover:bg-[#efe0c7]"
        >
          <PixelIcon name="sparkle" size={14} />
          <span>奖励商店</span>
        </Link>
        <PixelButton
          variant="gold"
          onClick={openHomeShop}
          className="gap-1.5 px-3 py-2 text-xs"
        >
          <PixelIcon name="hammer" size={14} />
          <span>家居好物店</span>
        </PixelButton>
      </section>

      {/* Recent Transactions */}
      <section className="space-y-1.5">
        <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
          近期流水
        </h3>
        {walletTransactions.slice(0, 4).map((tx) => (
          <PixelParchmentCard
            key={tx.id}
            className="flex items-center justify-between px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <p className="truncate font-bold text-[#2a1a0e]">
                {tx.counterparty || tx.note || "日常交易"}
              </p>
              <p className="text-[12px] font-bold text-[#6f5034]">
                {tx.type === "income" ? "收入分配" : "支出"}
              </p>
            </div>
            <span
              style={PIXEL_ASCII_FONT_STYLE}
              className={`font-bold ${
                tx.type === "income" ? "text-[#1f6b3d]" : "text-[#a8382f]"
              }`}
            >
              {tx.type === "income" ? "+" : "-"}
              {formatYuan(tx.amountCents)}
            </span>
          </PixelParchmentCard>
        ))}
      </section>
    </>
  );
}

function LoungeSofaContent() {
  const triggerCallShiba = useHome3DStore((s) => s.triggerCallShiba);
  const triggerBoyReaction = useHome3DStore((s) => s.triggerBoyReaction);
  const tracks = useMusicPlayerStore((s) => s.tracks);
  const current = useMusicPlayerStore(selectCurrentTrack);
  const playing = useMusicPlayerStore((s) => s.playing);
  const volume = useMusicPlayerStore((s) => s.volume);
  const play = useMusicPlayerStore((s) => s.play);
  const toggle = useMusicPlayerStore((s) => s.toggle);
  const next = useMusicPlayerStore((s) => s.next);
  const prev = useMusicPlayerStore((s) => s.prev);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const [calledShiba, setCalledShiba] = useState(false);

  const handleCallShiba = () => {
    triggerCallShiba();
    triggerBoyReaction("happy", 2.5);
    setCalledShiba(true);
    window.setTimeout(() => setCalledShiba(false), 2500);
  };

  const volumeSteps = 10;
  const activeVolumeSteps = Math.round(volume * volumeSteps);

  return (
    <>
      {/* Corgi Companion Action */}
      <PixelPanel variant="dark" rivets={false} className="p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-[#ffbe78]">
            <PixelIcon name="shiba" size={16} />
            <span>小柯基陪伴</span>
          </div>
          {calledShiba ? (
            <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#ff9f94]">
              <PixelIcon name="heart" size={12} />
              小柯基正摇尾跑来玩耍！
            </span>
          ) : null}
        </div>
        <PixelButton
          testId="lounge-call-shiba"
          variant="gold"
          onClick={handleCallShiba}
          className="mt-2.5 w-full gap-1.5 py-2 text-xs"
        >
          <PixelIcon name="heart" size={14} />
          <span>召唤小柯基来玩耍</span>
        </PixelButton>
      </PixelPanel>

      {/* Embedded Music Radio */}
      <PixelPanel variant="dark" rivets={false} className="space-y-3 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-[#fff4de]">
            <PixelIcon name="note" size={15} />
            <span>室内音乐电台</span>
          </div>
          <span className="text-[12px] font-bold text-[#cbb89e]">
            {current?.title ?? "未选曲目"}
          </span>
        </div>

        <div className="flex items-center justify-center gap-3">
          <PixelButton
            variant="wood"
            onClick={() => prev()}
            ariaLabel="上一首"
            className="p-2"
          >
            <PixelIcon name="prev" size={14} />
          </PixelButton>
          <PixelButton
            variant="green"
            onClick={() => toggle()}
            ariaLabel={playing ? "暂停音乐" : "播放音乐"}
            className="h-10 w-12"
          >
            <PixelIcon name={playing ? "pause" : "play"} size={16} />
          </PixelButton>
          <PixelButton
            variant="wood"
            onClick={() => next()}
            ariaLabel="下一首"
            className="p-2"
          >
            <PixelIcon name="next" size={14} />
          </PixelButton>
        </div>

        {/* Stepped 10-block pixel volume control (zero round range slider) */}
        <div className="flex items-center gap-2 text-xs text-[#cbb89e]">
          <PixelIcon name="speaker" size={14} />
          <div
            className="flex flex-1 items-center gap-[2px] rounded-xl bg-[#3a2617] p-[2px]"
            role="group"
            aria-label="音量"
          >
            {Array.from({ length: volumeSteps }, (_, idx) => {
              const level = (idx + 1) / volumeSteps;
              const lit = idx < activeVolumeSteps;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setVolume(level)}
                  aria-label={`音量 ${Math.round(level * 100)}%`}
                  
                  className={`h-3 flex-1 transition ${
                    lit ? "bg-[#62c972]" : "bg-[#2f2015] hover:bg-[#493424]"
                  }`}
                />
              );
            })}
          </div>
          <span
            style={PIXEL_ASCII_FONT_STYLE}
            className="w-10 text-right text-[12px] font-bold tabular-nums text-[#f7ebd2]"
          >
            {Math.round(volume * 100)}%
          </span>
        </div>

        <div className="space-y-1.5">
          {tracks.map((track) => {
            const active = track.id === current?.id;
            return (
              <PixelButton
                key={track.id}
                variant={active ? "parchment" : "wood"}
                onClick={() => play(track.id)}
                className="w-full justify-between px-2.5 py-2 text-left text-xs"
              >
                <span className="truncate font-bold">{track.title}</span>
                <span className="ml-2 shrink-0 text-[12px] opacity-80">
                  {track.artist}
                </span>
              </PixelButton>
            );
          })}
        </div>
      </PixelPanel>

      {/* Gacha Shortcut */}
      <Link
        href="/gacha"
        
        className="flex items-center justify-between rounded-2xl border border-[#e3d2b8] border-b-[3px] border-b-[#cbb694] bg-[#f7ecdc] px-3.5 py-3 text-xs font-semibold text-[#4a321d] hover:bg-[#efe0c7]"
      >
        <span className="flex items-center gap-2">
          <PixelIcon name="sparkle" size={14} />
          <span>前往祈愿召唤 · 抽取旅途限定奖励</span>
        </span>
        <PixelIcon name="arrowUpRight" size={14} />
      </Link>
    </>
  );
}

function SleepBedContent() {
  const { routines, commissions, completeRoutine, pendingOps } = useHomeData();
  const companionMode = useHome3DStore((s) => s.companionMode);
  const startNapMode = useHome3DStore((s) => s.startNapMode);
  const stopCompanionMode = useHome3DStore((s) => s.stopCompanionMode);
  const closeZone = useHome3DStore((s) => s.closeZone);

  const [routineError, setRoutineError] = useState(false);
  const today = todayYMD();
  const scheduleItems = useMemo(() => {
    const commissionMap = new Map<string, CommissionItem>(
      (commissions?.items ?? [])
        .filter((it) => it.sourceType === "routine")
        .map((it) => [it.sourceId, it]),
    );
    return buildEntries(routines, today).map(({ routine, meta }) => {
      const commission = commissionMap.get(routine.id);
      return {
        id: routine.id,
        title: routine.title,
        time: meta ? `${meta.startTime}–${meta.endTime}` : "每日例行",
        done: commission?.done ?? routine.completedToday,
        xp: commission?.xp ?? routine.xpReward,
        streak: routine.streakCurrent,
        commissionId: commission?.id,
      };
    });
  }, [commissions?.items, routines, today]);

  return (
    <>
      <PixelPanel variant="dark" rivets={false} className="p-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#9a5c14]">
          <PixelIcon name="moon" size={14} />
          <span>小憩 / 晚安挂机模式</span>
        </div>
        <p className="mt-1 text-[12px] text-[#cbb89e]">
          自动调暗室内主灯并点亮床头暖灯，小男孩躺上床铺陪伴休息。
        </p>
        {companionMode === "nap" ? (
          <PixelButton
            variant="wood"
            onClick={stopCompanionMode}
            className="mt-2.5 w-full py-2 text-xs"
          >
            醒来 · 恢复正常灯光
          </PixelButton>
        ) : (
          <PixelButton
            testId="sleep-start-nap"
            variant="gold"
            onClick={() => {
              startNapMode();
              closeZone();
            }}
            className="mt-2.5 w-full py-2 text-xs"
          >
            开启小憩 / 晚安挂机模式
          </PixelButton>
        )}
      </PixelPanel>

      <section className="space-y-2">
        <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
          今日日程时间轴 ({scheduleItems.length})
        </h3>
        {routineError && <p role="alert" className="text-xs text-red-700">日程打卡未保存，请稍后重试</p>}
        {scheduleItems.length === 0 ? (
          <PixelParchmentCard className="p-3 text-center text-xs text-[#6f5034]">
            今天还没有日程安排，去日程页添加吧。
          </PixelParchmentCard>
        ) : (
          <div className="space-y-2">
            {scheduleItems.map((item) => (
              <PixelParchmentCard
                key={item.id}
                className="flex items-center justify-between gap-2 p-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[12px] font-bold">
                    <span className="text-[#1d5e8a]">{item.time}</span>
                    {item.streak > 0 ? (
                      <span
                        style={PIXEL_ASCII_FONT_STYLE}
                        className="inline-flex items-center gap-0.5 text-[#a86214]"
                      >
                        <PixelIcon name="flame" size={12} />
                        {item.streak}d
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`mt-0.5 truncate text-xs font-bold ${
                      item.done
                        ? "text-[#8c7051] line-through"
                        : "text-[#2a1a0e]"
                    }`}
                  >
                    {item.title}
                  </p>
                </div>

                {item.done ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e3f5e6] px-2 py-1 text-[12px] font-bold text-[#175927]">
                    <PixelIcon name="check" size={12} />
                    已完成
                  </span>
                ) : (
                  <PixelButton
                    variant="green"
                    disabled={pendingOps.routine}
                    onClick={() => {
                      setRoutineError(false);
                      void completeRoutine(item.id, item.commissionId).catch(()=>setRoutineError(true));
                    }}
                    className="shrink-0 px-2.5 py-1 text-[12px]"
                  >
                    打卡{" "}
                    <span style={PIXEL_ASCII_FONT_STYLE} className="ml-1">
                      +{item.xp}XP
                    </span>
                  </PixelButton>
                )}
              </PixelParchmentCard>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function BookshelfNotesContent() {
  const {
    notes,
    reviews,
    createQuickNote,
    createDailyReview,
    pendingOps,
  } = useHomeData();

  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [noteFeedback, setNoteFeedback] = useState<string | null>(null);

  const [mood, setMood] = useState(8);
  const [reviewText, setReviewText] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  const submitNote = async (event: FormEvent) => {
    event.preventDefault();
    setNoteFeedback(null);
    const res = await createQuickNote({
      title: noteTitle,
      body: noteBody,
      kind: "inspiration",
    });
    if (!res.ok) {
      setNoteFeedback(res.error ?? "保存失败");
      return;
    }
    setNoteTitle("");
    setNoteBody("");
    setNoteFeedback("已收入知识库");
  };

  const submitReview = async (event: FormEvent) => {
    event.preventDefault();
    setReviewFeedback(null);
    const res = await createDailyReview({ mood, summary: reviewText });
    if (!res.ok) {
      setReviewFeedback(res.error ?? "保存复盘失败");
      return;
    }
    setReviewText("");
    setReviewFeedback("今日复盘已归档");
  };

  return (
    <>
      <PixelPanel variant="dark" rivets={false} className="p-3">
        <h3 className="text-xs font-bold text-[#fff4de]">随手速记一条灵感</h3>
        <form onSubmit={submitNote} className="mt-2 space-y-2">
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="标题（可选）"
            
            className="w-full rounded-xl border border-[#e2d0b4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#2a1a0e] placeholder:text-[#8c7051] focus:outline-none"
          />
          <textarea
            rows={2}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="写下此刻的想法、摘录或问题..."
            
            className="w-full rounded-xl border border-[#e2d0b4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#2a1a0e] placeholder:text-[#8c7051] focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            {noteFeedback ? (
              <span className="text-[12px] font-bold text-[#8ce697]">
                {noteFeedback}
              </span>
            ) : (
              <span className="text-[12px] text-[#cbb89e]">
                同步至知识库 <span style={PIXEL_ASCII_FONT_STYLE}>/notes</span>
              </span>
            )}
            <PixelButton
              type="submit"
              variant="gold"
              disabled={pendingOps.note}
              className="px-3 py-1.5 text-xs"
            >
              保存笔记
            </PixelButton>
          </div>
        </form>
      </PixelPanel>

      <PixelPanel variant="dark" rivets={false} className="p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#fff4de]">今日复盘心情</h3>
          <span
            style={PIXEL_ASCII_FONT_STYLE}
            className="text-xs font-bold text-[#9a5c14]"
          >
            {mood}/10
          </span>
        </div>
        <div className="mt-2 grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, idx) => idx + 1).map((score) => (
            <button
              key={score}
              type="button"
              onClick={() => setMood(score)}
              style={{ borderRadius: 0, ...PIXEL_ASCII_FONT_STYLE }}
              className={`border border-[#140c07] py-1 text-[12px] font-bold transition ${
                mood === score
                  ? "bg-[#f7cb5e] text-[#261606] shadow-[0_2px_0_#140c07]"
                  : "bg-[#24160d] text-[#cbb89e] hover:bg-[#493424]"
              }`}
            >
              {score}
            </button>
          ))}
        </div>
        <form onSubmit={submitReview} className="mt-2 space-y-2">
          <input
            type="text"
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder="一句话总结今天最值得记住的事..."
            
            className="w-full rounded-xl border border-[#e2d0b4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#2a1a0e] placeholder:text-[#8c7051] focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-[#8ce697]">
              {reviewFeedback ?? `已累计 ${reviews.length} 篇复盘`}
            </span>
            <PixelButton
              type="submit"
              variant="green"
              disabled={pendingOps.review}
              className="px-3 py-1.5 text-xs"
            >
              记录今日复盘
            </PixelButton>
          </div>
        </form>
      </PixelPanel>

      <section className="space-y-1.5">
        <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
          最近编辑笔记 ({notes.length})
        </h3>
        {notes.slice(0, 4).map((note) => (
          <Link key={note.id} href="/notes" className="block">
            <PixelParchmentCard className="p-2.5 hover:bg-[#fff4de]">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-[#2a1a0e]">
                  {note.title || "未命名笔记"}
                </span>
                <span className="shrink-0 rounded-full bg-[#f2e4cc] px-1.5 py-0.5 text-[12px] font-bold leading-none text-[#4a301a]">
                  {note.kind}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-[#5e4228]">
                {note.body}
              </p>
            </PixelParchmentCard>
          </Link>
        ))}
      </section>
    </>
  );
}

function CourtyardWorkoutContent() {
  const {
    habits,
    periodicTasksByFreq,
    tickHabit,
    checkInPeriodicTask,
    pendingOps,
  } = useHomeData();
  const triggerBoyReaction = useHome3DStore((s) => s.triggerBoyReaction);
  const [freq, setFreq] = useState<PeriodicTaskFrequency>("DAILY");

  const periodicTasks = periodicTasksByFreq[freq] ?? [];

  const [feedback, setFeedback] = useState<string | null>(null);
  const handleHabitTick = async (habitId: string, dir: "+" | "-") => {
    setFeedback(null);
    try {
      await tickHabit(habitId, dir);
      setFeedback(dir === "+" ? "本次打卡已记录" : "已记录一次负向习惯");
      if (dir === "+") triggerBoyReaction("happy", 2.2);
    } catch {
      setFeedback("习惯打卡未保存，请重试");
    }
  };

  const handlePeriodicCheckIn = async (
    taskId: string,
    targetFreq: PeriodicTaskFrequency,
    nextDone: boolean,
  ) => {
    setFeedback(null);
    try {
      await checkInPeriodicTask(taskId, targetFreq, nextDone);
      setFeedback(nextDone ? "周期任务已打卡" : "已撤销本次打卡");
      if (nextDone) triggerBoyReaction("happy", 2.4);
    } catch {
      setFeedback("周期任务未能更新，请重试");
    }
  };

  return (
    <>
      <section className="space-y-2">
        <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
          习惯快速打卡 ({habits.length})
        </h3>
        {feedback && <p role="status" className="text-xs font-semibold">{feedback}</p>}
        {habits.length === 0 ? (
          <PixelParchmentCard className="p-3 text-center text-xs text-[#6f5034]">
            暂无习惯，前往习惯页创建第一项习惯。
          </PixelParchmentCard>
        ) : (
          <div className="space-y-2">
            {habits.slice(0, 5).map((habit) => (
              <PixelParchmentCard
                key={habit.id}
                className="flex items-center justify-between gap-2 p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#2a1a0e]">
                    {habit.title}
                  </p>
                  <p className="mt-0.5 text-[12px] font-bold text-[#6f5034]">
                    正向 {habit.positiveCount} 次 · 破戒 {habit.negativeCount}{" "}
                    次 ·{" "}
                    <span style={PIXEL_ASCII_FONT_STYLE}>
                      +{habit.xpPerTick} XP
                    </span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {habit.direction === "positive" ||
                  habit.direction === "both" ? (
                    <PixelButton
                      variant="green"
                      disabled={pendingOps.habit}
                      onClick={() => void handleHabitTick(habit.id, "+")}
                      ariaLabel={`正向打卡 ${habit.title}`}
                      className="h-7 w-7 p-0"
                    >
                      <PixelIcon name="plus" size={12} />
                    </PixelButton>
                  ) : null}
                  {habit.direction === "negative" ||
                  habit.direction === "both" ? (
                    <PixelButton
                      variant="red"
                      disabled={pendingOps.habit}
                      onClick={() => void handleHabitTick(habit.id, "-")}
                      ariaLabel={`负向记录 ${habit.title}`}
                      className="h-7 w-7 p-0"
                    >
                      <PixelIcon name="minus" size={12} />
                    </PixelButton>
                  ) : null}
                </div>
              </PixelParchmentCard>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wide text-[#9a5c14]">
            周期任务打卡
          </h3>
          <div className="flex gap-1">
            {(
              [
                { id: "DAILY", label: "每日" },
                { id: "WEEKLY", label: "每周" },
                { id: "MONTHLY", label: "每月" },
              ] as const
            ).map((tab) => (
              <PixelButton
                key={tab.id}
                variant={freq === tab.id ? "gold" : "wood"}
                onClick={() => setFreq(tab.id)}
                className="px-2.5 py-0.5 text-[12px]"
              >
                {tab.label}
              </PixelButton>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {periodicTasks.length === 0 ? (
            <PixelParchmentCard className="p-3 text-center text-xs text-[#6f5034]">
              当前周期暂无任务
            </PixelParchmentCard>
          ) : (
            periodicTasks.map((pt) => (
              <PixelParchmentCard
                key={pt.id}
                className="flex items-center justify-between gap-2 p-2.5"
              >
                <div className="min-w-0">
                  <p
                    className={`truncate text-xs font-bold ${
                      pt.completed
                        ? "text-[#8c7051] line-through"
                        : "text-[#2a1a0e]"
                    }`}
                  >
                    {pt.title}
                  </p>
                  <span
                    style={PIXEL_ASCII_FONT_STYLE}
                    className="text-[12px] font-bold text-[#7a4408]"
                  >
                    +{pt.xpReward} XP · +{pt.goldReward} G
                  </span>
                </div>
                <PixelButton
                  variant={pt.completed ? "parchment" : "green"}
                  disabled={pendingOps.periodic}
                  onClick={() =>
                    void handlePeriodicCheckIn(pt.id, freq, !pt.completed)
                  }
                  className="shrink-0 px-2.5 py-1 text-[12px]"
                >
                  {pt.completed ? "已打卡" : "打卡"}
                </PixelButton>
              </PixelParchmentCard>
            ))
          )}
        </div>
      </section>
    </>
  );
}

function decisionSummary(decision: DecisionDTO): string {
  if (
    decision.chosenIndex !== null &&
    decision.options[decision.chosenIndex]
  ) {
    return `已选：${decision.options[decision.chosenIndex].label}`;
  }
  const best = [...decision.options].sort(
    (a, b) => (b.ev ?? 0) - (a.ev ?? 0),
  )[0];
  return best ? `最高 EV：${best.label}` : decision.context;
}

function CourtyardStrollContent() {
  const { principles, decisions } = useHomeData();
  const companionMode = useHome3DStore((s) => s.companionMode);
  const startStrollMode = useHome3DStore((s) => s.startStrollMode);
  const stopCompanionMode = useHome3DStore((s) => s.stopCompanionMode);
  const closeZone = useHome3DStore((s) => s.closeZone);

  return (
    <>
      <PixelPanel variant="dark" rivets={false} className="p-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#8ce697]">
          <PixelIcon name="foot" size={14} />
          <span>庭院漫步放空陪伴模式</span>
        </div>
        <p className="mt-1 text-[12px] text-[#cbb89e]">
          让小男孩沿着绿植步道悠闲踱步放空，随时静心思考原则与重要决定。
        </p>
        {companionMode === "stroll" ? (
          <PixelButton
            variant="wood"
            onClick={stopCompanionMode}
            className="mt-2.5 w-full py-2 text-xs"
          >
            停止庭院漫步
          </PixelButton>
        ) : (
          <PixelButton
            testId="stroll-start-mode"
            variant="green"
            onClick={() => {
              startStrollMode();
              closeZone();
            }}
            className="mt-2.5 w-full py-2 text-xs"
          >
            开启庭院漫步放空模式
          </PixelButton>
        )}
      </PixelPanel>

      <section className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#9a5c14]">
          <PixelIcon name="book" size={14} />
          <span>个人人生原则 ({principles.length})</span>
        </div>
        {principles.slice(0, 4).map((p) => (
          <PixelParchmentCard key={p.id} className="p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#2a1a0e]">
              <span>{p.title}</span>
              {p.source ? (
                <span className="shrink-0 rounded-full bg-[#f2e4cc] px-1.5 py-0.5 text-[12px] font-bold leading-none text-[#4a301a]">
                  {p.source}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-[#5e4228]">
              {p.body}
            </p>
          </PixelParchmentCard>
        ))}
      </section>

      <section className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#9a5c14]">
          <PixelIcon name="compass" size={14} />
          <span>近期关键决策 ({decisions.length})</span>
        </div>
        {decisions.slice(0, 3).map((d) => (
          <PixelParchmentCard key={d.id} className="p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-[#2a1a0e]">
                {d.title}
              </span>
              <span className="shrink-0 rounded-full bg-[#e1f1fd] px-1.5 py-0.5 text-[12px] font-bold leading-none text-[#1d5e8a]">
                {d.status === "open"
                  ? "待决"
                  : d.status === "decided"
                    ? "已决"
                    : "已复盘"}
              </span>
            </div>
            <p className="mt-1 text-[12px] font-bold text-[#5e4228]">
              {decisionSummary(d)}
            </p>
          </PixelParchmentCard>
        ))}
      </section>
    </>
  );
}

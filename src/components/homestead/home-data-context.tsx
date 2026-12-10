"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  HomePlacementDTO,
  OwnedHomeItemDTO,
} from "@lifeos/contracts";
import {
  createDefaultHomeLayout,
  createDefaultHomeStarterInventory,
  getHomeItemDef,
  validateFullHomeLayout,
} from "@lifeos/domain";
import {
  useAssets,
  useCheckInPeriodicTask,
  useCommissions,
  useCompleteCommission,
  useCompleteRoutine,
  useCompleteTask,
  useCreateNote,
  useCreateReview,
  useCreateTask,
  useCreateWalletTransaction,
  useDecisions,
  useGoals,
  useHabits,
  useNotes,
  usePeriodicTasks,
  usePrinciples,
  useProjects,
  useResin,
  useReviews,
  useRoutines,
  useTasks,
  useTickHabit,
  useUser,
  useWalletTransactions,
} from "@/hooks/queries";
import {
  useBuyHomeItem,
  useHome,
  useSaveHomeLayout,
} from "@/hooks/use-home-queries";
import { encodeNotes } from "@/app/routines/schedule-model";
import { todayYMD } from "@/lib/date";
import type {
  AchievementDTO,
  AssetsSnapshotDTO,
  CommissionsTodayDTO,
  DecisionDTO,
  GoalDTO,
  HabitDTO,
  NoteDTO,
  NoteKind,
  PeriodicTaskDTO,
  PeriodicTaskFrequency,
  PrincipleDTO,
  ProjectDTO,
  ReviewDTO,
  RoutineDTO,
  TaskDTO,
  WalletTransactionDTO,
} from "@/lib/types";
import { useRewardsStore } from "@/stores/rewards";

export type HomeMode = "live" | "demo";

export interface HomeUserSummary {
  id: string;
  name: string;
  class: string;
  visionStatement: string | null;
  motto: string | null;
  avatarUrl: string | null;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  levelProgress: number;
  totalXp: number;
  xpByArea: Record<string, number>;
  gold: number;
}

export interface HomeResinSummary {
  current: number;
  max: number;
  isFull: boolean;
}

export interface CreateQuickTaskInput {
  title: string;
  priority?: number;
  projectId?: string | null;
  notes?: string | null;
}

export interface CreateQuickTransactionInput {
  type: "income" | "expense";
  amountYuan: number;
  necessity?: "essential" | "optional";
  counterparty?: string;
  note?: string;
}

export interface CreateQuickNoteInput {
  title: string;
  body: string;
  kind?: NoteKind;
  tags?: string[];
}

export interface CreateQuickReviewInput {
  mood: number;
  summary: string;
}

export interface HomeActionResult {
  ok: boolean;
  error?: string;
}

export interface HomeDataContextValue {
  mode: HomeMode;
  isDemo: boolean;
  isLoading: boolean;
  isHomeOfflineFallback: boolean;
  user: HomeUserSummary;
  resin: HomeResinSummary;
  tasksTodo: TaskDTO[];
  tasksDone: TaskDTO[];
  projects: ProjectDTO[];
  goals: GoalDTO[];
  assets: AssetsSnapshotDTO | null;
  walletTransactions: WalletTransactionDTO[];
  routines: RoutineDTO[];
  commissions: CommissionsTodayDTO | null;
  notes: NoteDTO[];
  reviews: ReviewDTO[];
  habits: HabitDTO[];
  periodicTasksByFreq: Record<PeriodicTaskFrequency, PeriodicTaskDTO[]>;
  principles: PrincipleDTO[];
  decisions: DecisionDTO[];
  achievements: AchievementDTO[];
  homeItems: OwnedHomeItemDTO[];
  placements: HomePlacementDTO[];
  gold: number;
  pendingOps: {
    task: boolean;
    routine: boolean;
    habit: boolean;
    periodic: boolean;
    wallet: boolean;
    note: boolean;
    review: boolean;
    layout: boolean;
    shop: boolean;
  };
  completeTask: (taskId: string) => Promise<void>;
  createTask: (input: CreateQuickTaskInput) => Promise<HomeActionResult>;
  createWalletTransaction: (
    input: CreateQuickTransactionInput,
  ) => Promise<HomeActionResult>;
  completeRoutine: (
    routineId: string,
    commissionId?: string,
  ) => Promise<void>;
  createQuickNote: (input: CreateQuickNoteInput) => Promise<HomeActionResult>;
  createDailyReview: (
    input: CreateQuickReviewInput,
  ) => Promise<HomeActionResult>;
  tickHabit: (habitId: string, direction: "+" | "-") => Promise<void>;
  checkInPeriodicTask: (
    taskId: string,
    frequency: PeriodicTaskFrequency,
    completed: boolean,
  ) => Promise<void>;
  updatePlacements: (
    nextPlacements: HomePlacementDTO[],
  ) => Promise<HomeActionResult>;
  buyHomeItem: (
    itemKey: string,
    quantity?: number,
  ) => Promise<HomeActionResult>;
  resetDemoData: () => void;
}

const DEMO_STORAGE_KEY = "lifeos-home-3d-demo-v3";
const LIVE_FALLBACK_STORAGE_KEY = "lifeos-home-3d-live-fallback-v3";
const XP_PER_LEVEL = 1000;

const HomeDataContext = createContext<HomeDataContextValue | null>(null);

export function useHomeData(): HomeDataContextValue {
  const ctx = useContext(HomeDataContext);
  if (!ctx) {
    throw new Error("useHomeData must be used inside HomeDataProvider");
  }
  return ctx;
}

function syncPlacedCounts(
  items: OwnedHomeItemDTO[],
  placements: HomePlacementDTO[],
): OwnedHomeItemDTO[] {
  const counts = new Map<string, number>();
  for (const p of placements) {
    counts.set(p.itemKey, (counts.get(p.itemKey) ?? 0) + 1);
  }
  return items.map((item) => ({
    ...item,
    placedCount: counts.get(item.itemKey) ?? 0,
  }));
}

function buildOwnedQuantitiesMap(
  items: OwnedHomeItemDTO[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item.itemKey, item.quantity);
  }
  return map;
}

function computeLevelFromTotalXp(totalXp: number) {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const level = Math.floor(safeXp / XP_PER_LEVEL) + 1;
  const xpIntoLevel = safeXp % XP_PER_LEVEL;
  return {
    level,
    xpIntoLevel,
    xpForNext: XP_PER_LEVEL,
    levelProgress: xpIntoLevel / XP_PER_LEVEL,
    totalXp: safeXp,
  };
}

interface DemoSandboxState {
  version: 2;
  user: {
    id: string;
    name: string;
    class: string;
    visionStatement: string | null;
    motto: string | null;
    avatarUrl: string | null;
    totalXp: number;
    xpByArea: Record<string, number>;
  };
  resin: HomeResinSummary;
  gold: number;
  tasks: TaskDTO[];
  projects: ProjectDTO[];
  goals: GoalDTO[];
  assets: AssetsSnapshotDTO;
  routines: RoutineDTO[];
  notes: NoteDTO[];
  reviews: ReviewDTO[];
  habits: HabitDTO[];
  periodicTasks: PeriodicTaskDTO[];
  principles: PrincipleDTO[];
  decisions: DecisionDTO[];
  achievements: AchievementDTO[];
  homeItems: OwnedHomeItemDTO[];
  placements: HomePlacementDTO[];
}

function createInitialDemoState(): DemoSandboxState {
  const nowIso = "2026-11-16T08:30:00.000Z";
  const today = todayYMD();
  const placements = createDefaultHomeLayout();
  const homeItems = createDefaultHomeStarterInventory(nowIso, placements);

  const projects: ProjectDTO[] = [
    {
      id: "demo-proj-gemma4",
      title: "Gemma4 竞赛",
      deliverable: "完成开源大模型多模态推理榜单冲刺方案",
      notes: "重点优化长上下文蒸馏与推理延迟",
      status: "active",
      startDate: "2026-10-15T00:00:00.000Z",
      deadline: "2026-11-30T23:59:00.000Z",
      completedAt: null,
      xpReward: 400,
      goldReward: 240,
      gemsReward: 2,
      areaId: "area-int",
      area: null,
      goalId: "demo-goal-1",
      goal: { id: "demo-goal-1", objective: "2026 秋季学术与工程突破" },
      taskCount: 9,
      taskDoneCount: 7,
    },
    {
      id: "demo-proj-cvrptw",
      title: "CVRPTW 研究",
      deliverable: "路径规划融合启发式算法实验与消融论文",
      notes: "完成 Solomon 基准算例全量对比",
      status: "active",
      startDate: "2026-09-20T00:00:00.000Z",
      deadline: "2026-12-12T23:59:00.000Z",
      completedAt: null,
      xpReward: 500,
      goldReward: 300,
      gemsReward: 3,
      areaId: "area-int",
      area: null,
      goalId: "demo-goal-1",
      goal: { id: "demo-goal-1", objective: "2026 秋季学术与工程突破" },
      taskCount: 9,
      taskDoneCount: 5,
    },
    {
      id: "demo-proj-ielts",
      title: "英语 (IELTS)",
      deliverable: "听力阅读稳定 8.0+，口语写作强化训练",
      notes: "每日保持 45 分钟精听与同义替换整理",
      status: "active",
      startDate: "2026-10-01T00:00:00.000Z",
      deadline: "2026-12-20T23:59:00.000Z",
      completedAt: null,
      xpReward: 300,
      goldReward: 180,
      gemsReward: 1,
      areaId: "area-cha",
      area: null,
      goalId: "demo-goal-1",
      goal: { id: "demo-goal-1", objective: "2026 秋季学术与工程突破" },
      taskCount: 10,
      taskDoneCount: 4,
    },
    {
      id: "demo-proj-midterm",
      title: "期中复习",
      deliverable: "梳理核心专业课知识图谱与高频真题",
      notes: "按错题优先级逐章清零",
      status: "active",
      startDate: "2026-11-01T00:00:00.000Z",
      deadline: "2026-11-22T23:59:00.000Z",
      completedAt: null,
      xpReward: 260,
      goldReward: 150,
      gemsReward: 1,
      areaId: "area-int",
      area: null,
      goalId: "demo-goal-1",
      goal: { id: "demo-goal-1", objective: "2026 秋季学术与工程突破" },
      taskCount: 10,
      taskDoneCount: 7,
    },
  ];

  const goals: GoalDTO[] = [
    {
      id: "demo-goal-1",
      type: "okr",
      objective: "2026 秋季学术与工程突破",
      notes: "把科研、竞赛与语言成绩稳步推向目标水位",
      timeframe: "2026 Q4",
      startDate: "2026-10-01T00:00:00.000Z",
      endDate: "2026-12-31T23:59:59.000Z",
      status: "active",
      confidence: 8,
      areaId: null,
      area: null,
      keyResults: [
        {
          id: "demo-kr-1",
          goalId: "demo-goal-1",
          description: "Gemma4 竞赛稳定榜单前 5%",
          unit: "%",
          target: 100,
          current: 78,
          order: 0,
        },
        {
          id: "demo-kr-2",
          goalId: "demo-goal-1",
          description: "CVRPTW 消融实验与论文初稿",
          unit: "%",
          target: 100,
          current: 56,
          order: 1,
        },
        {
          id: "demo-kr-3",
          goalId: "demo-goal-1",
          description: "IELTS 模考均分达成 7.5",
          unit: "分",
          target: 7.5,
          current: 6.5,
          order: 2,
        },
      ],
      projects: projects.map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
      })),
    },
    {
      id: "demo-goal-2",
      type: "milestone",
      objective: "保持体能自律与清晰心智节奏",
      notes: "每周庭院运动 + 晚间复盘不断档",
      timeframe: "2026 Q4",
      startDate: "2026-10-01T00:00:00.000Z",
      endDate: "2026-12-31T23:59:59.000Z",
      status: "active",
      confidence: 9,
      areaId: null,
      area: null,
      keyResults: [
        {
          id: "demo-kr-4",
          goalId: "demo-goal-2",
          description: "每周力量与有氧训练 5 次",
          unit: "次",
          target: 5,
          current: 4,
          order: 0,
        },
        {
          id: "demo-kr-5",
          goalId: "demo-goal-2",
          description: "连续 23:30 前入睡",
          unit: "天",
          target: 21,
          current: 14,
          order: 1,
        },
      ],
      projects: [],
    },
  ];

  const tasks: TaskDTO[] = [
    {
      id: "demo-task-1",
      title: "完成 Gemma4 消融实验数据整理",
      notes: "导出验证集指标并核对 baseline 对比表",
      status: "TODO",
      boardPosition: 0,
      priority: 3,
      dueDate: `${today}T22:00:00.000Z`,
      xpReward: 60,
      goldReward: 35,
      areaId: null,
      area: null,
      projectId: "demo-proj-gemma4",
      project: { id: "demo-proj-gemma4", title: "Gemma4 竞赛", status: "active" },
      milestoneId: null,
      milestone: null,
      completedAt: null,
      rewardClaimedAt: null,
      createdAt: nowIso,
    },
    {
      id: "demo-task-2",
      title: "复现 CVRPTW 邻域搜索算子消融",
      notes: "记录 R101–R112 算例解质量与耗时",
      status: "IN_PROGRESS",
      boardPosition: 1,
      priority: 3,
      dueDate: `${today}T23:00:00.000Z`,
      xpReward: 75,
      goldReward: 45,
      areaId: null,
      area: null,
      projectId: "demo-proj-cvrptw",
      project: { id: "demo-proj-cvrptw", title: "CVRPTW 研究", status: "active" },
      milestoneId: null,
      milestone: null,
      completedAt: null,
      rewardClaimedAt: null,
      createdAt: nowIso,
    },
    {
      id: "demo-task-3",
      title: "IELTS 剑雅 18 听力精听 + 同义替换",
      notes: "重点复盘 Part 3 学术讨论定位词",
      status: "TODO",
      boardPosition: 2,
      priority: 2,
      dueDate: `${today}T20:00:00.000Z`,
      xpReward: 45,
      goldReward: 25,
      areaId: null,
      area: null,
      projectId: "demo-proj-ielts",
      project: { id: "demo-proj-ielts", title: "英语 (IELTS)", status: "active" },
      milestoneId: null,
      milestone: null,
      completedAt: null,
      rewardClaimedAt: null,
      createdAt: nowIso,
    },
    {
      id: "demo-task-4",
      title: "撰写期中复习核心公式与错题卡",
      notes: "完成第 4 章最优化推导回顾",
      status: "TODO",
      boardPosition: 3,
      priority: 2,
      dueDate: `${today}T21:00:00.000Z`,
      xpReward: 50,
      goldReward: 30,
      areaId: null,
      area: null,
      projectId: "demo-proj-midterm",
      project: { id: "demo-proj-midterm", title: "期中复习", status: "active" },
      milestoneId: null,
      milestone: null,
      completedAt: null,
      rewardClaimedAt: null,
      createdAt: nowIso,
    },
    {
      id: "demo-task-5",
      title: "整理房间书桌并补充今日实验周报",
      notes: "轻量化总结 3 条关键发现",
      status: "TODO",
      boardPosition: 4,
      priority: 1,
      dueDate: null,
      xpReward: 35,
      goldReward: 20,
      areaId: null,
      area: null,
      projectId: null,
      project: null,
      milestoneId: null,
      milestone: null,
      completedAt: null,
      rewardClaimedAt: null,
      createdAt: nowIso,
    },
    {
      id: "demo-task-done-1",
      title: "完成 Gemma4 数据清洗管线",
      notes: null,
      status: "DONE",
      boardPosition: 0,
      priority: 3,
      dueDate: null,
      xpReward: 55,
      goldReward: 30,
      areaId: null,
      area: null,
      projectId: "demo-proj-gemma4",
      project: { id: "demo-proj-gemma4", title: "Gemma4 竞赛", status: "active" },
      milestoneId: null,
      milestone: null,
      completedAt: nowIso,
      rewardClaimedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: "demo-task-done-2",
      title: "校准 CVRPTW 基准实验随机种子",
      notes: null,
      status: "DONE",
      boardPosition: 1,
      priority: 2,
      dueDate: null,
      xpReward: 40,
      goldReward: 20,
      areaId: null,
      area: null,
      projectId: "demo-proj-cvrptw",
      project: { id: "demo-proj-cvrptw", title: "CVRPTW 研究", status: "active" },
      milestoneId: null,
      milestone: null,
      completedAt: nowIso,
      rewardClaimedAt: nowIso,
      createdAt: nowIso,
    },
  ];

  const transactions: WalletTransactionDTO[] = [
    {
      id: "demo-tx-1",
      type: "income",
      amountCents: 650000,
      currencyCode: "CNY",
      necessity: null,
      sourcePoolType: null,
      targetPoolType: null,
      counterparty: "科研津贴与奖学金",
      note: "本月项目补助到账",
      refundOfId: null,
      refund: null,
      refundOf: null,
      occurredAt: "2026-11-10T09:00:00.000Z",
      createdAt: "2026-11-10T09:00:00.000Z",
      allocations: [],
    },
    {
      id: "demo-tx-2",
      type: "expense",
      amountCents: 3800,
      currencyCode: "CNY",
      necessity: "essential",
      sourcePoolType: "living",
      targetPoolType: null,
      counterparty: "校园食堂 & 手冲咖啡",
      note: "午餐与提神饮品",
      refundOfId: null,
      refund: null,
      refundOf: null,
      occurredAt: "2026-11-15T12:20:00.000Z",
      createdAt: "2026-11-15T12:20:00.000Z",
      allocations: [],
    },
    {
      id: "demo-tx-3",
      type: "expense",
      amountCents: 12900,
      currencyCode: "CNY",
      necessity: "optional",
      sourcePoolType: "flexible",
      targetPoolType: null,
      counterparty: "技术书籍《最优化导论》",
      note: "补充参考书架",
      refundOfId: null,
      refund: null,
      refundOf: null,
      occurredAt: "2026-11-14T19:40:00.000Z",
      createdAt: "2026-11-14T19:40:00.000Z",
      allocations: [],
    },
  ];

  const assets: AssetsSnapshotDTO = {
    summary: {
      totalBalanceCents: 428000 + 3860000 + 695000,
      monthIncomeCents: 650000,
      monthExpenseCents: 16700,
      monthRefundCents: 0,
      monthNetCents: 633300,
      monthEssentialExpenseCents: 3800,
      monthOptionalExpenseCents: 12900,
    },
    currency: { gold: 1880, gems: 12, fate: 4 },
    pools: [
      {
        id: "demo-pool-living",
        type: "living",
        currencyCode: "CNY",
        balanceCents: 428000,
        createdAt: nowIso,
      },
      {
        id: "demo-pool-savings",
        type: "savings",
        currencyCode: "CNY",
        balanceCents: 3860000,
        createdAt: nowIso,
      },
      {
        id: "demo-pool-flexible",
        type: "flexible",
        currencyCode: "CNY",
        balanceCents: 695000,
        createdAt: nowIso,
      },
    ],
    plan: {
      id: "demo-plan-1",
      month: today.slice(0, 7),
      livingTargetCents: 450000,
      livingGapCents: 22000,
      savingsRateBps: 5000,
      flexibleRateBps: 5000,
      carryLivingTarget: true,
      initialized: true,
      rolloverCompleted: false,
    },
    transactions,
  };

  const routines: RoutineDTO[] = [
    {
      id: "demo-routine-1",
      title: "晨间唤醒与手冲咖啡",
      notes: encodeNotes({
        __lifeosSchedule: true,
        kind: "recurring",
        startTime: "08:30",
        endTime: "09:00",
        note: "拉开窗帘晒晨光，确认今日 3 件核心任务",
      }),
      daysOfWeek: "[0,1,2,3,4,5,6]",
      xpReward: 25,
      goldReward: 15,
      streakCurrent: 7,
      streakBest: 14,
      lastCompletedDate: today,
      areaId: null,
      area: null,
      completedToday: true,
    },
    {
      id: "demo-routine-2",
      title: "书桌深度科研与代码输出",
      notes: encodeNotes({
        __lifeosSchedule: true,
        kind: "recurring",
        startTime: "09:30",
        endTime: "11:45",
        note: "开启番茄专注，手机静音",
      }),
      daysOfWeek: "[0,1,2,3,4,5,6]",
      xpReward: 50,
      goldReward: 30,
      streakCurrent: 5,
      streakBest: 9,
      lastCompletedDate: null,
      areaId: null,
      area: null,
      completedToday: false,
    },
    {
      id: "demo-routine-3",
      title: "庭院露台体能拉伸训练",
      notes: encodeNotes({
        __lifeosSchedule: true,
        kind: "recurring",
        startTime: "16:30",
        endTime: "17:20",
        note: "哑铃力量 + 肩颈放松，陪小柴犬溜达一会",
      }),
      daysOfWeek: "[0,1,2,3,4,5,6]",
      xpReward: 40,
      goldReward: 25,
      streakCurrent: 6,
      streakBest: 12,
      lastCompletedDate: null,
      areaId: null,
      area: null,
      completedToday: false,
    },
    {
      id: "demo-routine-4",
      title: "晚间复盘与睡前阅读",
      notes: encodeNotes({
        __lifeosSchedule: true,
        kind: "recurring",
        startTime: "22:30",
        endTime: "23:15",
        note: "写下今日收获，进入晚安小憩模式",
      }),
      daysOfWeek: "[0,1,2,3,4,5,6]",
      xpReward: 30,
      goldReward: 20,
      streakCurrent: 9,
      streakBest: 16,
      lastCompletedDate: null,
      areaId: null,
      area: null,
      completedToday: false,
    },
  ];

  const notes: NoteDTO[] = [
    {
      id: "demo-note-1",
      parentId: null,
      position: 0,
      icon: "🧠",
      coverUrl: null,
      kind: "note",
      title: "Gemma4 竞赛特征工程与蒸馏记录",
      body: "使用分层采样保留长尾类别后，验证集指标提升 +1.8%。下一步尝试量化感知微调与两阶段重排序。",
      sourceUrl: null,
      sourceTitle: null,
      author: null,
      tags: ["竞赛", "Gemma4"],
      pinned: true,
      archived: false,
      deletedAt: null,
      areaId: null,
      area: null,
      projectId: "demo-proj-gemma4",
      project: { id: "demo-proj-gemma4", title: "Gemma4 竞赛" },
      goalId: null,
      goal: null,
      createdAt: nowIso,
      updatedAt: "2026-11-16T09:10:00.000Z",
    },
    {
      id: "demo-note-2",
      parentId: null,
      position: 1,
      icon: "✨",
      coverUrl: null,
      kind: "inspiration",
      title: "CVRPTW 动态时间窗惩罚项灵感",
      body: "将软时间窗松弛因子结合自适应大邻域搜索 (ALNS) 的 destroy 算子权重，可显著降低早晚高峰局部最优停滞。",
      sourceUrl: null,
      sourceTitle: null,
      author: null,
      tags: ["研究", "算法"],
      pinned: false,
      archived: false,
      deletedAt: null,
      areaId: null,
      area: null,
      projectId: "demo-proj-cvrptw",
      project: { id: "demo-proj-cvrptw", title: "CVRPTW 研究" },
      goalId: null,
      goal: null,
      createdAt: "2026-11-15T14:00:00.000Z",
      updatedAt: "2026-11-15T20:30:00.000Z",
    },
    {
      id: "demo-note-3",
      parentId: null,
      position: 2,
      icon: "📚",
      coverUrl: null,
      kind: "quote",
      title: "高能输出后的恢复同样是生产力",
      body: "深度工作 90 分钟后走出落地窗在庭院呼吸 5 分钟，能让下一轮专注质量稳定在峰值。",
      sourceUrl: null,
      sourceTitle: "个人复盘摘录",
      author: null,
      tags: ["习惯", "心智"],
      pinned: false,
      archived: false,
      deletedAt: null,
      areaId: null,
      area: null,
      projectId: null,
      project: null,
      goalId: null,
      goal: null,
      createdAt: "2026-11-14T22:00:00.000Z",
      updatedAt: "2026-11-14T22:15:00.000Z",
    },
  ];

  const reviews: ReviewDTO[] = [
    {
      id: "demo-review-1",
      kind: "daily",
      periodStart: "2026-11-15T00:00:00.000Z",
      periodEnd: "2026-11-15T23:59:59.000Z",
      content: JSON.stringify({
        oneLiner: "顺利打通实验基线并完成庭院力量训练，节奏很稳。",
      }),
      mood: 8,
      energy: 8,
      focus: 9,
      createdAt: "2026-11-15T22:45:00.000Z",
    },
  ];

  const habits: HabitDTO[] = [
    {
      id: "demo-habit-1",
      title: "深度专注 25 分钟无干扰",
      notes: "每次番茄钟完成点击 +1",
      direction: "positive",
      positiveCount: 18,
      negativeCount: 0,
      xpPerTick: 25,
      goldPerTick: 15,
      areaId: null,
      area: null,
      ticks: [],
    },
    {
      id: "demo-habit-2",
      title: "庭院俯卧撑与核心拉伸",
      notes: "保持体能状态",
      direction: "both",
      positiveCount: 12,
      negativeCount: 1,
      xpPerTick: 30,
      goldPerTick: 20,
      areaId: null,
      area: null,
      ticks: [],
    },
    {
      id: "demo-habit-3",
      title: "深夜无效刷手机超 20 分钟",
      notes: "尽量保持清零",
      direction: "negative",
      positiveCount: 0,
      negativeCount: 2,
      xpPerTick: 15,
      goldPerTick: 10,
      areaId: null,
      area: null,
      ticks: [],
    },
  ];

  const periodicTasks: PeriodicTaskDTO[] = [
    {
      id: "demo-pt-d1",
      title: "饮水 2000ml + 伸展颈椎",
      notes: null,
      frequency: "DAILY",
      areaId: null,
      area: null,
      xpReward: 15,
      goldReward: 10,
      completed: false,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-pt-d2",
      title: "清空今日收件箱与桌面便签",
      notes: null,
      frequency: "DAILY",
      areaId: null,
      area: null,
      xpReward: 20,
      goldReward: 12,
      completed: true,
      completedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-pt-w1",
      title: "完成 3 次有氧或哑铃训练",
      notes: null,
      frequency: "WEEKLY",
      areaId: null,
      area: null,
      xpReward: 60,
      goldReward: 40,
      completed: false,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-pt-w2",
      title: "阅读 2 篇领域顶会精读笔记",
      notes: null,
      frequency: "WEEKLY",
      areaId: null,
      area: null,
      xpReward: 55,
      goldReward: 35,
      completed: false,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-pt-m1",
      title: "核对三资金池比例与月度储蓄目标",
      notes: null,
      frequency: "MONTHLY",
      areaId: null,
      area: null,
      xpReward: 120,
      goldReward: 80,
      completed: false,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const principles: PrincipleDTO[] = [
    {
      id: "demo-prin-1",
      title: "先跑通最小闭环，再追求局部极致",
      body: "面对复杂工程和论文实验时，先建立可复现的端到端 baseline，再用数据驱动迭代。",
      source: "Personal",
      category: "decision",
      emoji: "🧭",
      usageCount: 9,
      archived: false,
      createdAt: nowIso,
    },
    {
      id: "demo-prin-2",
      title: "把注意力放在具有长期复利的事情上",
      body: "健康作息、核心算法功底、英文沟通与透明财务结构，每一年都会带来指数回报。",
      source: "Naval",
      category: "life",
      emoji: "🌱",
      usageCount: 14,
      archived: false,
      createdAt: nowIso,
    },
    {
      id: "demo-prin-3",
      title: "高强度思考后必须配合身体移动",
      body: "卡壳时去庭院走 10 分钟或摸摸柴犬，比盯着屏幕空耗更有效。",
      source: "Atomic Habits",
      category: "health",
      emoji: "🌿",
      usageCount: 6,
      archived: false,
      createdAt: nowIso,
    },
  ];

  const decisions: DecisionDTO[] = [
    {
      id: "demo-dec-1",
      title: "Gemma4 竞赛冲榜主策略选择",
      context: "决赛前两周需要在有限算力下平衡精度与推理速度。",
      status: "decided",
      stakes: "high",
      options: [
        {
          label: "双模型蒸馏 + 规则后处理",
          prob: 0.75,
          payoff: 90,
          penalty: 20,
          ev: 62.5,
        },
        {
          label: "训练超大单模型端到端微调",
          prob: 0.45,
          payoff: 100,
          penalty: 50,
          ev: 17.5,
        },
      ],
      chosenIndex: 0,
      preMortem: "提前跑通评测时间预算，避免超时。",
      tenTenTen: "一年后看这是一次稳健的工程交付训练。",
      decidedAt: "2026-11-12T10:00:00.000Z",
      reviewDueAt: "2026-12-01T10:00:00.000Z",
      reviewedAt: null,
      outcome: null,
      lessons: null,
      rating: null,
      areaId: null,
      area: null,
      principles: [
        { id: "demo-prin-1", title: "先跑通最小闭环，再追求局部极致", emoji: "🧭" },
      ],
      createdAt: "2026-11-12T09:30:00.000Z",
    },
    {
      id: "demo-dec-2",
      title: "CVRPTW 论文投稿目标会议窗口",
      context: "评估赶 12 月初顶会截稿 vs 打磨消融后投春季刊。",
      status: "open",
      stakes: "high",
      options: [
        {
          label: "全力冲刺 12 月初会议截稿",
          prob: 0.65,
          payoff: 95,
          penalty: 25,
          ev: 53,
        },
        {
          label: "补充多数据集实验投春季刊",
          prob: 0.8,
          payoff: 80,
          penalty: 15,
          ev: 61,
        },
      ],
      chosenIndex: null,
      preMortem: "若算力排队超 48 小时需提前切备选路线。",
      tenTenTen: null,
      decidedAt: null,
      reviewDueAt: "2026-11-25T10:00:00.000Z",
      reviewedAt: null,
      outcome: null,
      lessons: null,
      rating: null,
      areaId: null,
      area: null,
      principles: [
        { id: "demo-prin-2", title: "把注意力放在具有长期复利的事情上", emoji: "🌱" },
      ],
      createdAt: "2026-11-15T16:00:00.000Z",
    },
  ];

  const achievements: AchievementDTO[] = [
    {
      id: "demo-ach-1",
      key: "deep_work_7d",
      name: "七日专注行者",
      description: "连续 7 天在书桌完成番茄专注打卡",
      emoji: "💻",
      imageUrl: null,
      tier: "gold",
      category: "focus",
      hidden: false,
      isCustom: false,
      isManual: false,
      threshold: 7,
      current: 7,
      progress: 1,
      unlocked: true,
      unlockedAt: "2026-11-15T20:00:00.000Z",
      reward: { gold: 120, gems: 1, fate: 0 },
    },
    {
      id: "demo-ach-2",
      key: "cozy_home_decorator",
      name: "积木家园设计师",
      description: "布置温暖桌面方块灯与庭院绿植",
      emoji: "🏡",
      imageUrl: null,
      tier: "silver",
      category: "home",
      hidden: false,
      isCustom: false,
      isManual: false,
      threshold: 1,
      current: 1,
      progress: 1,
      unlocked: true,
      unlockedAt: "2026-11-14T18:30:00.000Z",
      reward: { gold: 80, gems: 0, fate: 0 },
    },
  ];

  return {
    version: 2,
    user: {
      id: "demo-user",
      name: "小凯",
      class: "Engineer",
      visionStatement: "先跑通最小闭环，再追求长期复利。",
      motto: "每天在积木小家里稳步推进一件重要的事。",
      avatarUrl: "/art-packs/legacy-lifeos/lifeos/profile_avatar.png",
      // Lv.12, 680/1000 => 11 * 1000 + 680 = 11680
      totalXp: 11680,
      xpByArea: {
        STR: 640,
        INT: 1480,
        CHA: 520,
        WIS: 920,
        CRE: 860,
        GOLD: 1880,
      },
    },
    resin: {
      current: 168,
      max: 200,
      isFull: false,
    },
    gold: 1880,
    tasks,
    projects,
    goals,
    assets,
    routines,
    notes,
    reviews,
    habits,
    periodicTasks,
    principles,
    decisions,
    achievements,
    homeItems,
    placements,
  };
}

function readDemoStateFromStorage(): DemoSandboxState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoSandboxState>;
    if (!parsed || parsed.version !== 2 || !Array.isArray(parsed.placements)) {
      return null;
    }
    const base = createInitialDemoState();
    return {
      ...base,
      ...parsed,
      user: { ...base.user, ...parsed.user },
      achievements: Array.isArray(parsed.achievements)
        ? parsed.achievements
        : base.achievements,
      homeItems: syncPlacedCounts(
        Array.isArray(parsed.homeItems) ? parsed.homeItems : base.homeItems,
        parsed.placements,
      ),
    };
  } catch {
    return null;
  }
}

function writeDemoStateToStorage(state: DemoSandboxState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota failures
  }
}

interface LiveFallbackHomeState {
  items: OwnedHomeItemDTO[];
  placements: HomePlacementDTO[];
  goldDelta: number;
}

function createInitialLiveFallbackHome(): LiveFallbackHomeState {
  const placements = createDefaultHomeLayout();
  const items = createDefaultHomeStarterInventory(
    new Date().toISOString(),
    placements,
  );
  return { items, placements, goldDelta: 0 };
}

function readLiveFallbackHome(): LiveFallbackHomeState {
  if (typeof window === "undefined") return createInitialLiveFallbackHome();
  try {
    const raw = window.localStorage.getItem(LIVE_FALLBACK_STORAGE_KEY);
    if (!raw) return createInitialLiveFallbackHome();
    const parsed = JSON.parse(raw) as Partial<LiveFallbackHomeState>;
    if (!Array.isArray(parsed.placements) || !Array.isArray(parsed.items)) {
      return createInitialLiveFallbackHome();
    }
    return {
      placements: parsed.placements,
      items: syncPlacedCounts(parsed.items, parsed.placements),
      goldDelta: typeof parsed.goldDelta === "number" ? parsed.goldDelta : 0,
    };
  } catch {
    return createInitialLiveFallbackHome();
  }
}

function writeLiveFallbackHome(state: LiveFallbackHomeState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LIVE_FALLBACK_STORAGE_KEY,
      JSON.stringify(state),
    );
  } catch {
    // ignore storage failures
  }
}

export function HomeDataProvider({
  mode,
  children,
}: {
  mode: HomeMode;
  children: ReactNode;
}) {
  if (mode === "demo") {
    return <DemoHomeDataProvider>{children}</DemoHomeDataProvider>;
  }
  return <LiveHomeDataProvider>{children}</LiveHomeDataProvider>;
}

function DemoHomeDataProvider({ children }: { children: ReactNode }) {
  const pushReward = useRewardsStore((s) => s.push);
  const [state, setState] = useState<DemoSandboxState>(() =>
    createInitialDemoState(),
  );

  useEffect(() => {
    const saved = readDemoStateFromStorage();
    if (saved) setState(saved);
  }, []);

  const updateAndPersist = useCallback(
    (updater: (prev: DemoSandboxState) => DemoSandboxState) => {
      setState((prev) => {
        const next = updater(prev);
        writeDemoStateToStorage(next);
        return next;
      });
    },
    [],
  );

  const completeTask = useCallback(
    async (taskId: string) => {
      const target = state.tasks.find((t) => t.id === taskId);
      if (!target || target.status === "DONE") return;

      const xp = target.xpReward || 40;
      const gold = target.goldReward || 20;
      const nowIso = new Date().toISOString();

      updateAndPersist((prev) => ({
        ...prev,
        user: { ...prev.user, totalXp: prev.user.totalXp + xp },
        gold: prev.gold + gold,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, status: "DONE", completedAt: nowIso }
            : t,
        ),
        projects: prev.projects.map((p) =>
          p.id === target.projectId
            ? { ...p, taskDoneCount: Math.min(p.taskCount, p.taskDoneCount + 1) }
            : p,
        ),
      }));

      pushReward({
        xp,
        gold,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: "任务完成",
      });
    },
    [pushReward, state.tasks, updateAndPersist],
  );

  const createTask = useCallback(
    async (input: CreateQuickTaskInput): Promise<HomeActionResult> => {
      const title = input.title.trim();
      if (!title) return { ok: false, error: "请输入任务标题" };
      const nowIso = new Date().toISOString();
      const project = input.projectId
        ? state.projects.find((p) => p.id === input.projectId) ?? null
        : null;

      const newTask: TaskDTO = {
        id: `demo-task-${Date.now().toString(36)}`,
        title,
        notes: input.notes?.trim() || null,
        status: "TODO",
        boardPosition: state.tasks.length,
        priority: input.priority ?? 2,
        dueDate: null,
        xpReward: 40,
        goldReward: 25,
        areaId: null,
        area: null,
        projectId: project?.id ?? null,
        project: project
          ? { id: project.id, title: project.title, status: project.status }
          : null,
        milestoneId: null,
        milestone: null,
        completedAt: null,
        rewardClaimedAt: null,
        createdAt: nowIso,
      };

      updateAndPersist((prev) => ({
        ...prev,
        tasks: [newTask, ...prev.tasks],
        projects: project
          ? prev.projects.map((p) =>
              p.id === project.id ? { ...p, taskCount: p.taskCount + 1 } : p,
            )
          : prev.projects,
      }));
      return { ok: true };
    },
    [state.projects, state.tasks.length, updateAndPersist],
  );

  const createWalletTransaction = useCallback(
    async (input: CreateQuickTransactionInput): Promise<HomeActionResult> => {
      const amountCents = Math.round(input.amountYuan * 100);
      if (!Number.isFinite(amountCents) || amountCents <= 0) {
        return { ok: false, error: "请输入大于 0 的金额" };
      }
      if (input.type === "expense") {
        const livingPool = state.assets.pools.find((p) => p.type === "living");
        const flexiblePool = state.assets.pools.find(
          (p) => p.type === "flexible",
        );
        const necessity = input.necessity ?? "essential";
        const useFlexible =
          necessity === "optional" ||
          (livingPool?.balanceCents ?? 0) < amountCents;
        const targetBalance = useFlexible
          ? flexiblePool?.balanceCents ?? 0
          : livingPool?.balanceCents ?? 0;
        if (targetBalance < amountCents) {
          return { ok: false, error: "对应资金池余额不足" };
        }
      }
      const nowIso = new Date().toISOString();

      updateAndPersist((prev) => {
        const pools = prev.assets.pools.map((p) => ({ ...p }));
        const living = pools.find((p) => p.type === "living")!;
        const savings = pools.find((p) => p.type === "savings")!;
        const flexible = pools.find((p) => p.type === "flexible")!;

        let usedPool: "living" | "flexible" | null = null;
        if (input.type === "income") {
          const toSavings = Math.round(amountCents * 0.4);
          const toLiving = Math.round(amountCents * 0.35);
          const toFlexible = amountCents - toSavings - toLiving;
          living.balanceCents += toLiving;
          savings.balanceCents += toSavings;
          flexible.balanceCents += toFlexible;
        } else {
          const necessity = input.necessity ?? "essential";
          const useFlexible =
            necessity === "optional" || living.balanceCents < amountCents;
          const targetPool = useFlexible ? flexible : living;
          usedPool = useFlexible ? "flexible" : "living";
          targetPool.balanceCents = Math.max(
            0,
            targetPool.balanceCents - amountCents,
          );
        }

        const totalBalanceCents = pools.reduce(
          (sum, p) => sum + p.balanceCents,
          0,
        );
        const tx: WalletTransactionDTO = {
          id: `demo-tx-${Date.now().toString(36)}`,
          type: input.type,
          amountCents,
          currencyCode: "CNY",
          necessity:
            input.type === "expense" ? (input.necessity ?? "essential") : null,
          sourcePoolType: usedPool,
          targetPoolType: null,
          counterparty:
            input.counterparty?.trim() ||
            (input.type === "income" ? "快捷入账" : "日常消费"),
          note: input.note?.trim() || null,
          refundOfId: null,
          refund: null,
          refundOf: null,
          occurredAt: nowIso,
          createdAt: nowIso,
          allocations: [],
        };

        return {
          ...prev,
          user: { ...prev.user, totalXp: prev.user.totalXp + 10 },
          gold: prev.gold + 5,
          assets: {
            ...prev.assets,
            summary: {
              ...prev.assets.summary,
              totalBalanceCents,
              monthIncomeCents:
                prev.assets.summary.monthIncomeCents +
                (input.type === "income" ? amountCents : 0),
              monthExpenseCents:
                prev.assets.summary.monthExpenseCents +
                (input.type === "expense" ? amountCents : 0),
            },
            pools,
            transactions: [tx, ...prev.assets.transactions],
          },
        };
      });

      pushReward({
        xp: 10,
        gold: 5,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: input.type === "income" ? "记录收入" : "记录支出",
      });
      return { ok: true };
    },
    [pushReward, state.assets.pools, updateAndPersist],
  );

  const completeRoutine = useCallback(
    async (routineId: string) => {
      const target = state.routines.find((r) => r.id === routineId);
      if (!target || target.completedToday) return;
      const xp = target.xpReward || 30;
      const gold = target.goldReward || 20;
      const today = todayYMD();

      updateAndPersist((prev) => ({
        ...prev,
        user: { ...prev.user, totalXp: prev.user.totalXp + xp },
        gold: prev.gold + gold,
        routines: prev.routines.map((r) =>
          r.id === routineId
            ? {
                ...r,
                completedToday: true,
                streakCurrent: r.streakCurrent + 1,
                streakBest: Math.max(r.streakBest, r.streakCurrent + 1),
                lastCompletedDate: today,
              }
            : r,
        ),
      }));

      pushReward({
        xp,
        gold,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: `日程打卡 · 连胜 ${target.streakCurrent + 1} 天`,
      });
    },
    [pushReward, state.routines, updateAndPersist],
  );

  const createQuickNote = useCallback(
    async (input: CreateQuickNoteInput): Promise<HomeActionResult> => {
      const body = input.body.trim();
      const title = input.title.trim() || body.split("\n")[0]?.slice(0, 24) || "速记灵感";
      if (!body && !input.title.trim()) {
        return { ok: false, error: "请输入笔记内容" };
      }
      const nowIso = new Date().toISOString();
      const note: NoteDTO = {
        id: `demo-note-${Date.now().toString(36)}`,
        parentId: null,
        position: 0,
        icon: "💡",
        coverUrl: null,
        kind: input.kind ?? "inspiration",
        title,
        body: body || title,
        sourceUrl: null,
        sourceTitle: null,
        author: null,
        tags: input.tags ?? ["灵感速记"],
        pinned: false,
        archived: false,
        deletedAt: null,
        areaId: null,
        area: null,
        projectId: null,
        project: null,
        goalId: null,
        goal: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      updateAndPersist((prev) => ({
        ...prev,
        user: { ...prev.user, totalXp: prev.user.totalXp + 15 },
        gold: prev.gold + 10,
        notes: [note, ...prev.notes],
      }));
      pushReward({
        xp: 15,
        gold: 10,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: "记录灵感",
      });
      return { ok: true };
    },
    [pushReward, updateAndPersist],
  );

  const createDailyReview = useCallback(
    async (input: CreateQuickReviewInput): Promise<HomeActionResult> => {
      const summary = input.summary.trim();
      if (!summary) return { ok: false, error: "请写下一句今日反思" };
      const nowIso = new Date().toISOString();
      const review: ReviewDTO = {
        id: `demo-review-${Date.now().toString(36)}`,
        kind: "daily",
        periodStart: nowIso,
        periodEnd: nowIso,
        content: JSON.stringify({ oneLiner: summary }),
        mood: input.mood,
        energy: null,
        focus: null,
        createdAt: nowIso,
      };
      updateAndPersist((prev) => ({
        ...prev,
        user: { ...prev.user, totalXp: prev.user.totalXp + 30 },
        gold: prev.gold + 15,
        reviews: [review, ...prev.reviews],
      }));
      pushReward({
        xp: 30,
        gold: 15,
        gems: 0,
        fate: 1,
        areaKey: null,
        label: "每日复盘",
      });
      return { ok: true };
    },
    [pushReward, updateAndPersist],
  );

  const tickHabit = useCallback(
    async (habitId: string, direction: "+" | "-") => {
      const target = state.habits.find((h) => h.id === habitId);
      if (!target) return;
      const isPos = direction === "+";
      const xpDelta = isPos ? target.xpPerTick : -Math.round(target.xpPerTick * 0.5);
      const goldDelta = isPos ? target.goldPerTick : -Math.round(target.goldPerTick * 0.5);

      updateAndPersist((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          totalXp: Math.max(0, prev.user.totalXp + xpDelta),
        },
        gold: Math.max(0, prev.gold + goldDelta),
        habits: prev.habits.map((h) =>
          h.id === habitId
            ? {
                ...h,
                positiveCount: isPos ? h.positiveCount + 1 : h.positiveCount,
                negativeCount: !isPos ? h.negativeCount + 1 : h.negativeCount,
              }
            : h,
        ),
      }));

      pushReward({
        xp: xpDelta,
        gold: goldDelta,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: isPos ? "习惯正向打卡" : "习惯破戒记录",
      });
    },
    [pushReward, state.habits, updateAndPersist],
  );

  const checkInPeriodicTask = useCallback(
    async (
      taskId: string,
      _frequency: PeriodicTaskFrequency,
      completed: boolean,
    ) => {
      const target = state.periodicTasks.find((t) => t.id === taskId);
      if (!target || target.completed === completed) return;
      const xpDelta = completed ? target.xpReward : -target.xpReward;
      const goldDelta = completed ? target.goldReward : -target.goldReward;
      const nowIso = new Date().toISOString();

      updateAndPersist((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          totalXp: Math.max(0, prev.user.totalXp + xpDelta),
        },
        gold: Math.max(0, prev.gold + goldDelta),
        periodicTasks: prev.periodicTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                completed,
                completedAt: completed ? nowIso : null,
                updatedAt: nowIso,
              }
            : t,
        ),
      }));

      if (completed) {
        pushReward({
          xp: target.xpReward,
          gold: target.goldReward,
          gems: 0,
          fate: 0,
          areaKey: null,
          label: "周期任务打卡",
        });
      }
    },
    [pushReward, state.periodicTasks, updateAndPersist],
  );

  const updatePlacements = useCallback(
    async (nextPlacements: HomePlacementDTO[]): Promise<HomeActionResult> => {
      const ownedMap = buildOwnedQuantitiesMap(state.homeItems);
      const check = validateFullHomeLayout(nextPlacements, ownedMap);
      if (!check.valid) {
        return { ok: false, error: check.error ?? "布局校验未通过" };
      }
      updateAndPersist((prev) => ({
        ...prev,
        placements: nextPlacements,
        homeItems: syncPlacedCounts(prev.homeItems, nextPlacements),
      }));
      return { ok: true };
    },
    [state.homeItems, updateAndPersist],
  );

  const buyHomeItem = useCallback(
    async (itemKey: string, quantity = 1): Promise<HomeActionResult> => {
      const def = getHomeItemDef(itemKey);
      if (!def) return { ok: false, error: "未知家居好物" };
      const totalCost = def.priceGold * quantity;
      if (state.gold < totalCost) {
        return {
          ok: false,
          error: `金币不足，需要 ${totalCost} Gold（当前 ${state.gold} Gold）`,
        };
      }
      const nowIso = new Date().toISOString();
      updateAndPersist((prev) => {
        const exists = prev.homeItems.some((item) => item.itemKey === itemKey);
        const nextItems = exists
          ? prev.homeItems.map((item) =>
              item.itemKey === itemKey
                ? { ...item, quantity: item.quantity + quantity }
                : item,
            )
          : [
              ...prev.homeItems,
              {
                itemKey,
                quantity,
                placedCount: 0,
                unlockedAt: nowIso,
              },
            ];
        return {
          ...prev,
          gold: prev.gold - totalCost,
          homeItems: syncPlacedCounts(nextItems, prev.placements),
        };
      });

      pushReward({
        xp: 0,
        gold: -totalCost,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: `解锁 ${def.name} ×${quantity}`,
      });
      return { ok: true };
    },
    [pushReward, state.gold, updateAndPersist],
  );

  const resetDemoData = useCallback(() => {
    const fresh = createInitialDemoState();
    setState(fresh);
    writeDemoStateToStorage(fresh);
  }, []);

  const levelInfo = computeLevelFromTotalXp(state.user.totalXp);

  const periodicTasksByFreq = useMemo(
    () => ({
      DAILY: state.periodicTasks.filter((t) => t.frequency === "DAILY"),
      WEEKLY: state.periodicTasks.filter((t) => t.frequency === "WEEKLY"),
      MONTHLY: state.periodicTasks.filter((t) => t.frequency === "MONTHLY"),
    }),
    [state.periodicTasks],
  );

  const value = useMemo<HomeDataContextValue>(
    () => ({
      mode: "demo",
      isDemo: true,
      isLoading: false,
      isHomeOfflineFallback: false,
      user: {
        id: state.user.id,
        name: state.user.name,
        class: state.user.class,
        visionStatement: state.user.visionStatement,
        motto: state.user.motto,
        avatarUrl: state.user.avatarUrl,
        ...levelInfo,
        xpByArea: state.user.xpByArea,
        gold: state.gold,
      },
      resin: state.resin,
      tasksTodo: state.tasks.filter(
        (t) =>
          t.status === "TODO" ||
          t.status === "IN_PROGRESS" ||
          t.status === "REVIEW",
      ),
      tasksDone: state.tasks.filter((t) => t.status === "DONE"),
      projects: state.projects,
      goals: state.goals,
      assets: {
        ...state.assets,
        currency: { ...state.assets.currency, gold: state.gold },
      },
      walletTransactions: state.assets.transactions,
      routines: state.routines,
      commissions: null,
      notes: state.notes,
      reviews: state.reviews,
      habits: state.habits,
      periodicTasksByFreq,
      principles: state.principles,
      decisions: state.decisions,
      achievements: state.achievements,
      homeItems: state.homeItems,
      placements: state.placements,
      gold: state.gold,
      pendingOps: {
        task: false,
        routine: false,
        habit: false,
        periodic: false,
        wallet: false,
        note: false,
        review: false,
        layout: false,
        shop: false,
      },
      completeTask,
      createTask,
      createWalletTransaction,
      completeRoutine,
      createQuickNote,
      createDailyReview,
      tickHabit,
      checkInPeriodicTask,
      updatePlacements,
      buyHomeItem,
      resetDemoData,
    }),
    [
      buyHomeItem,
      checkInPeriodicTask,
      completeRoutine,
      completeTask,
      createDailyReview,
      createQuickNote,
      createTask,
      createWalletTransaction,
      levelInfo,
      periodicTasksByFreq,
      resetDemoData,
      state,
      tickHabit,
      updatePlacements,
    ],
  );

  return (
    <HomeDataContext.Provider value={value}>
      {children}
    </HomeDataContext.Provider>
  );
}

function LiveHomeDataProvider({ children }: { children: ReactNode }) {
  const pushReward = useRewardsStore((s) => s.push);

  const userQuery = useUser();
  const resinQuery = useResin();
  const tasksQuery = useTasks();
  const projectsQuery = useProjects("active");
  const goalsQuery = useGoals();
  const assetsQuery = useAssets();
  const walletTxQuery = useWalletTransactions({});
  const routinesQuery = useRoutines();
  const commissionsQuery = useCommissions();
  const notesQuery = useNotes();
  const reviewsQuery = useReviews("daily");
  const habitsQuery = useHabits();
  const dailyPeriodicQuery = usePeriodicTasks("DAILY");
  const weeklyPeriodicQuery = usePeriodicTasks("WEEKLY");
  const monthlyPeriodicQuery = usePeriodicTasks("MONTHLY");
  const principlesQuery = usePrinciples(false);
  const decisionsQuery = useDecisions();
  const homeQuery = useHome();

  const completeTaskMutation = useCompleteTask();
  const createTaskMutation = useCreateTask();
  const createWalletTxMutation = useCreateWalletTransaction();
  const completeRoutineMutation = useCompleteRoutine();
  const completeCommissionMutation = useCompleteCommission();
  const createNoteMutation = useCreateNote();
  const createReviewMutation = useCreateReview();
  const tickHabitMutation = useTickHabit();
  const checkInPeriodicMutation = useCheckInPeriodicTask();
  const saveHomeLayoutMutation = useSaveHomeLayout();
  const buyHomeItemMutation = useBuyHomeItem();

  const [fallbackHome, setFallbackHome] = useState<LiveFallbackHomeState>(() =>
    createInitialLiveFallbackHome(),
  );
  const [forceOfflineFallback, setForceOfflineFallback] = useState(false);

  useEffect(() => {
    setFallbackHome(readLiveFallbackHome());
  }, []);

  const isHomeOfflineFallback =
    forceOfflineFallback || homeQuery.isError || !homeQuery.data;

  const placements = useMemo(
    () =>
      !isHomeOfflineFallback && homeQuery.data?.placements?.length
        ? homeQuery.data.placements
        : fallbackHome.placements,
    [fallbackHome.placements, homeQuery.data?.placements, isHomeOfflineFallback],
  );

  const homeItems = useMemo(() => {
    const raw =
      !isHomeOfflineFallback && homeQuery.data?.items?.length
        ? homeQuery.data.items
        : fallbackHome.items;
    return syncPlacedCounts(raw, placements);
  }, [
    fallbackHome.items,
    homeQuery.data?.items,
    isHomeOfflineFallback,
    placements,
  ]);

  const gold = useMemo(() => {
    const serverGold =
      userQuery.data?.currency?.gold ??
      assetsQuery.data?.currency?.gold ??
      homeQuery.data?.gold ??
      0;
    return isHomeOfflineFallback
      ? Math.max(0, serverGold + fallbackHome.goldDelta)
      : serverGold;
  }, [
    assetsQuery.data?.currency?.gold,
    fallbackHome.goldDelta,
    homeQuery.data?.gold,
    isHomeOfflineFallback,
    userQuery.data?.currency?.gold,
  ]);

  const completeTask = useCallback(
    async (taskId: string) => {
      await completeTaskMutation.mutateAsync(taskId).catch(() => {});
    },
    [completeTaskMutation],
  );

  const createTask = useCallback(
    async (input: CreateQuickTaskInput): Promise<HomeActionResult> => {
      const title = input.title.trim();
      if (!title) return { ok: false, error: "请输入任务标题" };
      try {
        await createTaskMutation.mutateAsync({
          title,
          priority: input.priority ?? 2,
          projectId: input.projectId ?? null,
          notes: input.notes?.trim() || null,
          xpReward: 20,
          goldReward: 10,
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "创建任务失败",
        };
      }
    },
    [createTaskMutation],
  );

  const createWalletTransaction = useCallback(
    async (input: CreateQuickTransactionInput): Promise<HomeActionResult> => {
      const amountCents = Math.round(input.amountYuan * 100);
      if (!Number.isFinite(amountCents) || amountCents <= 0) {
        return { ok: false, error: "请输入大于 0 的金额" };
      }
      try {
        if (input.type === "income") {
          await createWalletTxMutation.mutateAsync({
            type: "income",
            amountCents,
            currencyCode: "CNY",
            counterparty: input.counterparty?.trim() || null,
            note: input.note?.trim() || null,
            occurredAt: new Date().toISOString(),
          });
        } else {
          const necessity = input.necessity ?? "essential";
          const livingBalance =
            assetsQuery.data?.pools.find((p) => p.type === "living")
              ?.balanceCents ?? 0;
          const sourcePoolType: "living" | "flexible" =
            necessity === "optional" || amountCents > livingBalance
              ? "flexible"
              : "living";
          await createWalletTxMutation.mutateAsync({
            type: "expense",
            amountCents,
            currencyCode: "CNY",
            necessity,
            sourcePoolType,
            acknowledgeWarning: true,
            counterparty: input.counterparty?.trim() || null,
            note: input.note?.trim() || null,
            occurredAt: new Date().toISOString(),
          });
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "记账失败",
        };
      }
    },
    [assetsQuery.data?.pools, createWalletTxMutation],
  );

  const completeRoutine = useCallback(
    async (routineId: string, commissionId?: string) => {
      try {
        if (commissionId) {
          await completeCommissionMutation.mutateAsync(commissionId);
        } else {
          await completeRoutineMutation.mutateAsync(routineId);
        }
      } catch {
        // React Query exposes error state if needed
      }
    },
    [completeCommissionMutation, completeRoutineMutation],
  );

  const createQuickNote = useCallback(
    async (input: CreateQuickNoteInput): Promise<HomeActionResult> => {
      const title = input.title.trim();
      const body = input.body.trim();
      if (!title && !body) return { ok: false, error: "请输入笔记内容" };
      try {
        await createNoteMutation.mutateAsync({
          kind: input.kind ?? "inspiration",
          title: title || null,
          body: body || title,
          tags: input.tags ?? ["灵感速记"],
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "保存笔记失败",
        };
      }
    },
    [createNoteMutation],
  );

  const createDailyReview = useCallback(
    async (input: CreateQuickReviewInput): Promise<HomeActionResult> => {
      const summary = input.summary.trim();
      if (!summary) return { ok: false, error: "请写下今日感悟" };
      try {
        await createReviewMutation.mutateAsync({
          kind: "daily",
          mood: input.mood,
          content: { oneLiner: summary, notes: summary },
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "保存复盘失败",
        };
      }
    },
    [createReviewMutation],
  );

  const tickHabit = useCallback(
    async (habitId: string, direction: "+" | "-") => {
      await tickHabitMutation
        .mutateAsync({ id: habitId, direction, date: todayYMD() })
        .catch(() => {});
    },
    [tickHabitMutation],
  );

  const checkInPeriodicTask = useCallback(
    async (
      taskId: string,
      _frequency: PeriodicTaskFrequency,
      completed: boolean,
    ) => {
      await checkInPeriodicMutation
        .mutateAsync({ id: taskId, completed })
        .catch(() => {});
    },
    [checkInPeriodicMutation],
  );

  const updatePlacements = useCallback(
    async (nextPlacements: HomePlacementDTO[]): Promise<HomeActionResult> => {
      const ownedMap = buildOwnedQuantitiesMap(homeItems);
      const check = validateFullHomeLayout(nextPlacements, ownedMap);
      if (!check.valid) {
        return { ok: false, error: check.error ?? "布局校验未通过" };
      }

      const nextFallback: LiveFallbackHomeState = {
        ...fallbackHome,
        placements: nextPlacements,
        items: syncPlacedCounts(homeItems, nextPlacements),
      };
      setFallbackHome(nextFallback);
      writeLiveFallbackHome(nextFallback);

      if (homeQuery.isError) {
        return { ok: true };
      }

      try {
        await saveHomeLayoutMutation.mutateAsync({ placements: nextPlacements });
        return { ok: true };
      } catch {
        setForceOfflineFallback(true);
        return { ok: true };
      }
    },
    [fallbackHome, homeItems, homeQuery.isError, saveHomeLayoutMutation],
  );

  const buyHomeItem = useCallback(
    async (itemKey: string, quantity = 1): Promise<HomeActionResult> => {
      const def = getHomeItemDef(itemKey);
      if (!def) return { ok: false, error: "未知家居好物" };
      const totalCost = def.priceGold * quantity;

      if (!homeQuery.isError && !forceOfflineFallback) {
        try {
          await buyHomeItemMutation.mutateAsync({ itemKey, quantity });
          pushReward({
            xp: 0,
            gold: -totalCost,
            gems: 0,
            fate: 0,
            areaKey: null,
            label: `购买 ${def.name} ×${quantity}`,
          });
          return { ok: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          // Business rejection (insufficient gold, validation) should report directly
          if (msg.includes("金币") || msg.includes("400") || msg.includes("409")) {
            return { ok: false, error: msg };
          }
          setForceOfflineFallback(true);
        }
      }

      // Local fallback when Postgres/home API is unreachable
      if (gold < totalCost) {
        return { ok: false, error: `金币不足，需要 ${totalCost} Gold` };
      }
      const nowIso = new Date().toISOString();
      const exists = homeItems.some((item) => item.itemKey === itemKey);
      const nextItems = exists
        ? homeItems.map((item) =>
            item.itemKey === itemKey
              ? { ...item, quantity: item.quantity + quantity }
              : item,
          )
        : [
            ...homeItems,
            { itemKey, quantity, placedCount: 0, unlockedAt: nowIso },
          ];
      const nextFallback: LiveFallbackHomeState = {
        placements,
        items: syncPlacedCounts(nextItems, placements),
        goldDelta: fallbackHome.goldDelta - totalCost,
      };
      setFallbackHome(nextFallback);
      writeLiveFallbackHome(nextFallback);
      pushReward({
        xp: 0,
        gold: -totalCost,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: `购买 ${def.name} ×${quantity}`,
      });
      return { ok: true };
    },
    [
      buyHomeItemMutation,
      fallbackHome.goldDelta,
      forceOfflineFallback,
      gold,
      homeItems,
      homeQuery.isError,
      placements,
      pushReward,
    ],
  );

  const allTasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const tasksTodo = useMemo(
    () =>
      allTasks.filter(
        (t) =>
          t.status === "TODO" ||
          t.status === "IN_PROGRESS" ||
          t.status === "REVIEW",
      ),
    [allTasks],
  );
  const tasksDone = useMemo(
    () => allTasks.filter((t) => t.status === "DONE"),
    [allTasks],
  );

  const value = useMemo<HomeDataContextValue>(
    () => ({
      mode: "live",
      isDemo: false,
      isLoading: userQuery.isLoading,
      isHomeOfflineFallback,
      user: {
        id: userQuery.data?.id ?? "live-user",
        name: userQuery.data?.name ?? "旅行者",
        class: userQuery.data?.class ?? "人生探索者",
        visionStatement: userQuery.data?.visionStatement ?? null,
        motto: userQuery.data?.motto ?? null,
        avatarUrl:
          userQuery.data?.avatarUrl ??
          "/art-packs/legacy-lifeos/lifeos/profile_avatar.png",
        level: userQuery.data?.level ?? 1,
        xpIntoLevel: userQuery.data?.xpIntoLevel ?? 0,
        xpForNext: userQuery.data?.xpForNext ?? 1000,
        levelProgress: userQuery.data?.levelProgress ?? 0,
        totalXp: userQuery.data?.totalXp ?? 0,
        xpByArea: userQuery.data?.xpByArea ?? {},
        gold,
      },
      resin: {
        current: resinQuery.data?.current ?? 0,
        max: resinQuery.data?.max ?? 200,
        isFull: resinQuery.data?.isFull ?? false,
      },
      tasksTodo,
      tasksDone,
      projects: projectsQuery.data ?? [],
      goals: goalsQuery.data ?? [],
      assets: assetsQuery.data ?? null,
      walletTransactions:
        walletTxQuery.data ?? assetsQuery.data?.transactions ?? [],
      routines: routinesQuery.data ?? [],
      commissions: commissionsQuery.data ?? null,
      notes: notesQuery.data ?? [],
      reviews: reviewsQuery.data ?? [],
      habits: habitsQuery.data ?? [],
      periodicTasksByFreq: {
        DAILY: dailyPeriodicQuery.data?.tasks ?? [],
        WEEKLY: weeklyPeriodicQuery.data?.tasks ?? [],
        MONTHLY: monthlyPeriodicQuery.data?.tasks ?? [],
      },
      principles: principlesQuery.data ?? [],
      decisions: decisionsQuery.data ?? [],
      achievements: [],
      homeItems,
      placements,
      gold,
      pendingOps: {
        task: completeTaskMutation.isPending || createTaskMutation.isPending,
        routine:
          completeRoutineMutation.isPending ||
          completeCommissionMutation.isPending,
        habit: tickHabitMutation.isPending,
        periodic: checkInPeriodicMutation.isPending,
        wallet: createWalletTxMutation.isPending,
        note: createNoteMutation.isPending,
        review: createReviewMutation.isPending,
        layout: saveHomeLayoutMutation.isPending,
        shop: buyHomeItemMutation.isPending,
      },
      completeTask,
      createTask,
      createWalletTransaction,
      completeRoutine,
      createQuickNote,
      createDailyReview,
      tickHabit,
      checkInPeriodicTask,
      updatePlacements,
      buyHomeItem,
      resetDemoData: () => {},
    }),
    [
      assetsQuery.data,
      buyHomeItem,
      buyHomeItemMutation.isPending,
      checkInPeriodicMutation.isPending,
      checkInPeriodicTask,
      commissionsQuery.data,
      completeCommissionMutation.isPending,
      completeRoutine,
      completeRoutineMutation.isPending,
      completeTask,
      completeTaskMutation.isPending,
      createDailyReview,
      createNoteMutation.isPending,
      createQuickNote,
      createReviewMutation.isPending,
      createTask,
      createTaskMutation.isPending,
      createWalletTransaction,
      createWalletTxMutation.isPending,
      dailyPeriodicQuery.data?.tasks,
      decisionsQuery.data,
      goalsQuery.data,
      gold,
      habitsQuery.data,
      homeItems,
      isHomeOfflineFallback,
      monthlyPeriodicQuery.data?.tasks,
      notesQuery.data,
      placements,
      principlesQuery.data,
      projectsQuery.data,
      resinQuery.data,
      reviewsQuery.data,
      routinesQuery.data,
      saveHomeLayoutMutation.isPending,
      tasksDone,
      tasksTodo,
      tickHabit,
      tickHabitMutation.isPending,
      updatePlacements,
      userQuery.data,
      userQuery.isLoading,
      walletTxQuery.data,
      weeklyPeriodicQuery.data?.tasks,
    ],
  );

  return (
    <HomeDataContext.Provider value={value}>
      {children}
    </HomeDataContext.Provider>
  );
}

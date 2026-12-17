"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import { todayYMD, addDaysYMD } from "@/lib/date";
import type {
  UserSnapshot,
  AreaDTO,
  TaskDTO,
  HabitDTO,
  RoutineDTO,
  PeriodicTaskFrequency,
  PeriodicTaskDTO,
  PeriodicTasksSnapshotDTO,
  DailyTaskWeekSnapshotDTO,
  CommissionsTodayDTO,
  ReviewDTO,
  RewardResult,
  GoalDTO,
  ProjectDTO,
  MilestoneDTO,
  GoalTreeDTO,
  ProjectTreeDTO,
  RewardItemDTO,
  AchievementDTO,
  GachaState,
  GachaPullResult,
  FreezeState,
  BPSnapshot,
  BPLevelReward,
  PrincipleDTO,
  DecisionDTO,
  TitlesSnapshot,
  NoteDTO,
  NoteTreeNodeDTO,
  EventSnapshotDTO,
  EquipmentSnapshotDTO,
  AssetsSnapshotDTO,
  DashboardSnapshotDTO,
  WalletTransactionDTO,
  InventorySnapshotDTO,
  InventoryRewardInstanceDTO,
} from "@/lib/types";
import { useEnergyEvents } from "@/stores/energy";
import type { EnergyReceipt, EnergyToday } from "@lifeos/contracts/energy";
import { useRewardsStore } from "@/stores/rewards";

export const qk = {
  dashboard: ["dashboard"] as const,
  user: ["user"] as const,
  areas: ["areas"] as const,
  tasks: (status?: string) => ["tasks", { status }] as const,
  habits: ["habits"] as const,
  routines: ["routines"] as const,
  periodicTasks: (frequency: PeriodicTaskFrequency, date?: string) =>
    ["periodic-tasks", { frequency, date }] as const,
  commissions: ["commissions", "today"] as const,
  reviews: (kind?: string) => ["reviews", { kind }] as const,
  goals: ["goals"] as const,
  projects: (status?: string) => ["projects", { status }] as const,
  goalTree: (id: string) => ["planning-tree", "goal", id] as const,
  projectTree: (id: string) => ["planning-tree", "project", id] as const,
  milestones: (projectId: string) => ["milestones", projectId] as const,
  rewards: ["rewards"] as const,
  achievements: ["achievements"] as const,
  gacha: ["gacha"] as const,
  freeze: ["freeze"] as const,
  battlepass: ["battlepass"] as const,
  principles: (archived?: boolean) => ["principles", { archived }] as const,
  decisions: (status?: string) => ["decisions", { status }] as const,
  titles: ["titles"] as const,
  resin: ["resin"] as const,
  notes: (filters?: Record<string, string | undefined>) => ["notes", filters ?? {}] as const,
  notesTree: (archived?: "1" | "0") => ["notes", "tree", archived ?? "0"] as const,
  notesTrash: ["notes", "trash"] as const,
  note: (id: string) => ["notes", "detail", id] as const,
  events: ["events"] as const,
  equipment: ["equipment"] as const,
  assets: ["assets"] as const,
  assetsHeader: ["assets", "header"] as const,
  walletTransactions: (filters?: WalletTransactionFilters) =>
    ["wallet-transactions", filters ?? {}] as const,
  inventory: ["inventory"] as const,
};

type QueryOptions = {
  enabled?: boolean;
  staleTime?: number;
};

function invalidateDashboard(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: qk.dashboard });
}

function invalidatePlanning(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["planning-tree"] });
  qc.invalidateQueries({ queryKey: ["milestones"] });
  qc.invalidateQueries({ queryKey: ["projects"] });
  qc.invalidateQueries({ queryKey: qk.goals });
}

function invalidateWallet(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: qk.assets });
  qc.invalidateQueries({ queryKey: ["wallet-transactions"] });
  invalidateDashboard(qc);
}

export type WalletTransactionFilters = {
  type?: string;
  necessity?: string;
  pool?: string;
  month?: string;
};

// ---------- queries ----------
export const useDashboard = () =>
  useQuery({
    queryKey: qk.dashboard,
    queryFn: () => api<DashboardSnapshotDTO>("/api/dashboard"),
    staleTime: 30_000,
  });

export const useUser = (options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.user,
    queryFn: () => api<UserSnapshot>("/api/user"),
    enabled: options.enabled,
  });

export const useAreas = (options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.areas,
    queryFn: () => api<AreaDTO[]>("/api/areas", { backend: true }),
    enabled: options.enabled,
  });

export const useTasks = (status?: string, options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.tasks(status),
    queryFn: () =>
      api<TaskDTO[]>(`/api/tasks${status ? `?status=${status}` : ""}`, {
        backend: true,
      }),
    enabled: options.enabled,
  });

export const useHabits = () =>
  useQuery({ queryKey: qk.habits, queryFn: () => api<HabitDTO[]>("/api/habits") });

export const useRoutines = (options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.routines,
    queryFn: () => api<RoutineDTO[]>("/api/routines"),
    enabled: options.enabled,
  });

export const useCommissions = (options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.commissions,
    queryFn: () => api<CommissionsTodayDTO>("/api/commissions/today"),
    staleTime: 30_000,
    enabled: options.enabled,
  });

export const useReviews = (kind?: string) =>
  useQuery({
    queryKey: qk.reviews(kind),
    queryFn: () => api<ReviewDTO[]>(`/api/review${kind ? `?kind=${kind}` : ""}`),
  });

// ---------- mutations ----------

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api("/api/user", { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.user });
      invalidateDashboard(qc);
    },
  });
}

function refreshEnergyProfile(qc: ReturnType<typeof useQueryClient>, task: TaskDTO, input: Record<string, unknown>) {
  if (input.schedule && (Number(task.mindDelta) <= -20 || Number(task.bodyDelta) <= -20)) {
    useEnergyEvents.setState({ heavyScheduled: Date.now() });
  }
  if (task.energySource !== "user" && (input.title || "areaId" in input || "notes" in input) && qc.getQueryData<EnergyToday>(["energy", "today"])?.aiEnabled) {
    for (const delay of [3000, 11000]) setTimeout(() => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy", "today"] });
    }, delay);
  }
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<TaskDTO>("/api/tasks", {
        method: "POST",
        json: body,
        backend: true,
      }),
    onSuccess: (task, input) => {
      refreshEnergyProfile(qc, task, input);
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function useCompleteTask() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (id: string) =>
      api<{ task: TaskDTO; reward: RewardResult; energy: EnergyReceipt | null }>(`/api/tasks/${id}/complete`, {
        method: "POST",
        backend: true,
      }),
    // Optimistic: flip the row to DONE in every cached tasks list before
    // the server confirms. Eliminates the visible Neon-roundtrip stall
    // (the user's "5-7s wait after clicking complete" pain).
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["energy", "today"] });
      qc.setQueryData<EnergyToday>(["energy", "today"], old => old && ({
        ...old, candidates: old.candidates.filter(t => t.id !== id),
      }));
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const snapshots = qc.getQueriesData<TaskDTO[]>({ queryKey: ["tasks"] });
      qc.setQueriesData<TaskDTO[]>({ queryKey: ["tasks"] }, (old) =>
        old?.map((t) =>
          t.id === id
            ? { ...t, status: "DONE" as const, completedAt: new Date().toISOString() }
            : t,
        ),
      );
      return { snapshots };
    },
    onError: (_err, _id, context) => {
      // Rollback every snapshot we took
      if (context?.snapshots) {
        for (const [key, value] of context.snapshots) {
          qc.setQueryData(key, value);
        }
      }
    },
    onSuccess: (data) => {
      useEnergyEvents.getState().receive(data.energy);
      push({
        xp: data.reward.xpGranted,
        gold: data.reward.goldGranted,
        gems: 0,
        fate: 0,
        areaKey: data.reward.areaKey,
        label: "Task done",
      });
    },
    onSettled: () => {
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.areas });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/api/tasks/${id}`, { method: "DELETE", backend: true }),
    onSuccess: () => {
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
      invalidateDashboard(qc);
    },
  });
}

export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api<TaskDTO>(`/api/tasks/${id}`, {
        method: "PATCH",
        json: body,
        backend: true,
      }),
    onSuccess: (task, input) => {
      refreshEnergyProfile(qc, task, input);
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function usePeriodicTasks(frequency: PeriodicTaskFrequency, date?: string, enabled = true) {
  return useQuery({
    queryKey: qk.periodicTasks(frequency, date),
    queryFn: () => {
      const params = new URLSearchParams({ frequency });
      if (date) params.set("date", date);
      return api<PeriodicTasksSnapshotDTO>(`/api/periodic-tasks?${params}`, { backend: true });
    },
    // Refresh across period boundaries, including when this page stays open.
    refetchInterval: 60_000,
    enabled,
  });
}

export function useDailyTaskWeek(date?: string, enabled = true) {
  return useQuery({
    queryKey: ["periodic-tasks", "daily-week", { date }],
    queryFn: () => api<DailyTaskWeekSnapshotDTO>(
      `/api/periodic-tasks/week${date ? `?${new URLSearchParams({ date })}` : ""}`,
      { backend: true },
    ),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useCreatePeriodicTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<PeriodicTaskDTO>("/api/periodic-tasks", { method: "POST", json: body, backend: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["periodic-tasks"] }),
  });
}

export function useUpdatePeriodicTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<PeriodicTaskDTO>(`/api/periodic-tasks/${id}`, { method: "PATCH", json: body, backend: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["periodic-tasks"] }),
  });
}

export function useArchivePeriodicTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/periodic-tasks/${id}`, { method: "DELETE", backend: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["periodic-tasks"] }),
  });
}

export function useCheckInPeriodicTask() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: ({ id, completed, periodKey }: { id: string; completed: boolean; periodKey?: string }) =>
      api<{ task: PeriodicTaskDTO; reward: RewardResult | null; already: boolean }>(
        `/api/periodic-tasks/${id}/check-in`,
        { method: "POST", json: { completed, periodKey }, backend: true },
      ),
    onSuccess: ({ reward, task }) => {
      if (reward && (reward.xpGranted || reward.goldGranted)) {
        push({ xp: reward.xpGranted, gold: reward.goldGranted, gems: 0, fate: 0,
          areaKey: reward.areaKey, label: task.completed ? "周期任务打卡" : "撤销周期打卡" });
      }
      qc.invalidateQueries({ queryKey: ["periodic-tasks"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.areas });
      qc.invalidateQueries({ queryKey: qk.achievements });
      qc.invalidateQueries({ queryKey: qk.events });
      invalidateDashboard(qc);
    },
    onError: () => qc.invalidateQueries({ queryKey: ["periodic-tasks"] }),
  });
}

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<HabitDTO>("/api/habits", { method: "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.habits });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function useTickHabit() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: ({
      id,
      direction,
      date,
      toggle = true,
    }: {
      id: string;
      direction: "+" | "-";
      date?: string;
      toggle?: boolean;
    }) =>
      api<{
        habit: HabitDTO;
        reward: RewardResult;
        toggledOff?: boolean;
      }>(`/api/habits/${id}/tick`, {
        method: "POST",
        json: { direction, date, toggle },
      }),
    onMutate: async ({ id, direction, date, toggle = true }) => {
      await qc.cancelQueries({ queryKey: qk.habits });
      const snapshot = qc.getQueryData<HabitDTO[]>(qk.habits);
      const day = date;
      qc.setQueryData<HabitDTO[]>(qk.habits, (old) =>
        old?.map((h) => {
          if (h.id !== id) return h;
          const ticks = h.ticks ?? [];
          const existing =
            day != null
              ? ticks.find((t) => t.date === day && t.direction === direction)
              : undefined;
          if (toggle && existing && day) {
            return {
              ...h,
              positiveCount:
                direction === "+"
                  ? Math.max(0, h.positiveCount - 1)
                  : h.positiveCount,
              negativeCount:
                direction === "-"
                  ? Math.max(0, h.negativeCount - 1)
                  : h.negativeCount,
              ticks: ticks.filter((t) => t.id !== existing.id),
            };
          }
          if (existing && !toggle) return h;
          return {
            ...h,
            positiveCount:
              direction === "+" ? h.positiveCount + 1 : h.positiveCount,
            negativeCount:
              direction === "-" ? h.negativeCount + 1 : h.negativeCount,
            ticks: day
              ? [
                  ...ticks,
                  {
                    id: `optimistic-${id}-${day}-${direction}`,
                    direction,
                    date: day,
                    createdAt: new Date().toISOString(),
                  },
                ]
              : ticks,
          };
        }),
      );
      return { snapshot };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.snapshot) qc.setQueryData(qk.habits, ctx.snapshot);
    },
    onSuccess: (data, vars) => {
      if (data.habit) {
        qc.setQueryData<HabitDTO[]>(qk.habits, (old) =>
          old?.map((h) => (h.id === vars.id ? { ...h, ...data.habit } : h)),
        );
      }
      const sign = data.toggledOff
        ? vars.direction === "+"
          ? -1
          : 1
        : vars.direction === "+"
          ? 1
          : -1;
      if (vars.direction === "+") {
        push({
          xp: sign * Math.abs(data.reward.xpGranted || data.habit.xpPerTick),
          gold: sign * Math.abs(data.reward.goldGranted || data.habit.goldPerTick),
          gems: 0,
          fate: 0,
          areaKey: data.reward.areaKey,
          label: data.toggledOff ? "取消打卡" : "习惯打卡",
        });
      } else {
        push({
          xp: sign * data.habit.xpPerTick,
          gold: sign * data.habit.goldPerTick,
          gems: 0,
          fate: 0,
          areaKey: data.reward.areaKey,
          label: data.toggledOff ? "撤销破戒" : "习惯破戒",
        });
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.habits });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.areas });
      invalidateDashboard(qc);
    },
  });
}

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/habits/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.habits });
      invalidateDashboard(qc);
    },
  });
}

export function useCreateRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<RoutineDTO>("/api/routines", { method: "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.routines });
      qc.invalidateQueries({ queryKey: ["energy"] });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function useUpdateRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<RoutineDTO>(`/api/routines/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.routines });
      qc.invalidateQueries({ queryKey: ["energy"] });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function useCompleteRoutine() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (id: string) =>
      api<{ routine: RoutineDTO; reward: RewardResult; streak: number }>(
        `/api/routines/${id}/complete`,
        { method: "POST" }
      ),
    // Optimistic: replicate the server's streak math so the row flips to
    // "done today" + streak+1 instantly, instead of waiting on the
    // round-trip.
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: qk.routines });
      const snapshot = qc.getQueryData<RoutineDTO[]>(qk.routines);
      const today = todayYMD();
      const yesterday = addDaysYMD(today, -1);
      qc.setQueryData<RoutineDTO[]>(qk.routines, (old) =>
        old?.map((r) => {
          if (r.id !== id || r.completedToday) return r;
          const newStreak =
            r.lastCompletedDate === yesterday ? r.streakCurrent + 1 : 1;
          return {
            ...r,
            streakCurrent: newStreak,
            streakBest: Math.max(r.streakBest, newStreak),
            lastCompletedDate: today,
            completedToday: true,
          };
        }),
      );
      return { snapshot };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.snapshot) qc.setQueryData(qk.routines, ctx.snapshot);
    },
    onSuccess: (data) => {
      push({
        xp: data.reward.xpGranted,
        gold: data.reward.goldGranted,
        gems: 0,
        fate: 0,
        areaKey: data.reward.areaKey,
        label: `Routine · streak ${data.streak}`,
      });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.routines });
      qc.invalidateQueries({ queryKey: ["energy"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.areas });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export function useDeleteRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/routines/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: qk.routines });
      qc.invalidateQueries({ queryKey: ["energy"] });
      invalidateDashboard(qc);
    },
  });
}

export function useCompleteCommission() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (itemId: string) =>
      api<{
        items: unknown;
        energy: EnergyReceipt | null;
        completedCount: number;
        bonusClaimed: boolean;
        reward: RewardResult;
        bonusReward: RewardResult | null;
        allDone: boolean;
      }>(`/api/commissions/complete`, {
        method: "POST",
        json: { itemId },
      }),
    // Optimistic: flip the item to done + recompute completedCount +
    // pre-claim the 4/4 bonus state so the schedule card responds
    // immediately. Reward toast still waits for the server confirm.
    onMutate: async (itemId) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: qk.commissions }),
        qc.cancelQueries({ queryKey: qk.dashboard }),
      ]);
      const snapshot = qc.getQueryData<CommissionsTodayDTO>(qk.commissions);
      const dashboardSnapshot = qc.getQueryData<DashboardSnapshotDTO>(qk.dashboard);
      qc.setQueryData<CommissionsTodayDTO>(qk.commissions, (old) => {
        if (!old) return old;
        const nextItems = old.items.map((it) =>
          it.id === itemId ? { ...it, done: true } : it,
        );
        const completedCount = nextItems.filter((it) => it.done).length;
        const allDone =
          completedCount === nextItems.length && nextItems.length > 0;
        return {
          ...old,
          items: nextItems,
          completedCount,
          bonusClaimed: allDone ? true : old.bonusClaimed,
        };
      });
      qc.setQueryData<DashboardSnapshotDTO>(qk.dashboard, (old) => {
        if (!old) return old;
        const nextItems = old.commissions.items.map((it) =>
          it.id === itemId ? { ...it, done: true } : it,
        );
        const completedCount = nextItems.filter((it) => it.done).length;
        const allDone =
          completedCount === nextItems.length && nextItems.length > 0;
        return {
          ...old,
          commissions: {
            ...old.commissions,
            items: nextItems,
            completedCount,
            bonusClaimed: allDone ? true : old.commissions.bonusClaimed,
          },
        };
      });
      return { snapshot, dashboardSnapshot };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.snapshot) qc.setQueryData(qk.commissions, ctx.snapshot);
      if (ctx?.dashboardSnapshot) {
        qc.setQueryData(qk.dashboard, ctx.dashboardSnapshot);
      }
    },
    onSuccess: (data) => {
      useEnergyEvents.getState().receive(data.energy);
      push({
        xp: data.reward.xpGranted,
        gold: data.reward.goldGranted,
        gems: 0,
        fate: 0,
        areaKey: data.reward.areaKey,
        label: "Commission",
      });
      if (data.bonusReward) {
        push({
          xp: data.bonusReward.xpGranted,
          gold: data.bonusReward.goldGranted,
          gems: data.bonusReward.gemsGranted ?? 0,
          fate: data.bonusReward.fateGranted ?? 0,
          areaKey: null,
          label: "🎉 All 4 Complete!",
        });
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.commissions });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.areas });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: qk.habits });
      qc.invalidateQueries({ queryKey: qk.routines });
      qc.invalidateQueries({ queryKey: ["energy"] });
      invalidateDashboard(qc);
    },
  });
}

export function useRegenerateCommissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/commissions/today", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

// ---------- Phase 2/3 ----------

export const useGoals = (options: QueryOptions = {}) =>
  useQuery({ queryKey: qk.goals, queryFn: () => api<GoalDTO[]>("/api/goals"), enabled: options.enabled });

export const useProjects = (status?: string, options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.projects(status),
    enabled: options.enabled,
    queryFn: () => api<ProjectDTO[]>(`/api/projects${status ? `?status=${status}` : ""}`),
  });

export type ProjectTaskBoardMove = {
  projectId: string;
  movedTaskId: string;
  movedStatus: "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
  tasks: Array<{ id: string; position: number }>;
};

export function useMoveProjectTask() {
  const qc = useQueryClient();
  const push = useRewardsStore((state) => state.push);
  return useMutation({
    mutationFn: (body: ProjectTaskBoardMove) =>
      api<{ tasks: TaskDTO[]; reward: RewardResult | null; energy: EnergyReceipt | null }>("/api/tasks/board-move", {
        method: "PATCH",
        json: body,
      }),
    onSuccess: (result) => {
      useEnergyEvents.getState().receive(result.energy);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
      invalidatePlanning(qc);
      if (result.reward) {
        push({ xp: result.reward.xpGranted, gold: result.reward.goldGranted, gems: 0, fate: 0, areaKey: result.reward.areaKey, label: "Task done" });
        invalidateWallet(qc);
      }
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.areas });
      qc.invalidateQueries({ queryKey: qk.commissions });
      invalidateDashboard(qc);
    },
  });
}

export const useGoalTree = (id: string) =>
  useQuery({
    queryKey: qk.goalTree(id),
    queryFn: () => api<GoalTreeDTO>(`/api/goals/${id}/tree`),
    enabled: Boolean(id),
  });

export const useProjectTree = (id: string) =>
  useQuery({
    queryKey: qk.projectTree(id),
    queryFn: () => api<ProjectTreeDTO>(`/api/projects/${id}/tree`),
    enabled: Boolean(id),
  });

export const useMilestones = (projectId: string) =>
  useQuery({
    queryKey: qk.milestones(projectId),
    queryFn: () => api<MilestoneDTO[]>(`/api/milestones?projectId=${encodeURIComponent(projectId)}`),
    enabled: Boolean(projectId),
  });

export function useCreateMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<MilestoneDTO>("/api/milestones", { method: "POST", json: body }),
    onSuccess: () => invalidatePlanning(qc),
  });
}

export function useUpdateMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<MilestoneDTO>(`/api/milestones/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
    },
  });
}

export function useDeleteMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/milestones/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
    },
  });
}

export const useRewards = () =>
  useQuery({ queryKey: qk.rewards, queryFn: () => api<RewardItemDTO[]>("/api/rewards") });

export const useAssets = (options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.assets,
    queryFn: () => api<AssetsSnapshotDTO>("/api/assets"),
    enabled: options.enabled,
    staleTime: options.staleTime,
  });

export type AssetsHeaderSnapshot = {
  livingBalanceCents: number;
  livingTargetCents: number;
  initialized: boolean;
};

export const useAssetsHeader = () =>
  useQuery({
    queryKey: qk.assetsHeader,
    queryFn: async (): Promise<AssetsHeaderSnapshot> => {
      const data = await api<AssetsHeaderSnapshot | AssetsSnapshotDTO>("/api/assets?view=header");
      // The web and API deploy independently; support the older API during rollout.
      if ("plan" in data) {
        return {
          livingBalanceCents: data.pools.find((pool) => pool.type === "living")?.balanceCents ?? 0,
          livingTargetCents: data.plan.livingTargetCents,
          initialized: data.plan.initialized ?? true,
        };
      }
      return data;
    },
    staleTime: 60_000,
  });

export const useWalletTransactions = (
  filters: WalletTransactionFilters,
  options: QueryOptions = {},
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  return useQuery({
    queryKey: qk.walletTransactions(filters),
    queryFn: () =>
      api<WalletTransactionDTO[]>(`/api/assets/transactions${query ? `?${query}` : ""}`),
    enabled: options.enabled,
  });
};

export const useInventory = () =>
  useQuery({
    queryKey: qk.inventory,
    queryFn: () => api<InventorySnapshotDTO>("/api/inventory"),
  });

export function useUpdateInventoryReward() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      action,
      note,
    }: {
      id: string;
      action: "fulfill" | "use" | "discard";
      note?: string | null;
    }) =>
      api<InventoryRewardInstanceDTO>(`/api/inventory/rewards/${id}`, {
        method: "PATCH",
        json: { action, note },
      }),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: qk.inventory });
      if (variables.action === "fulfill") invalidateWallet(qc);
    },
  });
}

export function useInitializeWallet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ ok: true }>("/api/assets/initialize", { method: "POST", json: body }),
    onSuccess: () => {
      invalidateWallet(qc);
    },
  });
}

export function useResetWallet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ ok: true }>("/api/assets/reset", { method: "POST" }),
    onSuccess: () => invalidateWallet(qc),
  });
}

export function useCreateWalletTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<WalletTransactionDTO>("/api/assets/transactions", { method: "POST", json: body }),
    onSuccess: () => {
      invalidateWallet(qc);
    },
  });
}

export function useDeleteWalletTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/api/assets/transactions/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateWallet(qc);
    },
  });
}

export function useUpdateWalletTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<WalletTransactionDTO>(`/api/assets/transactions/${id}`, {
        method: "PATCH",
        json: body,
      }),
    onSuccess: () => invalidateWallet(qc),
  });
}

export function useRefundWalletTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<WalletTransactionDTO>(`/api/assets/transactions/${id}/refund`, {
        method: "POST",
      }),
    onSuccess: () => invalidateWallet(qc),
  });
}

export function useUpdateWalletSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api("/api/assets/settings", { method: "PUT", json: body }),
    onSuccess: () => {
      invalidateWallet(qc);
    },
  });
}

export function useRolloverWallet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ ok: true; amountCents: number }>("/api/assets/rollover", { method: "POST" }),
    onSuccess: () => {
      invalidateWallet(qc);
    },
  });
}

export const useAchievements = () =>
  useQuery({ queryKey: qk.achievements, queryFn: () => api<AchievementDTO[]>("/api/achievements") });

export function useCreateCustomAchievement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ id: string }>("/api/achievements/custom", { method: "POST", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.achievements }),
  });
}

export function useDeleteCustomAchievement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/api/achievements/custom/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.achievements }),
  });
}

export function useUnlockAchievement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/api/achievements/${id}/unlock`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.achievements });
      qc.invalidateQueries({ queryKey: qk.user });
      invalidateDashboard(qc);
    },
  });
}

export const useGacha = () =>
  useQuery({ queryKey: qk.gacha, queryFn: () => api<GachaState>("/api/gacha"), staleTime: 5_000 });

export const useFreeze = () =>
  useQuery({ queryKey: qk.freeze, queryFn: () => api<FreezeState>("/api/freeze") });

export function useCreateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<GoalDTO>("/api/goals", { method: "POST", json: body }),
    onSuccess: () => {
      invalidatePlanning(qc);
    },
  });
}

export function useUpdateGoal() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<{ goal: GoalDTO; reward: RewardResult | null }>(`/api/goals/${id}`, {
        method: "PATCH",
        json: body,
      }),
    onSuccess: (data) => {
      invalidatePlanning(qc);
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: data.reward.gemsGranted ?? 0,
          fate: data.reward.fateGranted ?? 0,
          areaKey: data.reward.areaKey,
          label: "🎯 Goal Done",
        });
      }
      qc.invalidateQueries({ queryKey: qk.goals });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.achievements });
      invalidateDashboard(qc);
    },
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/goals/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidatePlanning(qc);
    },
  });
}

export function useUpdateKR() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ goalId, krId, body }: { goalId: string; krId: string; body: Record<string, unknown> }) =>
      api(`/api/goals/${goalId}/kr/${krId}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      invalidatePlanning(qc);
    },
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<ProjectDTO>("/api/projects", { method: "POST", json: body }),
    onSuccess: () => {
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: qk.goals });
    },
  });
}

export function useUpdateProject() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<{ project: ProjectDTO; reward: RewardResult | null }>(`/api/projects/${id}`, {
        method: "PATCH",
        json: body,
      }),
    onSuccess: (data) => {
      invalidatePlanning(qc);
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: data.reward.gemsGranted ?? 0,
          fate: data.reward.fateGranted ?? 0,
          areaKey: data.reward.areaKey,
          label: "🏗️ Project Done",
        });
      }
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.achievements });
      qc.invalidateQueries({ queryKey: qk.goals });
      invalidateDashboard(qc);
    },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidatePlanning(qc);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["energy"] });
    },
  });
}

export function useCreateReward() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<RewardItemDTO>("/api/rewards", { method: "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.rewards });
      qc.invalidateQueries({ queryKey: qk.gacha });
    },
  });
}

export function useUpdateReward() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/api/rewards/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.rewards });
      qc.invalidateQueries({ queryKey: qk.gacha });
    },
  });
}

export function useDeleteReward() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/rewards/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.rewards });
      qc.invalidateQueries({ queryKey: qk.gacha });
    },
  });
}

export function useRedeemReward() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (id: string) =>
      api<{
        redemption: { id: string; costMoneyCents: number; costGold: number };
        reward: RewardItemDTO;
        balances: { gold: number; moneyAvailableCents: number };
      }>(
        `/api/rewards/${id}/redeem`,
        {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
        }
      ),
    onSuccess: (data) => {
      qc.setQueryData<UserSnapshot>(qk.user, (current) =>
        current
          ? {
              ...current,
              currency: { ...current.currency, gold: data.balances.gold },
            }
          : current,
      );
      qc.setQueryData<AssetsSnapshotDTO>(qk.assets, (current) => {
        if (!current) return current;
        const previousFlexible =
          current.pools.find((pool) => pool.type === "flexible")?.balanceCents ??
          data.balances.moneyAvailableCents;
        const balanceDelta = data.balances.moneyAvailableCents - previousFlexible;
        return {
          ...current,
          summary: {
            ...current.summary,
            totalBalanceCents: current.summary.totalBalanceCents + balanceDelta,
          },
          pools: current.pools.map((pool) =>
            pool.type === "flexible"
              ? { ...pool, balanceCents: data.balances.moneyAvailableCents }
              : pool,
          ),
        };
      });
      push({
        xp: 0,
        gold: -data.reward.costGold,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: `${data.reward.emoji} ${data.reward.name}`,
      });
      qc.invalidateQueries({ queryKey: qk.rewards });
      qc.invalidateQueries({ queryKey: qk.inventory });
      qc.invalidateQueries({ queryKey: qk.user });
      invalidateWallet(qc);
      invalidateDashboard(qc);
    },
  });
}

export function usePullGacha() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ count }: { count: 1 | 10 }) =>
      api<GachaPullResult>("/api/gacha/pull", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        json: { count },
      }),
    onSuccess: (data) => {
      qc.setQueryData<GachaState>(qk.gacha, (current) =>
        current
          ? {
              ...current,
              gold: data.goldRemaining,
              pullsSinceRare: data.pullsSinceRare,
              pullsSinceEpic: data.pullsSinceEpic,
              totalPulls: data.totalPulls,
            }
          : current,
      );
      qc.setQueryData<UserSnapshot>(qk.user, (current) =>
        current
          ? {
              ...current,
              currency: { ...current.currency, gold: data.goldRemaining },
            }
          : current,
      );
      qc.invalidateQueries({ queryKey: qk.gacha });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.rewards });
      qc.invalidateQueries({ queryKey: qk.inventory });
      invalidateDashboard(qc);
    },
  });
}

export const useBattlePass = () =>
  useQuery({
    queryKey: qk.battlepass,
    queryFn: () => api<BPSnapshot>("/api/battlepass"),
    staleTime: 5_000,
  });

export function useClaimBPLevel() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (level: number) =>
      api<{ ok: true; reward: BPLevelReward; claimed: number[] }>(
        "/api/battlepass/claim",
        { method: "POST", json: { level } }
      ),
    onSuccess: (data) => {
      push({
        xp: 0,
        gold: data.reward.gold,
        gems: data.reward.gems,
        fate: data.reward.fate,
        areaKey: null,
        label: `🏆 BP Lv.${data.reward.level}`,
      });
      qc.invalidateQueries({ queryKey: qk.battlepass });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.inventory });
      invalidateDashboard(qc);
    },
  });
}

export function useBuyFreeze() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: () => api<{ stash: { count: number } }>("/api/freeze", { method: "POST" }),
    onSuccess: () => {
      push({ xp: 0, gold: -50, gems: 0, fate: 0, areaKey: null, label: "🧊 Streak Freeze ×1" });
      qc.invalidateQueries({ queryKey: qk.freeze });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.inventory });
      invalidateDashboard(qc);
    },
  });
}

export function useCreateReview() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ reward: RewardResult }>("/api/review", { method: "POST", json: body }),
    onSuccess: (data) => {
      push({
        xp: data.reward.xpGranted,
        gold: data.reward.goldGranted,
        gems: 0,
        fate: data.reward.fateGranted ?? 0,
        areaKey: null,
        label: "Daily Review 📝",
      });
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: qk.user });
      invalidateDashboard(qc);
    },
  });
}

// ---------- Phase 4: Principles + Decisions ----------

export const usePrinciples = (archived = false) =>
  useQuery({
    queryKey: qk.principles(archived),
    queryFn: () => api<PrincipleDTO[]>(`/api/principles${archived ? "?archived=1" : ""}`),
  });

export const useDecisions = (status?: string) =>
  useQuery({
    queryKey: qk.decisions(status),
    queryFn: () => api<DecisionDTO[]>(`/api/decisions${status ? `?status=${status}` : ""}`),
  });

export function useCreatePrinciple() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ principle: PrincipleDTO; reward: RewardResult }>("/api/principles", {
        method: "POST",
        json: body,
      }),
    onSuccess: (data) => {
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: 0,
          fate: 0,
          areaKey: null,
          label: "📜 Principle",
        });
      }
      qc.invalidateQueries({ queryKey: ["principles"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.achievements });
      invalidateDashboard(qc);
    },
  });
}

export function useUpdatePrinciple() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/api/principles/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["principles"] }),
  });
}

export function useDeletePrinciple() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/principles/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["principles"] }),
  });
}

export function useCreateDecision() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ decision: DecisionDTO; reward: RewardResult }>("/api/decisions", {
        method: "POST",
        json: body,
      }),
    onSuccess: (data) => {
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: 0,
          fate: 0,
          areaKey: data.reward.areaKey,
          label: "🧭 Decision logged",
        });
      }
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.achievements });
      qc.invalidateQueries({ queryKey: ["principles"] });
      invalidateDashboard(qc);
    },
  });
}

export function useUpdateDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/api/decisions/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["principles"] });
    },
  });
}

export function useDeleteDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/decisions/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["decisions"] }),
  });
}

export function useReviewDecision() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<{ decision: DecisionDTO; reward: RewardResult }>(
        `/api/decisions/${id}/review`,
        { method: "POST", json: body }
      ),
    onSuccess: (data) => {
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: data.reward.gemsGranted ?? 0,
          fate: data.reward.fateGranted ?? 0,
          areaKey: null,
          label: "🔍 Decision reviewed",
        });
      }
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.achievements });
      qc.invalidateQueries({ queryKey: qk.titles });
      invalidateDashboard(qc);
    },
  });
}

// ---------- Phase 3 收尾: Titles ----------

export const useTitles = () =>
  useQuery({
    queryKey: qk.titles,
    queryFn: () => api<TitlesSnapshot>("/api/titles"),
  });

export type ResinSnapshot = {
  current: number;
  max: number;
  isFull: boolean;
  msToNextRegen: number | null;
  msToFull: number | null;
  updatedAt: string;
  costs: { decisionCoach: number; weeklyCoach: number; monthlyReview: number; quarterlyReview: number };
};

export const useResin = () =>
  useQuery({
    queryKey: qk.resin,
    queryFn: () => api<ResinSnapshot>("/api/resin"),
    // Refetch every minute to keep the meter alive
    refetchInterval: 60_000,
  });

export type NoteFilters = {
  kind?: string;
  tag?: string;
  areaId?: string;
  projectId?: string;
  goalId?: string;
  q?: string;
  archived?: "1" | "0";
};

export type NotesTreeResponse = {
  nodes: NoteTreeNodeDTO[];
  forest: NoteTreeNodeDTO[] | null;
};

function invalidateNotes(qc: ReturnType<typeof useQueryClient>, noteId?: string) {
  qc.invalidateQueries({ queryKey: ["notes"] });
  if (noteId) qc.invalidateQueries({ queryKey: qk.note(noteId) });
}

export const useNotes = (filters: NoteFilters = {}) =>
  useQuery({
    queryKey: qk.notes(filters),
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== "") params.set(k, v);
      }
      const qs = params.toString();
      return api<NoteDTO[]>(`/api/notes${qs ? `?${qs}` : ""}`);
    },
  });

export const useNotesTree = (archived: "1" | "0" = "0") =>
  useQuery({
    queryKey: qk.notesTree(archived),
    queryFn: () => {
      const params = new URLSearchParams();
      if (archived === "1") params.set("archived", "1");
      const qs = params.toString();
      return api<NotesTreeResponse>(`/api/notes/tree${qs ? `?${qs}` : ""}`);
    },
  });

export const noteQueryOptions = (id: string) => ({
  queryKey: qk.note(id),
  queryFn: () => api<NoteDTO>(`/api/notes/${encodeURIComponent(id)}`),
});

export const useNote = (id: string | null | undefined) =>
  useQuery({ ...noteQueryOptions(id ?? ""), enabled: Boolean(id) });

export const useNotesTrash = (options: QueryOptions = {}) =>
  useQuery({
    queryKey: qk.notesTrash,
    enabled: options.enabled,
    queryFn: () => api<NoteDTO[]>("/api/notes/trash"),
  });

export function useCreateNote() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ note: NoteDTO; reward: RewardResult }>("/api/notes", {
        method: "POST",
        json: body,
      }),
    onSuccess: (data) => {
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: 0,
          fate: 0,
          areaKey: data.reward.areaKey,
          label: "📓 Note",
        });
      }
      invalidateNotes(qc, data.note.id);
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.achievements });
      invalidateDashboard(qc);
    },
  });
}

export function useUpdateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<NoteDTO>(`/api/notes/${id}`, { method: "PATCH", json: body }),
    onSuccess: (data) => invalidateNotes(qc, data.id),
  });
}

export function useMoveNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      parentId,
      position,
    }: {
      id: string;
      parentId: string | null;
      position: number;
    }) =>
      api<NoteDTO>(`/api/notes/${id}/move`, {
        method: "POST",
        json: { parentId, position },
      }),
    onSuccess: (data) => invalidateNotes(qc, data.id),
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true; deletedIds: string[]; deletedSubtreeSize: number }>(`/api/notes/${id}`, {
        method: "DELETE",
      }),
    onSuccess: (data) => {
      for (const id of data.deletedIds) qc.removeQueries({ queryKey: qk.note(id) });
      invalidateNotes(qc);
      invalidateDashboard(qc);
    },
  });
}

export function useRestoreNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ note: NoteDTO; restoredIds: string[] }>(`/api/notes/${id}/restore`, {
        method: "POST",
      }),
    onSuccess: (data) => {
      qc.setQueryData(qk.note(data.note.id), data.note);
      invalidateNotes(qc);
      invalidateDashboard(qc);
    },
  });
}

export function usePermanentlyDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true; deletedIds: string[]; deletedSubtreeSize: number }>(
        `/api/notes/${id}?permanent=1`,
        { method: "DELETE" },
      ),
    onSuccess: (data) => {
      for (const id of data.deletedIds) qc.removeQueries({ queryKey: qk.note(id) });
      invalidateNotes(qc);
    },
  });
}

// ---------- Phase 3 收尾: Events ----------

export const useEvents = () =>
  useQuery({
    queryKey: qk.events,
    queryFn: () => api<EventSnapshotDTO[]>("/api/events"),
    refetchInterval: 60_000,
  });

export function useCreateCustomEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ id: string }>("/api/events/custom", { method: "POST", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.events }),
  });
}

export function useDeleteCustomEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/events/custom/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.events }),
  });
}

export function useClaimEventMission() {
  const qc = useQueryClient();
  const push = useRewardsStore((s) => s.push);
  return useMutation({
    mutationFn: ({ eventId, missionKey }: { eventId: string; missionKey: string }) =>
      api<{
        ok: true;
        reward: RewardResult;
        event: EventSnapshotDTO | null;
        unlockedEquipmentKey: string | null;
      }>(`/api/events/${eventId}/claim`, {
        method: "POST",
        json: { missionKey },
      }),
    onSuccess: (data) => {
      if (data.reward) {
        push({
          xp: data.reward.xpGranted,
          gold: data.reward.goldGranted,
          gems: data.reward.gemsGranted ?? 0,
          fate: data.reward.fateGranted ?? 0,
          areaKey: null,
          label: data.unlockedEquipmentKey
            ? "🎉 活动奖励 + 解锁相框"
            : "🎉 活动奖励",
        });
      }
      qc.invalidateQueries({ queryKey: qk.events });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.equipment });
      qc.invalidateQueries({ queryKey: qk.achievements });
      qc.invalidateQueries({ queryKey: qk.inventory });
      invalidateDashboard(qc);
    },
  });
}

// ---------- Equipment ----------

export const useEquipment = () =>
  useQuery({
    queryKey: qk.equipment,
    queryFn: () => api<EquipmentSnapshotDTO>("/api/equipment"),
  });

export function useEquipFrame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string | null) =>
      api<{ ok: true; equippedKey: string | null }>("/api/equipment/equip", {
        method: "POST",
        json: { key },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.equipment });
      qc.invalidateQueries({ queryKey: qk.inventory });
      qc.invalidateQueries({ queryKey: qk.user });
      invalidateDashboard(qc);
    },
  });
}

export function useEquipTitle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string | null) =>
      api<{ ok: true; equippedKey: string | null }>("/api/titles/equip", {
        method: "POST",
        json: { key },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.titles });
      qc.invalidateQueries({ queryKey: qk.inventory });
      qc.invalidateQueries({ queryKey: qk.user });
      invalidateDashboard(qc);
    },
  });
}

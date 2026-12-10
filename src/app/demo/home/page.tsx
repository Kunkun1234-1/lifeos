"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DashboardDataProvider } from "@/components/dashboard-data";
import {
  HomeDataProvider,
  useHomeData,
} from "@/components/homestead/home-data-context";
import { HomeExperience } from "@/components/homestead/home-experience";
import { LifeGameDashboard } from "@/components/life-game-dashboard";
import { qk, type ResinSnapshot } from "@/hooks/queries";
import { todayYMD } from "@/lib/date";
import type {
  CommissionsTodayDTO,
  DashboardSnapshotDTO,
  UserSnapshot,
} from "@/lib/types";
import { useHome3DStore } from "@/stores/home-3d";

const DEMO_QUERY_KEYS = [
  qk.user,
  qk.resin,
  qk.goals,
  qk.achievements,
  qk.dashboard,
  qk.tasks("TODO"),
  qk.tasks("DONE"),
  qk.routines,
  qk.commissions,
] as const;

function DemoHomeViewport() {
  const qc = useQueryClient();
  const viewMode = useHome3DStore((s) => s.viewMode);
  const hydrateViewMode = useHome3DStore((s) => s.hydrateViewMode);
  const {
    user,
    resin,
    gold,
    tasksTodo,
    tasksDone,
    goals,
    routines,
    assets,
    achievements,
  } = useHomeData();

  const [cacheReady, setCacheReady] = useState(false);

  useEffect(() => {
    hydrateViewMode();
  }, [hydrateViewMode]);

  useEffect(() => {
    const store = useHome3DStore.getState();
    if (store.lightingPreview === "auto") {
      store.setLightingPreview("sunset");
    }
    return () => {
      useHome3DStore.getState().setLightingPreview("auto");
    };
  }, []);

  const userSnapshot = useMemo<UserSnapshot>(
    () => ({
      id: user.id,
      name: user.name,
      email: null,
      class: user.class,
      timezone: "Asia/Shanghai",
      visionStatement: user.visionStatement,
      coreValues: ["长期主义", "专注深耕", "健康规律"],
      identityStatements: ["每天稳步推进重要目标的建造者"],
      avatarUrl: user.avatarUrl,
      gender: null,
      birthday: null,
      region: null,
      motto: user.motto,
      onboardedAt: "2026-10-01T00:00:00.000Z",
      createdAt: "2026-10-01T00:00:00.000Z",
      totalXp: user.totalXp,
      xpByArea: user.xpByArea,
      level: user.level,
      xpIntoLevel: user.xpIntoLevel,
      xpForNext: user.xpForNext,
      levelProgress: user.levelProgress,
      currency: { gold, gems: 12, fate: 4 },
      equippedTitle: null,
      equippedFrame: null,
      preferences: {},
    }),
    [gold, user],
  );

  const resinSnapshot = useMemo<ResinSnapshot>(
    () => ({
      current: resin.current,
      max: resin.max,
      isFull: resin.isFull,
      msToNextRegen: null,
      msToFull: null,
      updatedAt: "2026-11-16T08:30:00.000Z",
      costs: {
        decisionCoach: 40,
        weeklyCoach: 40,
        monthlyReview: 60,
        quarterlyReview: 80,
      },
    }),
    [resin],
  );

  const commissionsSnapshot = useMemo<CommissionsTodayDTO>(() => {
    const items = routines.slice(0, 4).map((routine) => ({
      id: `demo-comm-${routine.id}`,
      sourceType: "routine" as const,
      sourceId: routine.id,
      title: routine.title,
      notes: null,
      done: routine.completedToday,
      xp: routine.xpReward,
      gold: routine.goldReward,
      areaId: routine.areaId,
      areaKey: null,
    }));
    const completedCount = items.filter((item) => item.done).length;
    return {
      id: "demo-commissions-today",
      date: todayYMD(),
      items,
      completedCount,
      bonusClaimed: items.length > 0 && completedCount === items.length,
    };
  }, [routines]);

  const dashboardSnapshot = useMemo<DashboardSnapshotDTO>(
    () => ({
      user: userSnapshot,
      areas: [],
      routines,
      commissions: commissionsSnapshot,
      tasksTodo,
      tasksDone,
      assets: {
        summary: assets?.summary ?? {
          totalBalanceCents: 4983000,
          monthIncomeCents: 650000,
          monthExpenseCents: 16700,
          monthRefundCents: 0,
          monthNetCents: 633300,
          monthEssentialExpenseCents: 3800,
          monthOptionalExpenseCents: 12900,
        },
        currency: { gold, gems: 12, fate: 4 },
        poolCount: assets?.pools.length ?? 3,
      },
    }),
    [
      assets?.pools.length,
      assets?.summary,
      commissionsSnapshot,
      gold,
      routines,
      tasksDone,
      tasksTodo,
      userSnapshot,
    ],
  );

  // Seed TanStack Query cache & disable network fetches for demo keys before 2D renders
  useEffect(() => {
    for (const key of DEMO_QUERY_KEYS) {
      qc.setQueryDefaults(key, {
        enabled: false,
        staleTime: Infinity,
      });
    }
    qc.setQueryData(qk.user, userSnapshot);
    qc.setQueryData(qk.resin, resinSnapshot);
    qc.setQueryData(qk.goals, goals);
    qc.setQueryData(qk.achievements, achievements);
    qc.setQueryData(qk.dashboard, dashboardSnapshot);
    qc.setQueryData(qk.tasks("TODO"), tasksTodo);
    qc.setQueryData(qk.tasks("DONE"), tasksDone);
    qc.setQueryData(qk.routines, routines);
    qc.setQueryData(qk.commissions, commissionsSnapshot);
    setCacheReady(true);
  }, [
    achievements,
    commissionsSnapshot,
    dashboardSnapshot,
    goals,
    qc,
    resinSnapshot,
    routines,
    tasksDone,
    tasksTodo,
    userSnapshot,
  ]);

  // Restore default query behavior when leaving /demo/home
  useEffect(() => {
    return () => {
      for (const key of DEMO_QUERY_KEYS) {
        qc.setQueryDefaults(key, {
          enabled: true,
          staleTime: 2 * 60 * 1000,
        });
        qc.removeQueries({ queryKey: key, exact: true });
      }
    };
  }, [qc]);

  if (viewMode === "2d") {
    if (!cacheReady) return null;
    return (
      <DashboardDataProvider active data={dashboardSnapshot}>
        <LifeGameDashboard />
      </DashboardDataProvider>
    );
  }

  return <HomeExperience />;
}

export default function DemoHomePage() {
  return (
    <HomeDataProvider mode="demo">
      <DemoHomeViewport />
    </HomeDataProvider>
  );
}

"use client";

import { useEffect } from "react";
import { DashboardDataProvider } from "@/components/dashboard-data";
import { HomeDataProvider } from "@/components/homestead/home-data-context";
import { HomeExperience } from "@/components/homestead/home-experience";
import { LifeGameDashboard } from "@/components/life-game-dashboard";
import { useDashboard } from "@/hooks/queries";
import { useHome3DStore } from "@/stores/home-3d";

function Dashboard2DView() {
  const dashboard = useDashboard();

  return (
    <DashboardDataProvider
      active={!dashboard.isError}
      data={dashboard.data}
    >
      <LifeGameDashboard />
    </DashboardDataProvider>
  );
}

export default function DashboardPage() {
  const viewMode = useHome3DStore((s) => s.viewMode);
  const hydrateViewMode = useHome3DStore((s) => s.hydrateViewMode);

  useEffect(() => {
    hydrateViewMode();
  }, [hydrateViewMode]);

  if (viewMode === "2d") {
    return <Dashboard2DView />;
  }

  return (
    <HomeDataProvider mode="live">
      <HomeExperience />
    </HomeDataProvider>
  );
}

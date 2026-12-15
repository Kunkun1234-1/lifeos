"use client";

import dynamic from "next/dynamic";
import { useCallback } from "react";
import { preload } from "react-dom";
import type { HomePlacementDTO } from "@lifeos/contracts";
import { BuildShopPanel } from "@/components/homestead/build-shop-panel";
import { useHomeData } from "@/components/homestead/home-data-context";
import { HomeHud } from "@/components/homestead/home-hud";
import {
  PixelButton,
  PixelPanel,
} from "@/components/homestead/pixel-ui";
import { ZoneDrawers } from "@/components/homestead/zone-drawers";
import { useHome3DStore } from "@/stores/home-3d";
import { useThemeStore } from "@/stores/theme";
import { SKY_HOME_MODELS } from "./sky/model-urls";

const SkyHome = dynamic(() => import("./sky/game-home"), {
  ssr: false,
  loading: () => <HomeCanvasLoading />,
});

const DynamicHome2DCanvas = dynamic(() => import("./home-2d-canvas"), {
  ssr: false,
  loading: () => <HomeCanvasLoading />,
});

function HomeCanvasLoading() {
  const setViewMode = useHome3DStore((s) => s.setViewMode);
  const hasWallpaper = useThemeStore(
    (s) => s.hydrated && s.config.wallpaper.kind !== "none" && !!s.config.wallpaper.src,
  );
  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-[#3d2817] ${
        hasWallpaper ? "bg-transparent" : "bg-gradient-to-b from-[#7cc0f0] via-[#b5ddf8] to-[#e9f5fd]"
      }`}
    >
      <PixelPanel variant="wood" className="flex max-w-xs flex-col items-center gap-3.5 px-7 py-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ffe28a] to-[#f4b740] text-2xl shadow-[0_6px_16px_-4px_rgba(232,163,36,0.5)]">
          🏡
        </div>
        <div>
          <p className="text-base font-bold tracking-tight text-[#3a2515]">
            正在布置浮岛家园…
          </p>
          <p className="mt-1 text-xs text-[#7d6249]">
            正在准备庭院、小屋和柯基伙伴
          </p>
        </div>
        <PixelButton
          variant="gold"
          onClick={() => setViewMode("2d")}
          className="mt-1 rounded-full px-4 py-1.5 text-xs"
        >
          先看数据看板
        </PixelButton>
      </PixelPanel>
    </div>
  );
}

export function HomeExperience() {
  const sky = useHome3DStore(s => s.homeStyle === "sky");
  if (sky && typeof window !== "undefined") {
    // Start model downloads in parallel with the 3D runtime chunk, not after it.
    preload(SKY_HOME_MODELS.studio, { as: "fetch", crossOrigin: "anonymous" });
    preload(SKY_HOME_MODELS.island, { as: "fetch", crossOrigin: "anonymous" });
  }
  const { placements, updatePlacements, isDemo } = useHomeData();
  const setPlacementFeedback = useHome3DStore((s) => s.setPlacementFeedback);
  const hasWallpaper = useThemeStore(
    (s) => s.hydrated && s.config.wallpaper.kind !== "none" && !!s.config.wallpaper.src,
  );

  const handleUpdatePlacements = useCallback(
    async (nextPlacements: HomePlacementDTO[]) => {
      const res = await updatePlacements(nextPlacements);
      if (!res.ok && res.error) {
        setPlacementFeedback(res.error);
      }
    },
    [setPlacementFeedback, updatePlacements],
  );

  return (
    <div
      data-testid="home-3d-experience"
      style={{
        fontFamily:
          '"SF Pro Rounded", "PingFang SC", "Hiragino Sans GB", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
      className={`relative flex h-dvh w-full flex-col overflow-hidden antialiased ${
        hasWallpaper ? "bg-transparent" : "bg-[#7ebcf0]"
      }`}
    >
      <style>{`
        [data-testid="home-3d-experience"] ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        [data-testid="home-3d-experience"] ::-webkit-scrollbar-track {
          background: rgba(212, 190, 158, 0.25);
          border-radius: 999px;
        }
        [data-testid="home-3d-experience"] ::-webkit-scrollbar-thumb {
          background: rgba(154, 118, 82, 0.45);
          border-radius: 999px;
        }
        [data-testid="home-3d-experience"] ::-webkit-scrollbar-thumb:hover {
          background: rgba(132, 96, 62, 0.65);
        }
      `}</style>
      <div className="relative min-h-0 flex-1">
        {sky ? <SkyHome /> : (
          <>
            <DynamicHome2DCanvas
              placements={placements}
              onUpdatePlacements={handleUpdatePlacements}
              isDemo={isDemo}
            />
            <HomeHud />
            <ZoneDrawers />
          </>
        )}
      </div>
      {!sky && <BuildShopPanel />}
    </div>
  );
}

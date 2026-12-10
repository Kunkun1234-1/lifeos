"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Hammer,
  Package,
  RotateCw,
  Save,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import type { HomeRotation, HomeSurfaceType } from "@lifeos/contracts";
import {
  getHomeItemDef,
  HOME_ITEM_CATALOG,
  validatePlacementCandidate,
} from "@lifeos/domain";
import { useHomeData } from "@/components/homestead/home-data-context";
import {
  PIXEL_ASCII_FONT_STYLE,
  PixelButton,
  PixelPanel,
} from "@/components/homestead/pixel-ui";
import { ITEM_KEY_TO_SPRITE } from "@/components/homestead/sprite-catalog";
import { useHome3DStore } from "@/stores/home-3d";

type BuildTab = "inventory" | "shop";
type SurfaceFilter = "all" | HomeSurfaceType;

const SURFACE_BADGES: Record<
  HomeSurfaceType,
  { label: string; className: string }
> = {
  floor: {
    label: "地面",
    className: "bg-[#e3f5e6] text-[#216630]",
  },
  surface: {
    label: "桌面",
    className: "bg-[#e1f1fd] text-[#1f6294]",
  },
  wall: {
    label: "墙面",
    className: "bg-[#f1e6fd] text-[#643999]",
  },
};

const FILTER_TABS: ReadonlyArray<{ id: SurfaceFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "floor", label: "地面" },
  { id: "surface", label: "桌面" },
  { id: "wall", label: "墙面" },
];

function getFurnitureThumbUrl(itemKey: string): string | null {
  const spriteId = ITEM_KEY_TO_SPRITE[itemKey];
  if (!spriteId) return null;
  if (spriteId === "observation-pavilion") {
    return `/models/art2d/obj-${spriteId}.webp`;
  }
  return `/models/art2d/furn-${spriteId}.webp`;
}

export function BuildShopPanel() {
  const {
    homeItems,
    placements,
    gold,
    pendingOps,
    updatePlacements,
    buyHomeItem,
  } = useHomeData();

  const buildMode = useHome3DStore((s) => s.buildMode);
  const floor = useHome3DStore((s) => s.buildFloor);
  const setFloor = useHome3DStore((s) => s.setBuildFloor);
  const [collapsed, setCollapsed] = useState(false);
  const setBuildMode = useHome3DStore((s) => s.setBuildMode);
  const selectedPlacementId = useHome3DStore((s) => s.selectedPlacementId);
  const selectPlacement = useHome3DStore((s) => s.selectPlacement);
  const placingItemKey = useHome3DStore((s) => s.placingItemKey);
  const startPlacingItem = useHome3DStore((s) => s.startPlacingItem);
  const rotatePreview90 = useHome3DStore((s) => s.rotatePreview90);
  const placementFeedback = useHome3DStore((s) => s.placementFeedback);
  const setPlacementFeedback = useHome3DStore((s) => s.setPlacementFeedback);

  const [tab, setTab] = useState<BuildTab>("inventory");
  const [surfaceFilter, setSurfaceFilter] = useState<SurfaceFilter>("all");
  const [statusBanner, setStatusBanner] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [lastBoughtKey, setLastBoughtKey] = useState<string | null>(null);

  useEffect(() => {
    const onOpenShop = () => setTab("shop");
    window.addEventListener("home3d:open-shop", onOpenShop);
    return () => window.removeEventListener("home3d:open-shop", onOpenShop);
  }, []);

  useEffect(() => {
    if (!buildMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (placingItemKey) {
        startPlacingItem(null);
        return;
      }
      if (selectedPlacementId) {
        selectPlacement(null);
        return;
      }
      setBuildMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    buildMode,
    placingItemKey,
    selectPlacement,
    selectedPlacementId,
    setBuildMode,
    startPlacingItem,
  ]);

  const selectedPlacement = useMemo(
    () =>
      placements.find((p) => p.instanceId === selectedPlacementId) ?? null,
    [placements, selectedPlacementId],
  );
  const selectedDef = selectedPlacement
    ? getHomeItemDef(selectedPlacement.itemKey)
    : undefined;
  const placingDef = placingItemKey
    ? getHomeItemDef(placingItemKey)
    : undefined;

  const ownedCountMap = useMemo(() => {
    const map = new Map<string, { quantity: number; placedCount: number }>();
    for (const item of homeItems) {
      map.set(item.itemKey, {
        quantity: item.quantity,
        placedCount: item.placedCount,
      });
    }
    return map;
  }, [homeItems]);

  const filteredInventory = useMemo(() => {
    return homeItems
      .flatMap((item) => {
        const def = getHomeItemDef(item.itemKey);
        if (!def || item.quantity <= 0) return [];
        if (surfaceFilter !== "all" && def.surfaceType !== surfaceFilter) {
          return [];
        }
        return [{ owned: item, def }];
      })
      .sort((a, b) => {
        if (a.def.isCoreFurniture !== b.def.isCoreFurniture) {
          return a.def.isCoreFurniture ? 1 : -1;
        }
        const remA = a.owned.quantity - a.owned.placedCount;
        const remB = b.owned.quantity - b.owned.placedCount;
        if (remA > 0 !== remB > 0) return remA > 0 ? -1 : 1;
        return a.def.name.localeCompare(b.def.name, "zh-CN");
      });
  }, [homeItems, surfaceFilter]);

  const shopItems = useMemo(() => {
    return HOME_ITEM_CATALOG.filter(
      (def) =>
        def.priceGold > 0 &&
        (surfaceFilter === "all" || def.surfaceType === surfaceFilter),
    );
  }, [surfaceFilter]);

  if (!buildMode) return null;

  const handleRotateSelected = async () => {
    if (!selectedPlacement) return;
    const nextRotation = ((selectedPlacement.rotation + 90) %
      360) as HomeRotation;
    const candidate = { ...selectedPlacement, rotation: nextRotation };
    const check = validatePlacementCandidate(
      candidate,
      placements,
      selectedPlacement.instanceId,
    );
    if (!check.valid) {
      const msg = check.reason ?? "旋转后与其他家具或门道冲突";
      setPlacementFeedback(msg);
      setStatusBanner({ type: "error", text: msg });
      return;
    }
    const nextPlacements = placements.map((p) =>
      p.instanceId === selectedPlacement.instanceId ? candidate : p,
    );
    const res = await updatePlacements(nextPlacements);
    if (!res.ok) {
      setStatusBanner({
        type: "error",
        text: res.error ?? "旋转保存失败",
      });
      return;
    }
    setPlacementFeedback(null);
    setStatusBanner({
      type: "ok",
      text: `已旋转至 ${nextRotation}°`,
    });
  };

  const handleStowSelected = async () => {
    if (!selectedPlacement || selectedPlacement.isCoreFurniture) return;
    const nextPlacements = placements.filter(
      (p) =>
        p.instanceId !== selectedPlacement.instanceId &&
        p.parentInstanceId !== selectedPlacement.instanceId,
    );
    const res = await updatePlacements(nextPlacements);
    if (!res.ok) {
      setStatusBanner({
        type: "error",
        text: res.error ?? "收起失败",
      });
      return;
    }
    selectPlacement(null);
    setPlacementFeedback(null);
    setStatusBanner({
      type: "ok",
      text: `已将「${selectedDef?.name ?? selectedPlacement.itemKey}」放回仓库`,
    });
  };

  const handleBuyItem = async (itemKey: string) => {
    setStatusBanner(null);
    const res = await buyHomeItem(itemKey, 1);
    if (!res.ok) {
      setStatusBanner({
        type: "error",
        text: res.error ?? "购买失败",
      });
      return;
    }
    const def = getHomeItemDef(itemKey);
    setLastBoughtKey(itemKey);
    setStatusBanner({
      type: "ok",
      text: `已解锁「${def?.name ?? itemKey}」，可立即摆放到房间！`,
    });
  };

  const handleSaveLayout = async () => {
    const res = await updatePlacements(placements);
    if (!res.ok) {
      setStatusBanner({
        type: "error",
        text: res.error ?? "布局保存失败",
      });
      return;
    }
    setStatusBanner({
      type: "ok",
      text: "当前房间布局已保存",
    });
  };

  const expanded = !collapsed && floor === "ground";
  const items =
    tab === "shop" ? shopItems : filteredInventory.map((entry) => entry.def);

  return (
    <aside
      data-testid="build-shop-panel"
      aria-label="家具布置"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)",
        paddingLeft: "calc(env(safe-area-inset-left, 0px) + 10px)",
        paddingRight: "calc(env(safe-area-inset-right, 0px) + 10px)",
      }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 pt-2 sm:p-4"
    >
      <PixelPanel
        variant="wood"
        className="pointer-events-auto mx-auto flex max-h-[46dvh] max-w-[1280px] flex-col overflow-hidden"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-[#ffe28a] to-[#f4b740] text-[#452605] shadow-inner">
              <Hammer className="h-4 w-4" />
            </span>
            <h2 className="hidden text-sm font-bold tracking-tight text-[#3a2617] sm:block">
              家园装修
            </h2>
            <div className="flex items-center rounded-full bg-[#f2e4cc] p-0.5">
              {(["ground", "loft"] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={floor === level}
                  onClick={() => {
                    setFloor(level);
                    setStatusBanner(null);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    floor === level
                      ? "bg-white text-[#3a2617] shadow-sm"
                      : "text-[#7a5d42] hover:text-[#3a2617]"
                  }`}
                >
                  {level === "ground" ? "一楼布置" : "阁楼预览"}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {floor === "ground" && (
              <PixelButton
                variant="wood"
                className="gap-1 rounded-full px-3 py-1 text-xs"
                onClick={() => setCollapsed(!collapsed)}
              >
                {collapsed ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>展开家具栏</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>收起</span>
                  </>
                )}
              </PixelButton>
            )}
            <PixelButton
              testId="build-finish"
              variant="green"
              className="gap-1 rounded-full px-3.5 py-1 text-xs"
              onClick={() => setBuildMode(false)}
            >
              <Check className="h-3.5 w-3.5" />
              <span>完成装修</span>
            </PixelButton>
          </div>
        </div>

        {/* Filter & Warehouse / Shop Tabs */}
        {expanded && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#efe2cc] bg-[#fcf6ea]/70 px-4 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="build-tab-inventory"
                  onClick={() => setTab("inventory")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    tab === "inventory"
                      ? "bg-[#4eb962] text-white shadow-sm"
                      : "bg-[#f3e5cf] text-[#5e442c] hover:bg-[#ead8bc]"
                  }`}
                >
                  <Package className="h-3.5 w-3.5" />
                  <span>家具仓库</span>
                </button>
                <button
                  type="button"
                  data-testid="build-tab-shop"
                  onClick={() => setTab("shop")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    tab === "shop"
                      ? "bg-[#f6bd41] text-[#452605] shadow-sm"
                      : "bg-[#f3e5cf] text-[#5e442c] hover:bg-[#ead8bc]"
                  }`}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>金币商店</span>
                </button>

                <span className="mx-1 h-4 w-px bg-[#e3d3b8]" />

                {FILTER_TABS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={surfaceFilter === f.id}
                    onClick={() => setSurfaceFilter(f.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      surfaceFilter === f.id
                        ? "bg-white text-[#3a2617] shadow-sm ring-1 ring-[#e2d0b4]"
                        : "text-[#7a5d42] hover:bg-[#f2e4cc]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 rounded-full bg-[#fff3d1] px-3 py-1 text-xs font-bold text-[#7d4e0e]">
                <Coins className="h-3.5 w-3.5 text-[#e5a21d]" />
                <span style={PIXEL_ASCII_FONT_STYLE}>
                  {gold.toLocaleString()} 金币
                </span>
              </div>
            </div>

            {/* Horizontal Furniture Cards with real 2D painted sprites */}
            <div
              className="flex shrink-0 gap-2.5 overflow-x-auto px-4 py-3"
              aria-label={tab === "shop" ? "可购买家具" : "可布置家具"}
            >
              {items.map((def) => {
                const owned = ownedCountMap.get(def.itemKey);
                const remaining =
                  (owned?.quantity ?? 0) - (owned?.placedCount ?? 0);
                const instances = placements.filter(
                  (p) => p.itemKey === def.itemKey,
                );
                const picked = instances.findIndex(
                  (p) => p.instanceId === selectedPlacementId,
                );
                const selectNext = () =>
                  selectPlacement(
                    instances[(picked + 1) % instances.length].instanceId,
                  );
                const thumbUrl = getFurnitureThumbUrl(def.itemKey);
                const activeCard =
                  picked >= 0 || placingItemKey === def.itemKey;

                return (
                  <div
                    key={def.itemKey}
                    data-testid={
                      tab === "shop" ? `shop-item-${def.itemKey}` : undefined
                    }
                    className={`flex w-52 shrink-0 items-center gap-2.5 rounded-2xl border p-2.5 transition-all ${
                      activeCard
                        ? "border-[#4eb962] bg-[#f4fbf5] shadow-[0_6px_18px_-6px_rgba(78,185,98,0.35)] ring-2 ring-[#4eb962]/25"
                        : "border-[#ebdac0] bg-white hover:border-[#d7bfa0] hover:shadow-[0_6px_16px_-6px_rgba(88,58,28,0.16)]"
                    }`}
                  >
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-[#faf2e4] to-[#f2e4cc] p-1.5">
                      {thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbUrl}
                          alt={def.name}
                          className="max-h-full max-w-full object-contain drop-shadow-[0_2px_4px_rgba(61,40,23,0.18)]"
                          loading="lazy"
                        />
                      ) : (
                        <Package className="h-6 w-6 text-[#b5946d]" />
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                      <div>
                        <p className="truncate text-xs font-bold text-[#3a2617]">
                          {def.name}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${SURFACE_BADGES[def.surfaceType].className}`}
                          >
                            {SURFACE_BADGES[def.surfaceType].label}
                          </span>
                          {tab === "shop" && (
                            <span className="text-[11px] font-bold text-[#b87314]">
                              {def.priceGold} 金币
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {tab === "shop" &&
                        !(lastBoughtKey === def.itemKey && remaining > 0) ? (
                          <PixelButton
                            testId={`shop-buy-${def.itemKey}`}
                            disabled={gold < def.priceGold || pendingOps.shop}
                            variant="gold"
                            className="w-full rounded-lg px-2 py-1 text-[11px]"
                            onClick={() => void handleBuyItem(def.itemKey)}
                          >
                            购买
                          </PixelButton>
                        ) : (
                          <>
                            {remaining > 0 && (
                              <PixelButton
                                testId={
                                  tab === "shop"
                                    ? `shop-place-bought-${def.itemKey}`
                                    : `build-place-${def.itemKey}`
                                }
                                variant="green"
                                className="flex-1 rounded-lg px-2 py-1 text-[11px]"
                                onClick={() => {
                                  setTab("inventory");
                                  startPlacingItem(def.itemKey);
                                }}
                              >
                                放置 ×{remaining}
                              </PixelButton>
                            )}
                            {instances.length > 0 && (
                              <PixelButton
                                variant="wood"
                                className="flex-1 rounded-lg px-2 py-1 text-[11px]"
                                onClick={selectNext}
                              >
                                {picked >= 0 && instances.length > 1
                                  ? `切换 ${picked + 1}/${instances.length}`
                                  : "选中"}
                              </PixelButton>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {!items.length && (
                <p className="py-4 text-xs text-[#8a6d50]">当前分类暂无家具</p>
              )}
            </div>
          </>
        )}

        {/* Selected / Placing Action Bar */}
        {floor === "ground" && ((selectedPlacement && selectedDef) || placingDef) && (
          <div
            data-testid={
              placingDef ? "build-placing-banner" : "build-selected-inspector"
            }
            className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#efe2cc] bg-[#fff5df]/80 px-4 py-2 text-xs text-[#4a321d]"
          >
            <span className="font-bold">
              {placingDef
                ? `点击地板网格放置「${placingDef.name}」（按 R 旋转）`
                : `已选中「${selectedDef?.name}」· 可直接在房间内拖动移动`}
            </span>
            {(placingDef ?? selectedDef)?.surfaceType !== "wall" && (
              <PixelButton
                testId={
                  placingDef ? "build-rotate-preview" : "build-rotate-selected"
                }
                variant="wood"
                className="gap-1 rounded-full px-3 py-1 text-[11px]"
                onClick={() =>
                  placingDef ? rotatePreview90() : void handleRotateSelected()
                }
              >
                <RotateCw className="h-3 w-3" />
                <span>旋转 90° (R)</span>
              </PixelButton>
            )}
            {selectedPlacement && !selectedPlacement.isCoreFurniture && (
              <PixelButton
                testId="build-stow-selected"
                variant="red"
                className="gap-1 rounded-full px-3 py-1 text-[11px]"
                onClick={() => void handleStowSelected()}
              >
                <Trash2 className="h-3 w-3" />
                <span>删除并放回仓库</span>
              </PixelButton>
            )}
            <PixelButton
              variant="parchment"
              className="gap-1 rounded-full px-2.5 py-1 text-[11px]"
              onClick={() => {
                selectPlacement(null);
                startPlacingItem(null);
              }}
            >
              <X className="h-3 w-3" />
              <span>取消</span>
            </PixelButton>
          </div>
        )}

        {/* Footer Status & Save */}
        <div className="mt-auto flex shrink-0 items-center justify-between gap-2 border-t border-[#efe2cc] bg-[#faf2e4]/80 px-4 py-2 text-xs text-[#7a5d42]">
          <span
            role="status"
            data-testid={
              placementFeedback ? "build-collision-feedback" : undefined
            }
            className={
              placementFeedback || statusBanner?.type === "error"
                ? "font-semibold text-[#c94238]"
                : statusBanner?.type === "ok"
                  ? "font-semibold text-[#297d3b]"
                  : ""
            }
          >
            {placementFeedback ??
              statusBanner?.text ??
              (floor === "loft"
                ? "正在预览二楼天窗阁楼空间 · 滚轮可缩放视野"
                : "直接拖动家具即可自由移动 · 点击家具弹出旋转/删除 · 快捷键 R 旋转 / Delete 删除 · 滚轮缩放")}
          </span>
          {floor === "ground" && (
            <PixelButton
              testId="build-save-layout"
              variant="gold"
              disabled={pendingOps.layout}
              className="gap-1 rounded-full px-3.5 py-1 text-xs"
              onClick={() => void handleSaveLayout()}
            >
              <Save className="h-3.5 w-3.5" />
              <span>保存布局</span>
            </PixelButton>
          )}
        </div>
      </PixelPanel>
    </aside>
  );
}

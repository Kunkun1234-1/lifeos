"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Coins,
  Compass,
  DoorOpen,
  Eye,
  Footprints,
  Hammer,
  Home,
  LayoutGrid,
  Moon,
  Pause,
  Play,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Timer,
  X,
} from "lucide-react";
import {
  doorwayDestination,
  doorwayX,
  insideCottage,
  loftLanding,
  lowerLanding,
  onLoft,
} from "./homestead-layout";
import { useHomeData } from "./home-data-context";
import { PIXEL_ASCII_FONT_STYLE, PixelBar, PixelButton, PixelPanel } from "./pixel-ui";
import { getEffectiveTimeOfDayLighting } from "./time-lighting";
import { type LightingPreviewMode, useHome3DStore } from "@/stores/home-3d";
import { useRewardsStore } from "@/stores/rewards";

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const LIGHTING_CYCLE: readonly LightingPreviewMode[] = ["day", "sunset", "night", "dawn"];

function LightingIcon({ phase }: { phase: string }) {
  if (phase === "dawn") return <Sunrise className="h-3.5 w-3.5 text-[#e88a4c]" />;
  if (phase === "sunset") return <Sunset className="h-3.5 w-3.5 text-[#e67b35]" />;
  if (phase === "night") return <Moon className="h-3.5 w-3.5 text-[#6478c9]" />;
  return <Sun className="h-3.5 w-3.5 text-[#e5a21d]" />;
}

export function HomeHud() {
  const activeZone = useHome3DStore((s) => s.activeZone);
  const buildMode = useHome3DStore((s) => s.buildMode);
  const companionMode = useHome3DStore((s) => s.companionMode);
  const pomodoroSecondsLeft = useHome3DStore((s) => s.pomodoroSecondsLeft);
  const pomodoroTotalSeconds = useHome3DStore((s) => s.pomodoroTotalSeconds);
  const pomodoroRunning = useHome3DStore((s) => s.pomodoroRunning);
  const togglePomodoroPause = useHome3DStore((s) => s.togglePomodoroPause);
  const stopCompanionMode = useHome3DStore((s) => s.stopCompanionMode);
  const tickPomodoro = useHome3DStore((s) => s.tickPomodoro);
  const pushReward = useRewardsStore((s) => s.push);
  const pomodoroDoneNotifiedRef = useRef(false);

  useEffect(() => {
    if (companionMode !== "pomodoro" || !pomodoroRunning) return;
    pomodoroDoneNotifiedRef.current = false;
    const timer = window.setInterval(() => {
      tickPomodoro();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [companionMode, pomodoroRunning, tickPomodoro]);

  useEffect(() => {
    if (
      companionMode === "pomodoro" &&
      pomodoroSecondsLeft === 0 &&
      !pomodoroDoneNotifiedRef.current
    ) {
      pomodoroDoneNotifiedRef.current = true;
      pushReward({
        xp: 45,
        gold: 25,
        gems: 0,
        fate: 0,
        areaKey: null,
        label: "番茄专注完成",
      });
    }
  }, [companionMode, pomodoroSecondsLeft, pushReward]);

  if (activeZone || buildMode) {
    return (
      <header
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2"
        style={{
          paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)",
          paddingLeft: "calc(env(safe-area-inset-left, 0px) + 12px)",
          paddingRight: "calc(env(safe-area-inset-right, 0px) + 12px)",
        }}
      >
        <LocationTimeBadge />
        <nav
          aria-label="家园快捷操作"
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/85 bg-[#fffaf0]/90 p-1 text-[#3a2617] shadow-[0_10px_28px_-8px_rgba(58,38,23,0.22)] backdrop-blur-xl sm:p-1.5"
        >
          <button
            type="button"
            data-testid="hud-switch-2d"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[#4a321d] transition hover:bg-[#f2e4cc] sm:px-3.5"
            onClick={() => useHome3DStore.getState().setViewMode("2d")}
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[#a67642]" />
            <span className="sm:hidden">看板</span>
            <span className="hidden sm:inline">返回数据看板</span>
          </button>
        </nav>
      </header>
    );
  }

  return (
    <>
      <header
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2"
        style={{
          paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)",
          paddingLeft: "calc(env(safe-area-inset-left, 0px) + 12px)",
          paddingRight: "calc(env(safe-area-inset-right, 0px) + 12px)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <LocationTimeBadge />
          <HomeQuickActions />
        </div>

        {companionMode !== "none" ? (
          <div className="flex justify-center">
            <PixelPanel
              testId="hud-companion-bar"
              variant="wood"
              className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs sm:gap-3 sm:px-4 sm:py-2"
            >
              {companionMode === "pomodoro" ? (
                <>
                  <span className="flex items-center gap-1.5 font-bold text-[#c77d12]">
                    <Timer className="h-4 w-4" />
                    {pomodoroSecondsLeft === 0 ? "专注完成" : "番茄专注"}
                  </span>
                  <span
                    style={PIXEL_ASCII_FONT_STYLE}
                    className="rounded-full bg-[#f5e7cf] px-2.5 py-0.5 text-sm font-bold text-[#3d2614]"
                  >
                    {formatTimer(pomodoroSecondsLeft)}
                  </span>
                  <div className="hidden w-24 lg:block">
                    <PixelBar
                      percent={
                        pomodoroTotalSeconds > 0
                          ? Math.round(
                              ((pomodoroTotalSeconds - pomodoroSecondsLeft) /
                                pomodoroTotalSeconds) *
                                100,
                            )
                          : 100
                      }
                      tone="gold"
                      cellHeight="h-2"
                    />
                  </div>
                  <PixelButton
                    variant="parchment"
                    onClick={togglePomodoroPause}
                    title={pomodoroRunning ? "暂停计时" : "继续计时"}
                    ariaLabel={pomodoroRunning ? "暂停计时" : "继续计时"}
                    className="h-7 w-7 rounded-full p-0"
                  >
                    {pomodoroRunning ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                  </PixelButton>
                </>
              ) : companionMode === "nap" ? (
                <span className="flex items-center gap-1.5 font-bold text-[#61529e]">
                  <Moon className="h-4 w-4" />
                  晚安小憩 · 暖灯伴眠中
                </span>
              ) : (
                <span className="flex items-center gap-1.5 font-bold text-[#2f8042]">
                  <Footprints className="h-4 w-4" />
                  庭院漫步 · 放空陪伴中
                </span>
              )}
              <PixelButton
                variant="red"
                onClick={stopCompanionMode}
                className="gap-1 rounded-full px-2.5 py-1 text-[11px]"
              >
                <X className="h-3 w-3" />
                <span>结束</span>
              </PixelButton>
            </PixelPanel>
          </div>
        ) : null}
      </header>

      <NearbyInteractToast />
      <BottomHintPill />
      <div
        className="fixed z-20 md:hidden"
        style={{
          bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)",
          left: "calc(env(safe-area-inset-left, 0px) + 16px)",
        }}
      >
        <CozyVirtualDPad />
      </div>
    </>
  );
}

function LocationTimeBadge() {
  const boyWorldPos = useHome3DStore((s) => s.boyWorldPos);
  const buildMode = useHome3DStore((s) => s.buildMode);
  const buildFloor = useHome3DStore((s) => s.buildFloor);
  const lightingPreview = useHome3DStore((s) => s.lightingPreview);
  const setLightingPreview = useHome3DStore((s) => s.setLightingPreview);
  const { gold } = useHomeData();

  const indoors = insideCottage(boyWorldPos[0], boyWorldPos[2]);
  const upstairs = onLoft(boyWorldPos[0], boyWorldPos[1], boyWorldPos[2]);
  const showInterior = buildMode || indoors;
  const showLoft = buildMode ? buildFloor === "loft" : upstairs;
  const lighting = getEffectiveTimeOfDayLighting(lightingPreview, new Date());

  const cycleLighting = () => {
    const idx = LIGHTING_CYCLE.indexOf(lightingPreview);
    const next = LIGHTING_CYCLE[(idx + 1) % LIGHTING_CYCLE.length];
    setLightingPreview(next);
  };

  return (
    <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
      <div className="flex items-center gap-1.5 rounded-full border border-white/85 bg-[#fffaf0]/90 py-1 pl-1.5 pr-2 text-[#3a2617] shadow-[0_10px_28px_-8px_rgba(58,38,23,0.2)] backdrop-blur-xl sm:gap-2 sm:py-1.5 sm:pl-2 sm:pr-3.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#ffe28a] to-[#f4b740] text-xs shadow-inner sm:h-7 sm:w-7 sm:text-sm">
          {showInterior ? "🏡" : "🏝️"}
        </span>
        <span className="whitespace-nowrap text-[11px] font-bold tracking-tight sm:text-xs">
          {showInterior ? (showLoft ? "阁楼 2F" : "室内 1F") : "浮岛庭院"}
        </span>
        <span className="h-3.5 w-px bg-[#dfd0b8]" />
        <button
          type="button"
          onClick={cycleLighting}
          title="点击切换清晨 / 白天 / 傍晚 / 夜晚天色"
          aria-label={`切换天色（当前：${lighting.phaseLabel}）`}
          className="inline-flex items-center gap-1 rounded-full bg-[#f5e9d4]/90 px-2 py-0.5 text-[11px] font-semibold text-[#5b4129] transition hover:bg-[#ecdabf] sm:px-2.5"
        >
          <LightingIcon phase={lighting.phase} />
          <span className="hidden sm:inline">{lighting.phaseLabel}</span>
        </button>
      </div>

      <div className="hidden items-center gap-1.5 rounded-full border border-white/85 bg-[#fffaf0]/90 px-3 py-1.5 text-xs font-bold text-[#6e4612] shadow-[0_10px_28px_-8px_rgba(58,38,23,0.18)] backdrop-blur-xl sm:flex">
        <Coins className="h-3.5 w-3.5 text-[#e5a21d]" />
        <span style={PIXEL_ASCII_FONT_STYLE}>{gold.toLocaleString()}</span>
      </div>
    </div>
  );
}

function NearbyInteractToast() {
  const nearby = useHome3DStore((s) => s.nearbyPrompt);
  if (!nearby || nearby.isEnterHouse) return null;

  return (
    <div
      className="fixed left-1/2 z-20 -translate-x-1/2"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 24px)" }}
    >
      <button
        type="button"
        data-testid="hud-nearby-interact"
        onClick={() => useHome3DStore.getState().triggerInteract()}
        className="group inline-flex items-center gap-2 rounded-full border border-[#e3a329] border-b-[3px] border-b-[#c78512] bg-gradient-to-b from-[#fff3c4] to-[#ffd76d] px-4 py-2 text-xs font-bold text-[#452605] shadow-[0_12px_28px_-6px_rgba(61,40,23,0.3)] transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#452605]/10 text-[11px] font-extrabold">
          E
        </span>
        <Sparkles className="h-3.5 w-3.5 text-[#b56d0b]" />
        <span>{nearby.label}</span>
      </button>
    </div>
  );
}

function BottomHintPill() {
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-10 hidden items-center gap-2 rounded-full border border-white/70 bg-[#fffaf0]/75 px-3.5 py-1.5 text-[11px] font-medium text-[#5c442f] shadow-[0_6px_18px_-6px_rgba(58,38,23,0.15)] backdrop-blur-md md:flex">
      <Compass className="h-3.5 w-3.5 text-[#c78512]" />
      <span>点击地面或 WASD 漫步 · Shift 奔跑 · 点击家具/柯基互动</span>
    </div>
  );
}

function HomeQuickActions() {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const indoors = useHome3DStore((s) =>
    insideCottage(s.boyWorldPos[0], s.boyWorldPos[2]),
  );
  const upstairs = useHome3DStore((s) => onLoft(...s.boyWorldPos));
  const view = useHome3DStore((s) => s.islandSubView);
  const { isHomeOfflineFallback } = useHomeData();

  useEffect(() => {
    if (!open) return;
    const outside = (event: globalThis.PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const overview = view !== "follow";

  return (
    <nav
      aria-label="家园快捷操作"
      className="pointer-events-auto ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 rounded-full border border-white/85 bg-[#fffaf0]/90 p-1 text-[#3a2617] shadow-[0_12px_30px_-8px_rgba(58,38,23,0.22)] backdrop-blur-xl sm:gap-1.5 sm:p-1.5"
    >
      {indoors && (
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full bg-[#f4e7d2] px-2.5 py-1.5 text-[11px] font-semibold text-[#4a321d] transition hover:bg-[#ead8bc] sm:gap-1.5 sm:px-3 sm:text-xs"
          onClick={() => {
            const p = upstairs ? lowerLanding : loftLanding;
            useHome3DStore.getState().triggerGroundClick(p.x, p.z, p.y);
          }}
        >
          {upstairs ? (
            <ArrowDown className="h-3.5 w-3.5 text-[#b5762c]" />
          ) : (
            <ArrowUp className="h-3.5 w-3.5 text-[#b5762c]" />
          )}
          <span className="hidden sm:inline">{upstairs ? "下一楼" : "上阁楼"}</span>
          <span className="sm:hidden">{upstairs ? "1F" : "2F"}</span>
        </button>
      )}

      <button
        type="button"
        data-testid="hud-enter-cottage"
        className="inline-flex items-center gap-1 rounded-full border border-[#e3a329] border-b-[2px] border-b-[#c78512] bg-gradient-to-b from-[#ffe082] to-[#f6bd41] px-2.5 py-1.5 text-[11px] font-bold text-[#452605] shadow-[0_4px_10px_-3px_rgba(227,163,41,0.45)] transition hover:brightness-105 active:translate-y-[1px] sm:gap-1.5 sm:px-3.5 sm:text-xs"
        onClick={() =>
          useHome3DStore
            .getState()
            .triggerGroundClick(doorwayX, doorwayDestination(indoors))
        }
      >
        {indoors ? (
          <DoorOpen className="h-3.5 w-3.5" />
        ) : (
          <Home className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">{indoors ? "走出小屋" : "进入小屋"}</span>
        <span className="sm:hidden">{indoors ? "出门" : "进屋"}</span>
      </button>

      {!indoors && (
        <button
          type="button"
          title={overview ? "切换跟随人物视角" : "切换全岛俯瞰视角"}
          aria-label={overview ? "切换跟随人物视角" : "切换全岛俯瞰视角"}
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
            overview
              ? "bg-[#e3f4e6] text-[#226630]"
              : "text-[#4a321d] hover:bg-[#f2e4cc]"
          }`}
          onClick={() =>
            useHome3DStore
              .getState()
              .setIslandSubView(overview ? "follow" : "ortho")
          }
        >
          <Eye className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{overview ? "跟随" : "俯瞰"}</span>
        </button>
      )}

      <button
        type="button"
        data-testid="hud-build-mode"
        aria-label="布置家具"
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-semibold text-[#4a321d] transition hover:bg-[#f2e4cc] sm:px-3"
        onClick={() => useHome3DStore.getState().setBuildMode(true)}
      >
        <Hammer className="h-3.5 w-3.5 text-[#b5762c]" />
        <span className="hidden sm:inline">布置家具</span>
      </button>

      <div
        className="relative"
        ref={panel}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <button
          type="button"
          ref={toggle}
          aria-expanded={open}
          aria-controls="home-tools"
          aria-label="更多操作"
          className="inline-flex items-center gap-1 rounded-full bg-[#f4e7d2]/80 px-2.5 py-1.5 text-[11px] font-semibold text-[#4a321d] transition hover:bg-[#ead8bc] sm:gap-1.5 sm:px-3 sm:text-xs"
          onClick={() => setOpen(!open)}
        >
          <LayoutGrid className="h-3.5 w-3.5 text-[#8a613a]" />
          <span className="hidden sm:inline">更多</span>
        </button>
        {open && (
          <div
            id="home-tools"
            role="group"
            aria-label="家园工具"
            className="absolute right-0 top-full mt-2.5 w-44 overflow-hidden rounded-2xl border border-white/90 bg-[#fffaf0]/95 p-1.5 text-[#3a2617] shadow-[0_16px_38px_-10px_rgba(58,38,23,0.28)] backdrop-blur-xl"
          >
            <button
              type="button"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#4a321d] transition hover:bg-[#f3e5ce]"
              onClick={() => {
                useHome3DStore
                  .getState()
                  .setIslandSubView(overview ? "follow" : "ortho");
                setOpen(false);
                toggle.current?.focus();
              }}
            >
              <Eye className="h-4 w-4 text-[#b5762c]" />
              <span>{overview ? "跟随人物" : indoors ? "俯瞰小屋" : "俯瞰全岛"}</span>
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#4a321d] transition hover:bg-[#f3e5ce]"
              onClick={() => {
                setOpen(false);
                useHome3DStore.getState().setBuildMode(true);
              }}
            >
              <Hammer className="h-4 w-4 text-[#4eb962]" />
              <span>家具仓库与商店</span>
            </button>
            <div className="my-1 h-px bg-[#eadbc3]" />
            <button
              type="button"
              data-testid="hud-switch-2d"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#4a321d] transition hover:bg-[#f3e5ce]"
              onClick={() => useHome3DStore.getState().setViewMode("2d")}
            >
              <LayoutGrid className="h-4 w-4 text-[#5b8bd9]" />
              <span>返回数据看板</span>
            </button>
            {isHomeOfflineFallback && (
              <p className="px-3 pb-1 pt-1 text-[11px] font-medium text-[#b5762c]">
                当前为离线演示布局
              </p>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}

function CozyVirtualDPad() {
  const setJoystickVector = useHome3DStore((s) => s.setJoystickVector);
  const markMoved = useHome3DStore((s) => s.markMoved);
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);
  const maxRadius = 28;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxRadius ? maxRadius / dist : 1;
    const clampedX = dx * scale;
    const clampedY = dy * scale;
    setKnob({ x: clampedX, y: clampedY });
    const nx = clampedX / maxRadius;
    const ny = -clampedY / maxRadius;
    setJoystickVector({ x: nx, y: ny });
    if (Math.hypot(nx, ny) > 0.1) {
      markMoved();
    }
  };

  const reset = () => {
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    setJoystickVector({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    reset();
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="虚拟方向摇杆"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative flex h-24 w-24 touch-none items-center justify-center rounded-full border border-white/85 bg-[#fffaf0]/80 shadow-[0_10px_24px_-6px_rgba(58,38,23,0.24)] backdrop-blur-xl"
    >
      <div className="pointer-events-none absolute inset-3 rounded-full border border-[#e3d2b6]" />
      <div
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
        className="pointer-events-none relative h-10 w-10 rounded-full border border-[#e3a329] border-b-[3px] border-b-[#c78512] bg-gradient-to-b from-[#ffe082] to-[#f6bd41] shadow-md"
      />
    </div>
  );
}

"use client";

import { create } from "zustand";
import { useEffect, useRef } from "react";
import { api } from "@/lib/fetcher";
import { useUser } from "@/hooks/queries";
import {
  CompanionConfigSchema,
  CompanionTimerSchema,
  dayKey,
  defaultCompanionConfig,
  defaultCompanionConfigFromDevice,
  formatMMSS,
  idleTimer,
  pauseTimer,
  phaseDurationMs,
  resetTimer,
  resumeTimer,
  startTimer,
  switchPhase,
  tickTimer,
  type CompanionConfig,
  type CompanionPhase,
  type CompanionTimer,
} from "@/lib/companion";
import { companionNative, type CompanionSyncPayload } from "@/lib/native-companion";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import { Capacitor } from "@capacitor/core";

const CONFIG_KEY = "lifeos-companion-v1";
const TIMER_KEY = "lifeos-companion-timer-v1";

function loadLocalConfig(): CompanionConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    return CompanionConfigSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveLocalConfig(config: CompanionConfig) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {}
}

function loadLocalTimer(): CompanionTimer {
  if (typeof window === "undefined") return idleTimer(0);
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return idleTimer(Date.now());
    return CompanionTimerSchema.parse(JSON.parse(raw));
  } catch {
    return idleTimer(Date.now());
  }
}

function saveLocalTimer(timer: CompanionTimer) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  } catch {}
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;
function pushConfigToServer(config: CompanionConfig) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void api("/api/user", {
      method: "PATCH",
      json: { preferences: { companion: config } },
    }).catch(() => {});
  }, 600);
}

function accentHex(): string {
  if (typeof window === "undefined") return "#3b6a54";
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return v || "#3b6a54";
}

function syncNative(state: { config: CompanionConfig; timer: CompanionTimer }) {
  const { config, timer } = state;
  const payload: CompanionSyncPayload = {
    phase: timer.phase,
    status: timer.status,
    endsAt: timer.endsAt,
    remainingMs: timer.remainingMs,
    round: timer.round,
    workMinutes: config.workMinutes,
    restMinutes: config.restMinutes,
    accentHex: accentHex(),
    liveActivity: config.liveActivity,
    notify: config.notify,
  };
  void companionNative.sync(payload);
}

let interval: ReturnType<typeof setInterval> | null = null;
let bannerTimeout: ReturnType<typeof setTimeout> | null = null;
let listenerBound = false;

function ensureTicker() {
  if (interval != null || typeof window === "undefined") return;
  interval = setInterval(() => {
    useCompanionStore.getState().tick();
  }, 1000);
  document.addEventListener("visibilitychange", onVisibility);
  listenerBound = true;
}

function stopTicker() {
  if (interval != null) {
    clearInterval(interval);
    interval = null;
  }
  if (listenerBound) {
    document.removeEventListener("visibilitychange", onVisibility);
    listenerBound = false;
  }
}

function onVisibility() {
  if (document.visibilityState !== "visible") return;
  const s = useCompanionStore.getState();
  s.tick();
  // native may have changed the timer via Live Activity buttons — newer wins
  void companionNative.getState().then((nativeTimer) => {
    if (!nativeTimer) return;
    const parsed = CompanionTimerSchema.parse(nativeTimer);
    const local = useCompanionStore.getState().timer;
    if (parsed.updatedAt > local.updatedAt) {
      useCompanionStore.getState().adoptTimer(parsed);
    }
  });
}

function maybeArmTicker() {
  const st = useCompanionStore.getState().timer.status;
  if (st === "running") ensureTicker();
  else stopTicker();
}

function notifyFinished(timer: CompanionTimer) {
  try {
    navigator.vibrate?.(200);
  } catch {}
  const { config } = useCompanionStore.getState();
  if (
    config.notify &&
    !Capacitor.isNativePlatform() &&
    typeof Notification !== "undefined" &&
    Notification.permission === "granted"
  ) {
    try {
      new Notification("陪伴计时", {
        body:
          timer.phase === "work"
            ? "一段专注结束啦，去休息一下吧。"
            : "休息结束，准备好继续了吗？",
      });
    } catch {}
  }
  useCompanionStore.setState({
    banner: { phase: timer.phase, round: timer.round },
  });
  if (bannerTimeout) clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => {
    useCompanionStore.setState({ banner: null });
  }, 6000);
}

type CompanionState = {
  config: CompanionConfig;
  timer: CompanionTimer;
  hydrated: boolean;
  sheetOpen: boolean;
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  banner: { phase: CompanionPhase; round: number } | null;
  hydrateLocal: () => void;
  updateConfig: (patch: Partial<CompanionConfig>) => void;
  applyRemote: (config: CompanionConfig) => void;
  adoptTimer: (timer: CompanionTimer) => void;
  adoptFromNative: (event: {
    timer?: CompanionTimer;
    config?: { workMinutes?: number; restMinutes?: number };
  }) => void;
  setSheetOpen: (open: boolean) => void;
  dismissBanner: () => void;
  tick: () => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  switchPhase: () => void;
};

export const useCompanionStore = create<CompanionState>((set, get) => {
  const commit = (timer: CompanionTimer) => {
    saveLocalTimer(timer);
    set({ timer });
    maybeArmTicker();
    syncNative(get());
  };
  return {
    config: defaultCompanionConfig(),
    timer: idleTimer(0),
    hydrated: false,
    sheetOpen: false,
    chatOpen: false,
    banner: null,

    hydrateLocal: () => {
      if (get().hydrated) return;
      const config = loadLocalConfig() ?? defaultCompanionConfigFromDevice();
      const timer = tickTimer(loadLocalTimer(), Date.now());
      set({ config, timer, hydrated: true });
      if (!loadLocalConfig()) saveLocalConfig(config);
      saveLocalTimer(timer);
      maybeArmTicker();
      syncNative(get());
      void companionNative.onCompanionAction((e) => {
        if (e.open) get().setSheetOpen(true);
        if (e.timer || e.config) {
          const parsed = e.timer ? CompanionTimerSchema.parse(e.timer) : undefined;
          get().adoptFromNative({ timer: parsed, config: e.config });
        }
      });

      const desktop = getDesktopBridge();
      if (desktop) {
        void desktop
          .getCompanionState()
          .then((res) => {
            if (!res) return;
            const parsed = res.timer ? CompanionTimerSchema.parse(res.timer) : undefined;
            const local = get().timer;
            const shouldAdoptTimer =
              parsed &&
              (parsed.status === "running" ||
                parsed.status === "paused" ||
                parsed.updatedAt > local.updatedAt);
            if (shouldAdoptTimer || res.config) {
              get().adoptFromNative({
                timer: shouldAdoptTimer ? parsed : undefined,
                config: res.config,
              });
            }
          })
          .catch(() => {});
      }

      // dev hook: ?companionDebug=start1 starts a 1-minute work timer so the
      // JS→native sync path can be exercised on launch in the iOS simulator.
      if (
        process.env.NODE_ENV !== "production" &&
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("companionDebug") ===
          "start1"
      ) {
        const demoCfg = { ...get().config, workMinutes: 1, restMinutes: 1 };
        commit(startTimer(get().timer, demoCfg, Date.now()));
      }
    },

    updateConfig: (patch) => {
      const prev = get().config;
      const next: CompanionConfig = {
        ...prev,
        ...patch,
        version: 1,
        updatedAt: Date.now(),
        floating: { ...prev.floating, ...patch.floating },
      };
      saveLocalConfig(next);
      set({ config: next });
      pushConfigToServer(next);
      syncNative(get());
    },

    applyRemote: (config) => {
      saveLocalConfig(config);
      set({ config });
      syncNative(get());
    },

    adoptTimer: (timer) => {
      commit(timer);
    },

    adoptFromNative: ({ timer: nextTimer, config: nextDurations }) => {
      if (nextDurations) {
        const prev = get().config;
        const workMinutes =
          typeof nextDurations.workMinutes === "number" &&
          nextDurations.workMinutes >= 1 &&
          nextDurations.workMinutes <= 180
            ? Math.round(nextDurations.workMinutes)
            : prev.workMinutes;
        const restMinutes =
          typeof nextDurations.restMinutes === "number" &&
          nextDurations.restMinutes >= 1 &&
          nextDurations.restMinutes <= 180
            ? Math.round(nextDurations.restMinutes)
            : prev.restMinutes;
        if (workMinutes !== prev.workMinutes || restMinutes !== prev.restMinutes) {
          const nextConfig: CompanionConfig = {
            ...prev,
            workMinutes,
            restMinutes,
            updatedAt: Date.now(),
          };
          saveLocalConfig(nextConfig);
          set({ config: nextConfig });
          pushConfigToServer(nextConfig);
        }
      }
      if (nextTimer) {
        saveLocalTimer(nextTimer);
        set({ timer: nextTimer });
        maybeArmTicker();
      }
    },

    setSheetOpen: (open) => set(open ? { sheetOpen: true, chatOpen: false } : { sheetOpen: false }),
    setChatOpen: (open) => set(open ? { chatOpen: true, sheetOpen: false } : { chatOpen: false }),
    dismissBanner: () => {
      if (bannerTimeout) clearTimeout(bannerTimeout);
      set({ banner: null });
    },

    tick: () => {
      const now = Date.now();
      const prev = get().timer;
      const next = tickTimer(prev, now);
      if (next === prev) {
        // still roll the day counter
        const dk = dayKey(now);
        if (prev.roundDay !== dk) {
          commit({ ...prev, round: 0, roundDay: dk });
        }
        return;
      }
      if (next.status === "finished" && prev.status === "running") {
        commit(next);
        notifyFinished(next);
      } else {
        commit(next);
      }
    },

    start: () => commit(startTimer(get().timer, get().config, Date.now())),
    pause: () => commit(pauseTimer(get().timer, Date.now())),
    resume: () => commit(resumeTimer(get().timer, Date.now())),
    reset: () => commit(resetTimer(get().timer, Date.now())),
    switchPhase: () => commit(switchPhase(get().timer, Date.now())),
  };
});

/** Mount once in the shell: hydrate local state, reconcile with the server. */
export function useCompanionSync() {
  const hydrateLocal = useCompanionStore((s) => s.hydrateLocal);
  const { data: user } = useUser();
  const syncedRef = useRef(false);

  useEffect(() => {
    hydrateLocal();
  }, [hydrateLocal]);

  useEffect(() => {
    if (syncedRef.current || !user) return;
    syncedRef.current = true;
    const remote = (
      user.preferences as { companion?: CompanionConfig } | undefined
    )?.companion;
    const local = useCompanionStore.getState().config;
    if (remote) {
      const parsed = CompanionConfigSchema.safeParse(remote);
      if (parsed.success && parsed.data.updatedAt > local.updatedAt) {
        useCompanionStore.getState().applyRemote(parsed.data);
        return;
      }
    }
    if (!remote || local.updatedAt > remote.updatedAt) {
      if (local.updatedAt > 0) pushConfigToServer(local);
    }
  }, [user]);
}

export { formatMMSS, phaseDurationMs };
export type { CompanionPhase, CompanionTimer };

"use client";
import { homeSpawn } from "../components/homestead/homestead-layout";

import { create } from "zustand";
import { Capacitor } from "@capacitor/core";
import type {
  BoyAnimState,
  BoyExpression,
  DogActionState,
  HomeCameraMode,
  HomeRotation,
  HomeZoneId,
} from "@lifeos/contracts";

export type { BoyExpression, DogActionState, HomeCameraMode };
export type HomeViewMode = "3d" | "2d";
export type CompanionMode = "none" | "pomodoro" | "nap" | "stroll";
export type LightingPreviewMode = "auto" | "sunset" | "day" | "dawn" | "night";
export type IslandSubView = "fov24" | "ortho" | "follow";
export type IslandTeleportKey = "tier1" | "tier2" | "tier3";

export const HOME_VIEW_MODE_STORAGE_KEY = "lifeos-home-view-mode";

export interface NearbyPrompt {
  label: string;
  zoneId?: HomeZoneId;
  isShiba?: boolean;
  isEnterHouse?: boolean;
  isExitToIsland?: boolean;
}

// The iOS app always opens on the 2D dashboard; 3D stays one tap away.
const isNativeApp = typeof window !== "undefined" && Capacitor.isNativePlatform();

function readStoredViewMode(): HomeViewMode {
  if (typeof window === "undefined") return "3d";
  if (isNativeApp) return "2d";
  try {
    const raw = window.localStorage.getItem(HOME_VIEW_MODE_STORAGE_KEY);
    return raw === "2d" ? "2d" : "3d";
  } catch {
    return "3d";
  }
}

function writeStoredViewMode(mode: HomeViewMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HOME_VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

const ROTATION_STEPS: readonly HomeRotation[] = [0, 90, 180, 270];

function nextRotation90(current: HomeRotation): HomeRotation {
  const idx = ROTATION_STEPS.indexOf(current);
  return ROTATION_STEPS[(idx + 1) % ROTATION_STEPS.length];
}

export interface Home3DState {
  homeStyle: "sky" | "painted";
  setHomeStyle: (style: "sky" | "painted") => void;
  viewMode: HomeViewMode;
  viewModeHydrated: boolean;
  hydrateViewMode: () => void;
  setViewMode: (mode: HomeViewMode) => void;

  cameraMode: HomeCameraMode;
  setCameraMode: (mode: HomeCameraMode) => void;
  toggleCameraMode: () => void;

  islandSubView: IslandSubView;
  setIslandSubView: (mode: IslandSubView) => void;
  islandShowColliders: boolean;
  setIslandShowColliders: (show: boolean) => void;
  islandTeleportSignal: { target: IslandTeleportKey; seq: number } | null;
  triggerIslandTeleport: (target: IslandTeleportKey) => void;

  lightingPreview: LightingPreviewMode;
  setLightingPreview: (mode: LightingPreviewMode) => void;

  activeZone: HomeZoneId | null;
  openZone: (zoneId: HomeZoneId, opts?: { keepIsland?: boolean }) => void;
  closeZone: () => void;

  pendingNavZone: HomeZoneId | null;
  navigateToZone: (zoneId: HomeZoneId) => void;
  clearPendingNavZone: () => void;

  callShibaSignal: number;
  triggerCallShiba: () => void;

  petShibaSignal: number;
  triggerPetShiba: () => void;

  shibaWorldPos: [number, number, number];
  setShibaWorldPos: (pos: [number, number, number]) => void;

  groundClickTarget: { x: number; z: number; y?:number; seq: number } | null;
  triggerGroundClick: (x: number, z: number, y?:number) => void;

  interactSignal: number;
  triggerInteract: () => void;

  companionMode: CompanionMode;
  pomodoroSecondsLeft: number;
  pomodoroTotalSeconds: number;
  pomodoroRunning: boolean;
  startPomodoro: (minutes?: number) => void;
  togglePomodoroPause: () => void;
  stopCompanionMode: () => void;
  startNapMode: () => void;
  startStrollMode: () => void;
  tickPomodoro: (elapsed?: number) => void;

  buildMode: boolean;
  buildFloor: "ground" | "loft";
  setBuildFloor: (floor: "ground" | "loft") => void;
  setBuildMode: (active: boolean) => void;
  movingPlacementId: string | null;
  startMovingPlacement: (id: string) => void;
  selectedPlacementId: string | null;
  selectPlacement: (instanceId: string | null) => void;
  placingItemKey: string | null;
  startPlacingItem: (itemKey: string | null) => void;
  previewRotation: HomeRotation;
  rotatePreview90: () => void;
  placementFeedback: string | null;
  setPlacementFeedback: (feedback: string | null) => void;
  isDraggingPlacement: boolean;
  setDraggingPlacement: (dragging: boolean) => void;

  joystickVector: { x: number; y: number };
  setJoystickVector: (vec: { x: number; y: number }) => void;
  hasMovedOnce: boolean;
  markMoved: () => void;

  boyWorldPos: [number, number, number];
  setBoyWorldPos: (pos: [number, number, number]) => void;
  boyAnimState: BoyAnimState;
  setBoyAnimState: (anim: BoyAnimState) => void;
  boyExpression: BoyExpression;
  setBoyExpression: (expression: BoyExpression) => void;
  boyReactionSignal: { expression: BoyExpression; durationSec: number; seq: number } | null;
  triggerBoyReaction: (expression: BoyExpression, durationSec?: number) => void;
  dogActionState: DogActionState;
  setDogActionState: (action: DogActionState) => void;
  nearbyPrompt: NearbyPrompt | null;
  setNearbyPrompt: (prompt: NearbyPrompt | null) => void;
}

export const useHome3DStore = create<Home3DState>((set, get) => ({
  homeStyle: "sky",
  setHomeStyle: (homeStyle) => set({homeStyle, activeZone:null, pendingNavZone:null, nearbyPrompt:null}),
  viewMode: "2d",
  viewModeHydrated: false,
  hydrateViewMode: () => {
    if (get().viewModeHydrated) return;
    set({ viewMode: readStoredViewMode(), viewModeHydrated: true });
  },
  setViewMode: (mode) => {
    writeStoredViewMode(mode);
    set({
      viewMode: mode, viewModeHydrated: true, homeStyle:"sky", buildMode:false,
      companionMode:get().companionMode==="pomodoro" ? "pomodoro" : "none",
      activeZone:null, pendingNavZone:null, nearbyPrompt:null,
      movingPlacementId:null, selectedPlacementId:null, placingItemKey:null,
    });
  },

  cameraMode: "island",
  // Camera controls change framing, never the mounted world or player coordinates.
  setCameraMode: (mode) => set({cameraMode:"island",islandSubView:mode==="overview"?"ortho":"follow"}),
  toggleCameraMode: () => set(s=>({islandSubView:s.islandSubView==="follow"?"ortho":s.islandSubView==="ortho"?"fov24":"follow"})),

  islandSubView: "follow",
  setIslandSubView: (mode) => set({ islandSubView: mode }),
  islandShowColliders: false,
  setIslandShowColliders: (show) => set({ islandShowColliders: show }),
  islandTeleportSignal: null,
  triggerIslandTeleport: (target) =>
    set((s) => ({
      islandTeleportSignal: {
        target,
        seq: (s.islandTeleportSignal?.seq ?? 0) + 1,
      },
    })),

  lightingPreview: "day",
  setLightingPreview: (mode) => set({ lightingPreview: mode }),

  activeZone: null,
  openZone: (activeZone) => set({activeZone,buildMode:false,pendingNavZone:null}),
  closeZone: () => set({ activeZone: null }),

  pendingNavZone: null,
  navigateToZone: (pendingNavZone) => set(s=>({
    pendingNavZone,activeZone:null,buildMode:false,selectedPlacementId:null,placingItemKey:null,placementFeedback:null,
    companionMode:s.companionMode==="pomodoro"?"pomodoro":"none",
  })),
  clearPendingNavZone: () => set({ pendingNavZone: null }),

  callShibaSignal: 0,
  triggerCallShiba: () =>
    set((s) => ({ callShibaSignal: s.callShibaSignal + 1 })),

  petShibaSignal: 0,
  triggerPetShiba: () =>
    set((s) => ({ petShibaSignal: s.petShibaSignal + 1 })),

  shibaWorldPos: [-2.05, 0, 4.25],
  setShibaWorldPos: (pos) => set({ shibaWorldPos: pos }),

  groundClickTarget: null,
  triggerGroundClick: (x, z, y) =>
    set((s) => ({
      groundClickTarget: { x, z, y, seq: (s.groundClickTarget?.seq ?? 0) + 1 },
      activeZone:null,companionMode:s.companionMode==="pomodoro"?"pomodoro":"none",
    })),

  interactSignal: 0,
  triggerInteract: () =>
    set((s) => ({ interactSignal: s.interactSignal + 1 })),

  companionMode: "none",
  pomodoroSecondsLeft: 25 * 60,
  pomodoroTotalSeconds: 25 * 60,
  pomodoroRunning: false,
  startPomodoro: (minutes = 25) => {
    const clampedMinutes = Math.max(1, Math.min(180, Math.round(minutes)));
    const seconds = clampedMinutes * 60;
    set({
      companionMode: "pomodoro",
      pomodoroSecondsLeft: seconds,
      pomodoroTotalSeconds: seconds,
      pomodoroRunning: true,
    });
  },
  togglePomodoroPause: () =>
    set((s) => {
      if (s.companionMode !== "pomodoro") return s;
      if (s.pomodoroSecondsLeft <= 0) return { pomodoroRunning: false };
      return { pomodoroRunning: !s.pomodoroRunning };
    }),
  stopCompanionMode: () =>
    set((s) => ({
      companionMode: "none",
      pomodoroRunning: false,
      boyAnimState:
        s.companionMode === "stroll" || s.companionMode === "nap"
          ? "Idle"
          : s.boyAnimState,
    })),
  startNapMode: () =>
    set(() => ({
      companionMode: "nap",
      pomodoroRunning: false,
      pendingNavZone: "sleep_bed",
    })),
  startStrollMode: () =>
    set(() => ({
      companionMode: "stroll",
      pomodoroRunning: false,
      pendingNavZone: "courtyard_stroll",
    })),
  tickPomodoro: (elapsed = 1) =>
    set((s) => {
      if (s.companionMode !== "pomodoro" || !s.pomodoroRunning) return s;
      if (s.pomodoroSecondsLeft <= elapsed) {
        return {
          pomodoroSecondsLeft: 0,
          pomodoroRunning: false,
        };
      }
      return { pomodoroSecondsLeft: s.pomodoroSecondsLeft - elapsed };
    }),

  buildMode: false,
  buildFloor: "ground",
  setBuildFloor: (buildFloor) => set({buildFloor, movingPlacementId:null, selectedPlacementId:null, placingItemKey:null, placementFeedback:null, isDraggingPlacement:false}),
  setBuildMode: (active) =>
    set((s) =>
      active
        ? {
            buildMode: true,
            movingPlacementId:null,
            buildFloor: "ground",
            cameraMode: "island",
            activeZone: null,
            pendingNavZone: null,
            companionMode: s.companionMode === "pomodoro" ? "pomodoro" : "none",
            nearbyPrompt: null,
          }
        : {
            buildMode: false,
            movingPlacementId:null,
            selectedPlacementId: null,
            placingItemKey: null,
            placementFeedback: null,
            previewRotation: 0,
            cameraMode: s.cameraMode,
          },
    ),
  selectedPlacementId: null,
  movingPlacementId:null,
  startMovingPlacement: (id) => set({movingPlacementId:id, selectedPlacementId:id, placingItemKey:null, placementFeedback:"点击网格上的新位置"}),
  selectPlacement: (instanceId) =>
    set((s) => ({
      selectedPlacementId: instanceId,
      movingPlacementId:null,
      placingItemKey: instanceId ? null : s.placingItemKey,
      placementFeedback: null,
    })),
  placingItemKey: null,
  startPlacingItem: (itemKey) =>
    set((s) => ({
      placingItemKey: itemKey,
      movingPlacementId:null,
      selectedPlacementId: itemKey ? null : s.selectedPlacementId,
      previewRotation: 0,
      placementFeedback: null,
    })),
  previewRotation: 0,
  rotatePreview90: () =>
    set((s) => ({ previewRotation: nextRotation90(s.previewRotation) })),
  placementFeedback: null,
  setPlacementFeedback: (feedback) => set({ placementFeedback: feedback }),
  isDraggingPlacement: false,
  setDraggingPlacement: (dragging) => set({ isDraggingPlacement: dragging }),

  joystickVector: { x: 0, y: 0 },
  setJoystickVector: (vec) => set({ joystickVector: vec }),
  hasMovedOnce: false,
  markMoved: () => set((s) => (s.hasMovedOnce ? s : { hasMovedOnce: true })),

  boyWorldPos: homeSpawn,
  setBoyWorldPos: (pos) => set({ boyWorldPos: pos }),
  boyAnimState: "Idle",
  setBoyAnimState: (anim) => set({ boyAnimState: anim }),
  boyExpression: "default",
  setBoyExpression: (expression) => set({ boyExpression: expression }),
  boyReactionSignal: null,
  triggerBoyReaction: (expression, durationSec = 2.6) =>
    set((s) => ({
      boyExpression: expression,
      boyReactionSignal: {
        expression,
        durationSec,
        seq: (s.boyReactionSignal?.seq ?? 0) + 1,
      },
    })),
  dogActionState: "rest",
  setDogActionState: (action) => set({ dogActionState: action }),
  nearbyPrompt: null,
  setNearbyPrompt: (prompt) => set({ nearbyPrompt: prompt }),
}));

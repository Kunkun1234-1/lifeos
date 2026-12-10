import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import type { CompanionPhase, CompanionTimer } from "@/lib/companion";
import { getDesktopBridge, type DesktopCompanionAction } from "@/lib/desktop-bridge";

export type CompanionSupport = {
  liveActivities: boolean;
  notifications: "granted" | "denied" | "prompt";
};

export type CompanionSyncPayload = {
  phase: CompanionPhase;
  status: CompanionTimer["status"];
  endsAt: number | null;
  remainingMs: number;
  round: number;
  workMinutes: number;
  restMinutes: number;
  accentHex: string;
  liveActivity: boolean;
  notify: boolean;
};

export interface CompanionPlugin {
  isSupported(): Promise<CompanionSupport>;
  requestNotifications(): Promise<{ status: "granted" | "denied" }>;
  /**
   * Idempotent: native (re)starts / updates / ends the Live Activity and
   * (re)schedules or cancels the end notification purely from this state.
   */
  sync(payload: CompanionSyncPayload): Promise<void>;
  getState(): Promise<{ timer: CompanionTimer | null }>;
  addListener(
    eventName: "companionAction",
    listenerFunc: (e: { timer?: CompanionTimer; open?: boolean }) => void,
  ): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

const Companion = registerPlugin<CompanionPlugin>("Companion");

const native = () =>
  typeof window !== "undefined" && Capacitor.isNativePlatform();

const missing = (e: unknown) =>
  e instanceof Error &&
  /not implemented|unimplemented|does not exist/i.test(e.message);

/** Web-safe wrapper: every call no-ops when the plugin isn't there. */
export const companionNative = {
  async isSupported(): Promise<CompanionSupport> {
    const fallback: CompanionSupport = {
      liveActivities: false,
      notifications:
        typeof Notification !== "undefined"
          ? Notification.permission === "default"
            ? "prompt"
            : Notification.permission
          : "denied",
    };
    if (!native()) return fallback;
    try {
      return await Companion.isSupported();
    } catch (e) {
      if (!missing(e)) console.warn("companionNative.isSupported", e);
      return fallback;
    }
  },
  async requestNotifications(): Promise<"granted" | "denied"> {
    if (!native()) {
      if (typeof Notification === "undefined") return "denied";
      const p = await Notification.requestPermission();
      return p === "granted" ? "granted" : "denied";
    }
    try {
      const r = await Companion.requestNotifications();
      return r.status;
    } catch (e) {
      if (!missing(e)) console.warn("companionNative.requestNotifications", e);
      return "denied";
    }
  },
  async sync(payload: CompanionSyncPayload): Promise<void> {
    const desktop = getDesktopBridge();
    if (desktop) {
      try {
        await desktop.syncCompanion(payload);
      } catch (e) {
        console.warn("companionNative.sync(desktop)", e);
      }
      return;
    }
    if (!native()) return;
    try {
      await Companion.sync(payload);
    } catch (e) {
      if (!missing(e)) console.warn("companionNative.sync", e);
    }
  },
  async getState(): Promise<CompanionTimer | null> {
    const desktop = getDesktopBridge();
    if (desktop) {
      try {
        const r = await desktop.getCompanionState();
        return r.timer ?? null;
      } catch (e) {
        console.warn("companionNative.getState(desktop)", e);
        return null;
      }
    }
    if (!native()) return null;
    try {
      const r = await Companion.getState();
      return r.timer ?? null;
    } catch (e) {
      if (!missing(e)) console.warn("companionNative.getState", e);
      return null;
    }
  },
  async onCompanionAction(
    cb: (e: DesktopCompanionAction) => void,
  ): Promise<PluginListenerHandle | null> {
    const desktop = getDesktopBridge();
    if (desktop) {
      const unsubscribe = desktop.onCompanionAction(cb);
      return { remove: async () => { unsubscribe(); } };
    }
    if (!native()) return null;
    try {
      return await Companion.addListener("companionAction", cb);
    } catch {
      return null;
    }
  },
};

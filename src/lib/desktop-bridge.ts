import type { CompanionTimer } from "@/lib/companion";
import type { DesktopPetConfig } from "@/lib/desktop-pet";
import type { DeviceAnswer, DeviceModel, DevicePrompt } from "@/lib/ai-types";
import type { CompanionSyncPayload } from "@/lib/native-companion";

export type DesktopCompanionAction = {
  timer?: CompanionTimer;
  config?: { workMinutes?: number; restMinutes?: number };
  open?: boolean;
};

export type DesktopTodaySummary = {
  pendingCount: number;
  topTasks: Array<{ id: string; title: string }>;
};

export interface LifeOSDesktopBridge {
  readonly isDesktop: true;
  togglePet(): Promise<{ visible: boolean }>;
  showPet(): Promise<{ visible: boolean }>;
  hidePet(): Promise<{ visible: boolean }>;
  openPetSettings(): Promise<void>;
  openAI(mode?: "translate" | "chat"): Promise<void>;
  onAssistantRequest?(callback: (draft: string) => void): () => void;
  assistantLocalAvailable?(): Promise<boolean>;
  assistantModel?(enabled: boolean | "local"): Promise<{ config?: DeviceModel; error?: string }>;
  assistantComplete?(prompt: DevicePrompt): Promise<{ answer?: DeviceAnswer; error?: string }>;
  configurePet(patch: Partial<DesktopPetConfig>): Promise<DesktopPetConfig>;
  syncCompanion(payload: CompanionSyncPayload): Promise<boolean>;
  getCompanionState(): Promise<{
    timer: CompanionTimer | null;
    config?: { workMinutes?: number; restMinutes?: number };
  }>;
  onCompanionAction(cb: (action: DesktopCompanionAction) => void): () => void;
  notifyReward(info: { xp: number; gold: number; label?: string }): void;
  updateTodaySummary(summary: DesktopTodaySummary): void;
  onNavigate(cb: (path: string) => void): () => void;
  startOAuth(url: string): Promise<{ url: string }>;
}

declare global {
  interface Window {
    lifeosDesktop?: LifeOSDesktopBridge;
  }
}

export function getDesktopBridge(): LifeOSDesktopBridge | null {
  if (typeof window === "undefined") return null;
  return window.lifeosDesktop?.isDesktop ? window.lifeosDesktop : null;
}

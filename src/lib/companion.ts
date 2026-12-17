import { z } from "zod";
import { loadDesktopPetConfig } from "@/lib/desktop-pet";

export type CompanionConfig = {
  version: 1;
  updatedAt: number;
  workMinutes: number;
  restMinutes: number;
  /** 灵动岛与锁屏 Live Activity (native only). */
  liveActivity: boolean;
  /** 结束提醒. */
  notify: boolean;
  energyQuiet?: boolean;
  floating: {
    enabled: boolean;
    side: "left" | "right";
    /** 0–100 % of viewport height. */
    y: number;
  };
};

export type CompanionPhase = "work" | "rest";

export type CompanionTimer = {
  phase: CompanionPhase;
  status: "idle" | "running" | "paused" | "finished";
  endsAt: number | null;
  remainingMs: number;
  /** completed work rounds today */
  round: number;
  /** YYYY-MM-DD local — round counter resets when the day changes */
  roundDay: string;
  /** last write — used for newer-wins merge with native state */
  updatedAt: number;
};

const clampInt = (min: number, max: number, fallback: number) =>
  z
    .number()
    .int()
    .min(min)
    .max(max)
    .catch(fallback);

const clampNum = (min: number, max: number, fallback: number) =>
  z.number().min(min).max(max).catch(fallback);

export const CompanionConfigSchema = z
  .object({
    version: z.literal(1).catch(1),
    updatedAt: z.number().nonnegative().catch(0),
    workMinutes: clampInt(1, 180, 25),
    restMinutes: clampInt(1, 180, 5),
    liveActivity: z.boolean().catch(true),
    notify: z.boolean().catch(true),
    energyQuiet: z.boolean().optional(),
    floating: z
      .object({
        enabled: z.boolean().catch(true),
        side: z.enum(["left", "right"]).catch("left"),
        y: clampNum(0, 100, 62),
      })
      .catch(() => ({ enabled: true, side: "left" as const, y: 62 })),
  })
  .catch(() => defaultCompanionConfig());

export const CompanionTimerSchema = z
  .object({
    phase: z.enum(["work", "rest"]).catch("work"),
    status: z.enum(["idle", "running", "paused", "finished"]).catch("idle"),
    endsAt: z.number().nonnegative().nullable().catch(null),
    remainingMs: z.number().nonnegative().catch(0),
    round: z.number().int().nonnegative().catch(0),
    roundDay: z.string().catch(() => dayKey(Date.now())),
    updatedAt: z.number().nonnegative().catch(0),
  })
  .catch(() => idleTimer(Date.now()));

export function defaultCompanionConfig(): CompanionConfig {
  return {
    version: 1,
    updatedAt: 0,
    workMinutes: 25,
    restMinutes: 5,
    liveActivity: true,
    notify: true,
    floating: { enabled: true, side: "left", y: 62 },
  };
}

/** Seed work/rest minutes from the local desktop-pet config when present. */
export function defaultCompanionConfigFromDevice(): CompanionConfig {
  const base = defaultCompanionConfig();
  try {
    const pet = loadDesktopPetConfig();
    base.workMinutes = pet.workMinutes;
    base.restMinutes = pet.restMinutes;
  } catch {}
  return base;
}

export function dayKey(now: number) {
  const d = new Date(now);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function phaseDurationMs(config: CompanionConfig, phase: CompanionPhase) {
  return (phase === "work" ? config.workMinutes : config.restMinutes) * 60_000;
}

export function idleTimer(now: number, phase: CompanionPhase = "work"): CompanionTimer {
  return {
    phase,
    status: "idle",
    endsAt: null,
    remainingMs: 0,
    round: 0,
    roundDay: dayKey(now),
    updatedAt: now,
  };
}

/** Roll the day counter over; keeps everything else intact. */
function rollDay(timer: CompanionTimer, now: number): CompanionTimer {
  const today = dayKey(now);
  if (timer.roundDay === today) return timer;
  return { ...timer, round: 0, roundDay: today };
}

export function startTimer(
  timer: CompanionTimer,
  config: CompanionConfig,
  now: number,
): CompanionTimer {
  const t = rollDay(timer, now);
  const dur = phaseDurationMs(config, t.phase);
  return {
    ...t,
    status: "running",
    endsAt: now + dur,
    remainingMs: dur,
    updatedAt: now,
  };
}

export function pauseTimer(timer: CompanionTimer, now: number): CompanionTimer {
  if (timer.status !== "running") return timer;
  const remaining = Math.max(0, (timer.endsAt ?? now) - now);
  return {
    ...timer,
    status: remaining <= 0 ? "finished" : "paused",
    remainingMs: remaining,
    endsAt: remaining <= 0 ? timer.endsAt : null,
    updatedAt: now,
  };
}

export function resumeTimer(timer: CompanionTimer, now: number): CompanionTimer {
  if (timer.status !== "paused") return timer;
  return {
    ...timer,
    status: "running",
    endsAt: now + timer.remainingMs,
    updatedAt: now,
  };
}

export function resetTimer(
  timer: CompanionTimer,
  now: number,
): CompanionTimer {
  const t = rollDay(timer, now);
  return {
    ...t,
    status: "idle",
    endsAt: null,
    remainingMs: 0,
    updatedAt: now,
  };
}

export function switchPhase(
  timer: CompanionTimer,
  now: number,
): CompanionTimer {
  const t = rollDay(timer, now);
  return {
    ...t,
    phase: t.phase === "work" ? "rest" : "work",
    status: "idle",
    endsAt: null,
    remainingMs: 0,
    updatedAt: now,
  };
}

/**
 * Recompute the timer from real time. When `endsAt` passed:
 * running → finished; finishing a work phase increments `round`.
 * Pause/hidden/sleep safe because it is derived from endsAt.
 */
export function tickTimer(
  timer: CompanionTimer,
  now: number,
): CompanionTimer {
  const t = rollDay(timer, now);
  if (t.status === "running" && t.endsAt != null) {
    if (t.endsAt <= now) {
      return {
        ...t,
        status: "finished",
        remainingMs: 0,
        round: t.phase === "work" ? t.round + 1 : t.round,
        updatedAt: now,
      };
    }
    const remaining = t.endsAt - now;
    if (Math.abs(remaining - t.remainingMs) >= 500) {
      return { ...t, remainingMs: remaining };
    }
  }
  return t;
}

export function formatMMSS(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

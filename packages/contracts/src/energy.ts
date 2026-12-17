import { z } from "zod";

export const EnergyProfileSchema = z.object({
  estimatedMinutes: z.number().int().min(1).max(1440),
  energyCategory: z.enum(["deep_focus", "execution", "mechanical", "physical", "social", "recovery"]),
  mindDelta: z.number().int().min(-40).max(25),
  bodyDelta: z.number().int().min(-40).max(25),
  driveDelta: z.number().int().min(-25).max(25),
});
const anchor = z.union([z.literal(20), z.literal(40), z.literal(60), z.literal(80), z.literal(95)]);
export const CalibrationSchema = z.object({
  mind: anchor.optional(),
  body: anchor.optional(),
  drive: anchor.optional(),
  sleepQuality: z.enum(["poor", "normal", "great"]).optional(),
}).strict().refine(input => Object.values(input).some(v => v !== undefined));

export const FeedbackSchema = z.object({
  logId: z.string().min(1).max(191),
  feedback: z.enum(["great", "normal", "tired"]),
});

export type Calibration = z.infer<typeof CalibrationSchema>;
export type EnergyProfile = z.infer<typeof EnergyProfileSchema>;
export type Feedback = z.infer<typeof FeedbackSchema>["feedback"];
export type Energy = { mind: number; body: number; drive: number };
export type Candidate = EnergyProfile & {
  id: string;
  title: string;
  priority: number;
  xpReward: number;
  strategic: boolean;
  createdAt: number;
  dueAt: number | null;
  dueToday: boolean;
  routineId: string | null;
  scheduledDate: string | null;
  scheduledStart: number | null;
  scheduledEnd: number | null;
  status: string;
};
export type PickReason = { id: string; reason: string };
export type EnergyToday = {
  userId: string;
  current: Energy;
  overall: number;
  localDate: string;
  sleepDue: boolean;
  lastCalibration: string | null;
  candidates: Candidate[];
  top3: PickReason[];
  needsRecovery: boolean;
  aiEnabled: boolean;
  minute: number;
  curve: Sample[];
  lastCompletion: number | null;
  todayCore: number;
  coveredRoutines: string[];
  timezone: string;
};
export type EnergyReceipt = {
  logId: string;
  taskId: string;
  title: string;
  core: boolean;
  redLine: boolean;
  focus?: boolean;
};

export type Rhythm = {
  month: string;
  offsets: Record<number, Energy>;
  costs: Record<string, number>;
};
export type Sample = { minute: number; predicted: Energy; actual: Energy | null; forecast: Energy };

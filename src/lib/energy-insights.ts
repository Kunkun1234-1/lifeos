import type { EnergyLog } from "@prisma/client";
import type { Energy, Rhythm, Sample } from "@lifeos/contracts/energy";
import { baseline, dimensions, overall, project, isCore } from "@lifeos/domain/energy";
import { parseRhythm } from "@lifeos/domain/energy-log";
import { EnergyProfileSchema } from "@lifeos/contracts/energy";
import { addDaysYMD, daysInRange, startOfWeekYMD, formatYMDInTz } from "./date";
import { prisma } from "./prisma";
import { z } from "zod";

const Stored = EnergyProfileSchema.extend({ title: z.string().optional(), areaId: z.string().nullable().optional(), energySource: z.string().optional() });

function note(log: EnergyLog) {
  try { return JSON.parse(log.note ?? "{}") ?? {}; } catch { return {}; }
}
function measured(log: EnergyLog): Energy {
  return { mind: log.mindAfter, body: log.bodyAfter, drive: log.driveAfter };
}
function average(values: number[]) {
  return Math.round(values.reduce((a, b) => a + b, 0) / Math.max(1, values.length));
}
function mean(rows: Energy[]) {
  const result = { mind: average(rows.map(r => r.mind)), body: average(rows.map(r => r.body)), drive: average(rows.map(r => r.drive)) };
  return { ...result, overall: average(rows.map(overall)) };
}
const manual = (log: EnergyLog) => log.source === "manual_calibrate" || log.source === "morning_checkin";
export function curve(logs: EnergyLog[], rhythm: Rhythm, until = 1440, sleep?: string | null, timeZone = "UTC"): Sample[] {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone, minute: "2-digit" });
  const events = logs.map(log => ({ minute: log.hourSlot * 60 + Number(fmt.format(log.createdAt)), value: measured(log) }));
  const predict = (minute: number) => baseline(minute, sleep, rhythm.offsets);
  return Array.from({ length: 37 }, (_, i) => {
    const minute = 360 + 30 * i;
    const predicted = predict(minute);
    const last = events.findLast(e => e.minute >= 240 && e.minute <= minute);
    const forecast = last ? project(last.value, predict(last.minute), predicted) : predicted;
    return { minute, predicted, forecast, actual: minute <= until && last ? forecast : null };
  });
}

export function learn(logs: EnergyLog[], month: string, prev: Rhythm) {
  const offsets = { ...prev.offsets };
  const costs = { ...prev.costs };
  const deltas = new Map<number, Energy[]>();
  const factors = new Map<string, number[]>();
  for (const log of logs) {
    if (manual(log)) {
      const sample = {
        mind: log.mindAfter - (log.predictedMind ?? log.mindBefore),
        body: log.bodyAfter - (log.predictedBody ?? log.bodyBefore),
        drive: log.driveAfter - (log.predictedDrive ?? log.driveBefore),
      };
      const samples = deltas.get(log.hourSlot) ?? [];
      samples.push(sample);
      deltas.set(log.hourSlot, samples);
    }
    if (log.source === "task_complete" && log.feedback) {
      const profile = note(log);
      if (profile.energySource === "user") continue;
      const key = profile.areaId || profile.energyCategory;
      const samples = factors.get(key) ?? [];
      samples.push(log.feedback === "great" ? 70 : log.feedback === "tired" ? 140 : 100);
      factors.set(key, samples);
    }
  }
  for (const [hour, list] of deltas) {
    const avg = mean(list);
    const offset = { mind: 0, body: 0, drive: 0 };
    for (const k of dimensions) offset[k] = Math.max(-15, Math.min(15, (prev.offsets[hour]?.[k] ?? 0) + Math.round(avg[k] * list.length / (list.length + 4))));
    offsets[hour] = offset;
  }
  for (const [key, list] of factors) {
    const factor = (prev.costs[key] ?? 1) * (1 + (average(list) / 100 - 1) * list.length / (list.length + 3));
    costs[key] = Math.max(0.65, Math.min(1.5, Math.round(factor * 100) / 100));
  }
  return { month, offsets, costs };
}

export async function refreshRhythm(userId: string, json: string, date: string) {
  const prev = parseRhythm(json);
  const month = date.slice(0, 7);
  if (prev.month === month) return prev;
  const end = addDaysYMD(month + "-01", -1);
  const logs = await prisma.energyLog.findMany({ where: { userId, localDate: { gte: end.slice(0, 7) + "-01", lte: end } } });
  const next = learn(logs, month, prev);
  await prisma.user.updateMany({ where: { id: userId, energyChronotypeJson: json }, data: { energyChronotypeJson: JSON.stringify(next) } });
  return next;
}

export async function energyReport(userId: string, kind: string, date?: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, energyChronotypeJson: true } });
  const now = new Date();
  const today = formatYMDInTz(now, user.timezone);
  const day = date && date < today ? date : today;
  const start = kind === "daily" ? day : kind === "weekly" ? startOfWeekYMD(day) : day.slice(0, 7) + "-01";
  const historyStart = addDaysYMD(day, -29);
  const [logs, areas] = await Promise.all([
    prisma.energyLog.findMany({ where: { userId, localDate: { gte: [historyStart, addDaysYMD(start, -1)].sort()[0], lte: day } }, orderBy: { createdAt: "asc" } }),
    prisma.area.findMany({ where: { userId }, select: { id: true, name: true, attributeKey: true } }),
  ]);
  const rhythm = parseRhythm(user.energyChronotypeJson);
  const period = logs.filter(l => l.localDate >= start);
  const dates = daysInRange(start, day);
  const daily = dates.map(date => {
    const rows = period.filter(l => l.localDate === date);
    const sleep = rows.find(l => l.source === "morning_checkin");
    return { date, sleep: sleep ? String(note(sleep).sleepQuality) : null, avg: rows.length ? mean(rows.map(measured)) : null };
  });
  const yesterday = logs.filter(l => l.localDate === addDaysYMD(day, -1));
  const heat = Array.from({ length: 24 }, (_, hour) => {
    const samples = logs.filter(l => l.localDate >= historyStart && l.hourSlot === hour && (manual(l) || l.feedback));
    return samples.length ? average(samples.map(l => Math.max(0, Math.min(100, l.mindAfter + (l.feedback === "great" ? 8 : l.feedback === "tired" ? -8 : 0))))) : null;
  });
  const tasks = period.flatMap(log => {
    if (log.source !== "task_complete") return [];
    const parsed = Stored.safeParse(note(log));
    if (!parsed.success) return [];
    const t = parsed.data;
    return [{ id: log.sourceId!, logId: log.id, title: t.title ?? "任务", core: isCore(t), area: t.areaId, minutes: t.estimatedMinutes,
      drive: log.driveAfter - log.driveBefore, change: log.overallAfter - overall({ mind: log.mindBefore, body: log.bodyBefore, drive: log.driveBefore }),
      feedback: log.feedback, mind: log.mindAfter - log.mindBefore, body: log.bodyAfter - log.bodyBefore }];
  });
  const next = learn(period, day.slice(0, 7), rhythm);
  const ledger = areas.map(a => {
    const rows = tasks.filter(t => t.area === a.id);
    const minutes = rows.reduce((sum, t) => sum + t.minutes, 0);
    const perHour = minutes ? Math.round(rows.reduce((sum, t) => sum + t.change, 0) * 60 / minutes) : null;
    return { name: a.name, key: a.attributeKey, minutes, perHour, drive: rows.reduce((sum, t) => sum + t.drive, 0), factor: next.costs[a.id] ?? 1 };
  });
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: user.timezone, hour: "2-digit", minute: "2-digit" });
  const [hour, minute] = time.format(now).split(":").map(Number);
  return {
    start, day, daily, ledger, tasks, heat, count: period.length,
    avg: mean(period.map(measured)), yesterday: yesterday.length ? mean(yesterday.map(measured)) : null,
    curve: curve(period.filter(l => l.localDate === day), rhythm, day === today ? hour * 60 + minute : 1440, daily.at(-1)?.sleep, user.timezone),
    events: period.filter(l => l.localDate === day).map(l => ({
      time: time.format(l.createdAt), title: manual(l) ? "校准" : String(note(l).title ?? "专注"), value: l.overallAfter,
    })),
  };
}
export type EnergyReport = Awaited<ReturnType<typeof energyReport>>;

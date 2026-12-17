import type { Prisma, PrismaClient, User } from "@prisma/client";
import type { Calibration, Energy, EnergyReceipt, Feedback, Rhythm } from "@lifeos/contracts/energy";
import { CalibrationSchema, EnergyProfileSchema } from "@lifeos/contracts/energy";
import { baseline, project, presets, initialProfile, calibrate, dimensions, isCore, overall, settle } from "./energy";

type Tx = Prisma.TransactionClient;
type Snapshot = Pick<User, "energyMind" | "energyBody" | "energyDrive" | "energyUpdatedAt" | "timezone" | "energySleepDate" | "energySleepQuality" | "energyChronotypeJson">;
export const snapshotSelect = {
  energyChronotypeJson: true, energySleepQuality: true, timezone: true, energyMind: true, energyBody: true, energyDrive: true,
  energyUpdatedAt: true, energySleepDate: true,
} as const;

export function energyClock(user: Snapshot, now: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: user.timezone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const local = (date: Date) => {
    const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]));
    const localDate = [parts.year, parts.month, parts.day].join("-");
    const hourSlot = Number(parts.hour);
    const day = hourSlot >= 4 ? localDate : new Date(Date.parse(localDate) - 86400000).toISOString().slice(0, 10);
    return { day, localDate, hourSlot, minute: hourSlot * 60 + Number(parts.minute) };
  };
  const clock = local(now);
  const last = local(user.energyUpdatedAt);
  const rhythm = parseRhythm(user.energyChronotypeJson);
  const sleep = user.energySleepDate === clock.day ? user.energySleepQuality : null;
  const predicted = baseline(clock.minute, sleep, rhythm.offsets);
  const current = last.day === clock.day
    ? project({ mind: user.energyMind, body: user.energyBody, drive: user.energyDrive },
        baseline(last.minute, sleep, rhythm.offsets), predicted)
    : predicted;
  return { ...clock, current, sleep, rhythm, sleepDue: clock.hourSlot >= 4 && user.energySleepDate !== clock.localDate };
}

export function parseRhythm(json: string): Rhythm {
  try {
    const data = JSON.parse(json);
    if (data?.offsets && data?.costs) return data;
  } catch { /* An older or empty profile uses the default rhythm. */ }
  return { month: "", costs: {}, offsets: {} };
}

// All energy writers serialize on the same user. Never wait on an LLM inside this transaction.
async function lockSnapshot(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: snapshotSelect });
  const now = new Date();
  return { ...energyClock(user, now), now, userId };
}

const beforeFields = (e: Energy) => ({ mindBefore: e.mind, bodyBefore: e.body, driveBefore: e.drive });
const afterFields = (e: Energy) => ({ mindAfter: e.mind, bodyAfter: e.body, driveAfter: e.drive, overallAfter: overall(e) });
const snapshot = (e: Energy, now: Date) => ({ energyMind: e.mind, energyBody: e.body, energyDrive: e.drive, energyUpdatedAt: now });

async function record(tx: Tx, state: Awaited<ReturnType<typeof lockSnapshot>>, after: Energy,
  event: { source: string; sourceId?: string; note: string; sleepQuality?: string }) {
  const { userId, current, localDate, hourSlot, now } = state;
  const predicted = event.source.endsWith("_complete") ? after : current;
  await tx.user.update({
    where: { id: userId },
    data: {
      ...snapshot(after, now),
      ...(event.sleepQuality && { energySleepQuality: event.sleepQuality, energySleepDate: localDate }),
    },
    select: { id: true },
  });
  return tx.energyLog.create({ data: {
    userId, localDate, hourSlot, source: event.source, sourceId: event.sourceId, note: event.note, createdAt: now,
    ...beforeFields(current), ...afterFields(after),
    predictedMind: predicted.mind, predictedBody: predicted.body, predictedDrive: predicted.drive,
  } });
}

export async function calibrateEnergy(db: PrismaClient, userId: string, input: Calibration) {
  return db.$transaction(async tx => {
    const state = await lockSnapshot(tx, userId);
    const patch = { ...input };
    if (!state.sleepDue) delete patch.sleepQuality;
    if (!Object.keys(patch).length) return;
    const next = calibrate(state.current, patch);
    await record(tx, state, next, {
      source: patch.sleepQuality ? "morning_checkin" : "manual_calibrate",
      sleepQuality: patch.sleepQuality, note: JSON.stringify(patch),
    });
  });
}

export async function settleTaskEnergy(tx: Tx, userId: string, taskId: string): Promise<EnergyReceipt | null> {
  const state = await lockSnapshot(tx, userId);
  const prior = await tx.energyLog.findFirst({
    where: { userId, source: "task_complete", sourceId: taskId }, select: { id: true },
  });
  if (prior) return null;
  const task = await tx.task.findFirstOrThrow({ where: { id: taskId, userId } });
  const profile = EnergyProfileSchema.parse(task);
  const next = settle(state.current, profile);
  const log = await record(tx, state, next, {
    source: "task_complete", sourceId: taskId, note: JSON.stringify({ ...profile, areaId: task.areaId, title: task.title, energySource: task.energySource }),
  });
  return {
    logId: log.id, taskId, title: task.title, core: isCore(profile),
    redLine: dimensions.some(k => next[k] < 30 && state.current[k] >= 30),
  };
}

export async function applyFeedback(db: PrismaClient, userId: string, taskId: string, logId: string, feedback: Feedback, source: "task_complete" | "focus_complete" = "task_complete") {
  return db.$transaction(async tx => {
    const state = await lockSnapshot(tx, userId);
    const log = await tx.energyLog.findFirst({ where: { userId, id: logId, source, sourceId: taskId } });
    if (!log || !log.note || log.feedback) return null;
    const profile = EnergyProfileSchema.parse(JSON.parse(log.note));
    const start = { mind: log.mindBefore, body: log.bodyBefore, drive: log.driveBefore };
    let next = settle(start, profile, feedback);
    const redLine = dimensions.some(k => next[k] < 30 && start[k] >= 30);
    await tx.energyLog.update({ where: { id: log.id }, data: { feedback, ...afterFields(next) } });
    // A quick second completion or manual anchor can arrive while the 4s prompt is open.
    // Replay those changes against the corrected value, preserving explicit anchors and clamping.
    const sameDay = (log.hourSlot >= 4 ? log.localDate :
      new Date(Date.parse(log.localDate) - 86400000).toISOString().slice(0, 10)) === state.day;
    if (sameDay && feedback !== "normal") {
      const later = await tx.energyLog.findMany({
        where: { userId, OR: [{ createdAt: { gt: log.createdAt } }, { createdAt: log.createdAt, id: { gt: log.id } }] },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      let original = { mind: log.mindAfter, body: log.bodyAfter, drive: log.driveAfter };
      for (const event of later) {
        if (!event.note) continue;
        const before = project(next, original, { mind: event.mindBefore, body: event.bodyBefore, drive: event.driveBefore });
        original = { mind: event.mindAfter, body: event.bodyAfter, drive: event.driveAfter };
        const input = JSON.parse(event.note);
        next = event.source.endsWith("_complete")
          ? settle(before, EnergyProfileSchema.parse(input), event.feedback as Feedback ?? "normal")
          : calibrate(before, CalibrationSchema.parse(input));
        await tx.energyLog.update({ where: { id: event.id }, data: { ...beforeFields(before), ...afterFields(next) } });
      }
      await tx.user.update({ where: { id: userId }, data: snapshot(project(next, original, state.current), state.now), select: { id: true } });
    }
    const previous = await tx.energyLog.findFirst({
      where: { userId, source: "task_complete", createdAt: { lt: log.createdAt } }, orderBy: { createdAt: "desc" },
    });
    const abnormal = feedback === "tired" || redLine || (feedback === "great" && !!previous?.feedback && previous.feedback !== "normal");
    return { abnormal };
  });
}

export async function settleRoutineEnergy(tx: Tx, userId: string, id: string, title: string, area?: string) {
  const state = await lockSnapshot(tx, userId);
  // Timed containers delegate the energy cost to their scheduled tasks.
  const attached = await tx.task.findFirst({
    where: { userId, routineId: id, scheduledDate: state.localDate, status: { not: "CANCELED" } },
    select: { id: true },
  });
  if (attached) return;
  const profile = initialProfile(title, area);
  await record(tx, state, settle(state.current, profile), {
    source: "routine_complete", sourceId: id, note: JSON.stringify({ ...profile, title }),
  });
}

export function settleFocus(db: PrismaClient, userId: string, deadline: number, minutes: number) {
  return db.$transaction(async tx => {
    const state = await lockSnapshot(tx, userId);
    const sourceId = String(deadline);
    const prior = await tx.energyLog.findFirst({ where: { userId, source: "focus_complete", sourceId } });
    const profile = { ...presets.heavy, estimatedMinutes: minutes, mindDelta: -Math.min(40, Math.ceil(minutes / 2)) };
    const log = prior ?? await record(tx, state, settle(state.current, profile), {
      source: "focus_complete", sourceId, note: JSON.stringify(profile),
    });
    return { logId: log.id, taskId: sourceId, title: `${minutes} 分钟专注`, core: true, redLine: false, focus: true };
  });
}

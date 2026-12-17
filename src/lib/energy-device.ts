import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./prisma";
import { energyToday } from "./energy-server";
import { decodeNotes, routineMatchesDate } from "./routine-schedule";
import { isCore } from "@lifeos/domain/energy";

export const secret = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export async function issueDevice(userId: string) {
  const code = secret();
  const now = new Date();
  await prisma.desktopCompanionToken.deleteMany({ where: { userId, exchangeExpiresAt: { lte: now } } });
  await prisma.desktopCompanionToken.create({ data: {
    id: digest(code), userId, deviceName: "macOS 桌宠", exchangeExpiresAt: new Date(now.getTime() + 90000),
  } });
  return code;
}

export async function exchangeDevice(code: string) {
  const token = secret();
  const used = await prisma.desktopCompanionToken.updateMany({
    where: { id: digest(code), revokedAt: null, exchangeExpiresAt: { gt: new Date() } },
    data: { id: digest(token), exchangeExpiresAt: null, lastSeenAt: new Date() },
  });
  return used.count === 1 ? token : null;
}

export async function deviceUser(req: Request) {
  const match = /^Bearer ([\w-]{43})$/.exec(req.headers.get("authorization") ?? "");
  if (!match) return null;
  const id = digest(match[1]);
  const device = await prisma.desktopCompanionToken.findFirst({
    where: { id, exchangeExpiresAt: null, revokedAt: null }, select: { userId: true, lastSeenAt: true },
  });
  if (!device) return null;
  if (!device.lastSeenAt || Date.now() - device.lastSeenAt.getTime() > 60000) {
    await prisma.desktopCompanionToken.updateMany({ where: { id, revokedAt: null }, data: { lastSeenAt: new Date() } });
  }
  return device.userId;
}

export async function deviceSnapshot(userId: string) {
  const [data, user] = await Promise.all([
    energyToday(userId), prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { preferences: true } }),
  ]);
  const scheduled = data.candidates.filter(t => t.scheduledDate === data.localDate);
  const routines = await prisma.routine.findMany({
    where: { userId, archived: false, id: { in: scheduled.flatMap(t => t.routineId ? [t.routineId] : []) } },
    select: { id: true, notes: true, daysOfWeek: true },
  });
  const toMinutes = (s: string) => Number(s.slice(0,2)) * 60 + Number(s.slice(3));
  const active = scheduled.find(t => {
    const routine = routines.find(r => r.id === t.routineId);
    const meta = routine && routineMatchesDate(routine, data.localDate) && decodeNotes(routine.notes).meta;
    const start = meta ? toMinutes(meta.startTime) : t.scheduledStart;
    const end = meta ? toMinutes(meta.endTime) : t.scheduledEnd;
    return start != null && end != null && start <= data.minute && data.minute < end;
  });
  const heavy = scheduled.filter(t => t.mindDelta <= -20 || t.bodyDelta <= -20);
  return {
    current: data.current, overall: data.overall, minute: data.minute, lastCompletion: data.lastCompletion,
    coreRemaining: data.candidates.some(isCore), todayCore: data.todayCore,
    heavy: digest(JSON.stringify(heavy.map(t => [t.id, t.routineId, t.scheduledStart]).sort())), heavyCount: heavy.length,
    top3: data.top3.map(r => data.candidates.find(t => t.id === r.id)?.title),
    active: active?.title ?? null, quiet: JSON.parse(user.preferences || "{}")?.companion?.energyQuiet === true,
  };
}

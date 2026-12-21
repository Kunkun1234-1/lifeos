import type { CatContext } from "@/lib/ai-types";
import { energyToday } from "@/lib/energy-server";
import { prisma } from "@/lib/prisma";
import { formatYMDInTz } from "@/lib/date";
import { routineMatchesDate, decodeNotes } from "@/lib/routine-schedule";

const clock = (n: number) => [Math.floor(n / 60), n % 60].map(v => String(v).padStart(2, "0")).join(":");
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const title = (s: string) => s.replace(/\s+/g, " ").slice(0, 100);

// A focused lookup (for example, a single note) only needs the local date,
// not unrelated task names, appointment titles and energy scores.
export async function catClock(userId: string) {
  const { timezone } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const now = new Date();
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(now);
  return { time: formatYMDInTz(now, timezone) + " " + time + " " + timezone };
}

export async function catContext(userId: string, snapshot?: Awaited<ReturnType<typeof energyToday>>): Promise<CatContext> {
  const day = snapshot ?? await energyToday(userId);
  const { localDate, minute, current, candidates } = day;
  const [routines, awaitingReview] = await Promise.all([prisma.routine.findMany({
    where: { userId, archived: false, completions: { none: { date: localDate } } },
    select: { id: true, title: true, notes: true, daysOfWeek: true },
  }), prisma.task.count({ where: { userId, status: "REVIEW" } })]);
  // Read only the structured clock fields. Never send private notes or raw records.
  const slots = new Map<string, { start: number; end: number; title: string }>();
  for (const r of routines) {
    if (!routineMatchesDate(r, localDate) || day.coveredRoutines.includes(r.id)) continue;
    const meta = decodeNotes(r.notes).meta;
    if (meta) slots.set(r.id, { start: minutes(meta.startTime), end: minutes(meta.endTime), title: title(r.title) });
  }
  const dates = new Intl.DateTimeFormat("en-CA", { timeZone: day.timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const isNow = (slot: { start: number; end: number }) => slot.start <= minute && minute < slot.end;
  const tasks = candidates.map(t => {
    const scheduled = t.scheduledDate === localDate;
    const slot = !scheduled ? null : t.routineId ? slots.get(t.routineId)
      : t.scheduledStart != null && t.scheduledEnd != null ? { start: t.scheduledStart, end: t.scheduledEnd } : null;
    const rank = day.top3.findIndex(p => p.id === t.id);
    const due = t.dueAt ? dates.format(t.dueAt) : "";
    const ongoing = t.status === "IN_PROGRESS";
    const score = slot && isNow(slot) ? 100 : ongoing ? 80 : due && due <= localDate ? 70 :
      scheduled ? 60 : rank >= 0 ? 50 - rank : t.scheduledDate && t.scheduledDate > localDate ? -1 : 4 - t.priority;
    const detail = [
      slot && isNow(slot) ? "当前时段" : ongoing ? "进行中" : "待办",
      ["", "高优先级", "普通", "低优先级"][t.priority], t.estimatedMinutes + " 分钟",
      due && (due === localDate ? "今天截止" : due + " 截止"),
      slot ? clock(slot.start) + "–" + clock(slot.end) : t.scheduledDate,
      rank >= 0 && "精力推荐 " + (rank + 1),
    ].filter(Boolean).join(" · ");
    return { score, id: t.id, title: title(t.title), detail };
  }).sort((a, b) => b.score - a.score);
  return {
    time: localDate + " " + clock(minute) + " " + day.timezone,
    energy: "精力 " + day.overall + "% · 思维 " + current.mind + " · 身体 " + current.body + " · 动力 " + current.drive + (day.needsRecovery ? " · 建议休息" : ""),
    tasks: tasks.slice(0, 6).map(({ id, title, detail }) => ({ id, title, detail })),
    schedule: [...slots.values()].filter(s => s.end > minute).sort((a, b) => a.start - b.start).slice(0, 5)
      .map(s => clock(s.start) + "–" + clock(s.end) + " " + s.title + (isNow(s) ? "（当前时段）" : "")),
    progress: "今天完成 " + day.todayCore + " 项核心任务，共有 " + (candidates.length + awaitingReview) + " 项未完成任务（含 " + awaitingReview + " 项待验收）",
  };
}

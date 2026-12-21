import { z } from "zod";
import { addDaysYMD, dayOfWeek } from "@/lib/date";
import { decodeNotes, encodeNotes, isScheduleDate, validScheduleRange } from "@/lib/routine-schedule";
import { maskQuoted, quoted } from "./phrases";

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const calendarSlot = z.object({
  startTime: clock, endTime: z.union([clock, z.literal("24:00")]),
  kind: z.enum(["single", "recurring"]), date: z.string().date().optional(),
  startDate: z.string().date().optional(), endDate: z.string().date().optional(),
  note: z.string().max(1600).optional(),
}).refine(slot => slot.startTime < slot.endTime &&
  (slot.kind === "single" ? !!slot.date && !slot.startDate && !slot.endDate :
    !slot.date && validScheduleRange(slot.startDate ?? "", slot.endDate ?? "")), "请核对日程日期和起止时间");

type Args = Record<string, unknown>;
// Keep the same metadata format as the calendar editor, including the flag
// that separates actual events from the ideal timetable.
export function normalizeSchedule(tool: string, raw: Args) {
  if (tool !== "create_routine" && tool !== "update_routine") return raw;
  if (tool === "update_routine" && raw.schedule === undefined && raw.notes === undefined) return raw;
  const notes = typeof raw.notes === "string" ? raw.notes : "";
  const slot = calendarSlot.parse(raw.schedule ?? decodeNotes(notes).meta);
  const args = { ...raw };
  if (slot.kind === "recurring") {
    // Accept both common model spellings, but never silently choose between
    // two conflicting schedules or let a missing value default to every day.
    const nested = (raw.schedule as Args | null | undefined)?.daysOfWeek;
    const days = z.array(z.number().int().min(0).max(6)).min(1).max(7);
    const normalize = (value: unknown) => [...new Set(days.parse(value))].sort();
    if (nested === undefined && raw.daysOfWeek === undefined) throw new Error("重复日程请提供 daysOfWeek，0 是周日");
    const selected = normalize(nested === undefined ? raw.daysOfWeek : nested);
    if (nested !== undefined && raw.daysOfWeek !== undefined && selected.join() !== normalize(raw.daysOfWeek).join()) {
      throw new Error("两组重复日期不一致，请核对星期。");
    }
    args.daysOfWeek = selected;
  }
  delete args.schedule;
  args.notes = encodeNotes({ ...slot, __lifeosSchedule: true, purpose: "calendar" });
  if (slot.kind === "single") args.daysOfWeek = [dayOfWeek(slot.date!)];
  return args;
}

function parseClock(value: string, period: string) {
  const match = value.match(/^(\d{1,2})(?:[:：](\d{2})|点(半|\d{1,2}分?)?)$/);
  if (!match) return;
  let hour = Number(match[1]);
  const minute = match[3] === "半" ? 30 : Number(match[2] ?? match[3]?.replace("分", "") ?? 0);
  if (hour < 12 && /下午|晚上|中午/.test(period)) hour += 12;
  if (hour === 12 && /凌晨/.test(period)) hour = 0;
  if (hour > 24 || minute > 59 || (hour === 24 && minute > 0)) return;
  return hour * 60 + minute;
}
const time = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");

// Only accept plain titles after an explicit range and a creation phrase.
// Never fill in missing start or end times.
function scheduleTitle(raw: string, range: string) {
  const [title, extra] = quoted(raw);
  if (extra) return;
  const text = maskQuoted(raw).trim().replace(/[。！!]+$/, "");
  const compact = text.replace(/\s/g, "");
  const prefix = /^(?:请你|请|帮我|给我|我想|在|从|安排|新增|新建|添加|创建|一个|一项|一条|日程|任务|待办|排个|加个|加一个|[，,:：])+/;
  if (title) {
    const phrase = compact.includes(range + "的") ? range + "的" : range;
    return compact.replace(phrase, "").replace(prefix, "") ? undefined : title;
  }
  if (!/安排|新建|新增|添加|创建|排个|加个/.test(text)) return;
  const position = compact.indexOf(range);
  if (position < 0 || compact.slice(0, position).replace(prefix, "")) return;
  const tail = compact.slice(position + range.length).replace(/^的/, "").replace(prefix, "").replace(/^(?:的|叫做|叫|名为)/, "");
  if (!tail || /[「」《》“”"、，,;；。!?？！]|明天|今天|后天|优先级|截止|每天|每周|重复|提醒|并且|然后|再给|修改|删除|取消|推迟|提前|第[一二三四五六七八九\d]|\d[点时]|:\d\d/.test(tail)) return;
  // Restore internal spaces, including in English titles.
  for (let i = text.length - 1, left = tail.length; i >= 0; i--) {
    if (!/\s/.test(text[i]) && --left === 0) return text.slice(i).trim();
  }
}

export function timedCreation(question: string, today: string) {
  const text = maskQuoted(question).replace(/\s/g, "");
  const range = text.match(/(今天|今日|明天|明日|后天|\d{4}-\d{2}-\d{2})(凌晨|早上|上午|中午|下午|晚上)?(\d{1,2}(?:[:：]\d{2}|点(?:半|\d{1,2}分?)?))(?:到|至|[-~～—–])(凌晨|早上|上午|中午|下午|晚上)?(\d{1,2}(?:[:：]\d{2}|点(?:半|\d{1,2}分?)?))/);
  if (!range) return;
  const title = scheduleTitle(question, range[0]);
  if (!title || title.length > 200) return;
  const scheduledDate = range[1].includes("-") ? range[1] : addDaysYMD(today, range[1] === "后天" ? 2 : range[1].startsWith("明") ? 1 : 0);
  const scheduledStart = parseClock(range[3], range[2] || "");
  const scheduledEnd = parseClock(range[5], range[4] || range[2] || "");
  if (!isScheduleDate(scheduledDate) || scheduledStart == null || scheduledEnd == null || scheduledEnd <= scheduledStart) return;
  return /任务|待办/.test(text)
    ? { tool: "create_task", args: { title, schedule: { scheduledDate, scheduledStart, scheduledEnd } } }
    : { tool: "create_routine", args: { title, schedule: {
      kind: "single", date: scheduledDate, startTime: time(scheduledStart), endTime: time(scheduledEnd),
    } } };
}

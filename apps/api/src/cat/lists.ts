import type { CatRecord, CatTurn } from "@/lib/ai-types";
import { addDaysYMD, formatYMDInTz } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { decodeNotes, routineMatchesDate } from "@/lib/routine-schedule";
import { assistantPage } from "@/lib/assistant-pages";
import { PAGE_SIZE } from "./knowledge";
import { accessFor, type Module } from "./scope";
import { run, tools } from "./tools";

const names: Record<string, string> = {
  TODO: "待办", IN_PROGRESS: "进行中", REVIEW: "待验收", DONE: "已完成", CANCELED: "已取消",
  active: "进行中", done: "已完成", paused: "已暂停", idea: "构想", archived: "已归档",
  open: "待决定", decided: "已决定", reviewed: "已复盘",
};
type ListRow = {
  id: string; title?: string; name?: string; objective?: string; status?: string; priority?: number;
  dueDate?: string; scheduledDate?: string; completedAt?: string; notes?: string; daysOfWeek?: string;
  completedToday?: boolean; ticks?: { date: string }[]; direction?: string; taskCount?: number; taskDoneCount?: number;
};
const listTools = {
  tasks: "list_tasks", habits: "list_habits", routines: "list_routines", projects: "list_projects",
  goals: "list_goals", areas: "list_areas", decisions: "list_decisions", principles: "list_principles",
};

export function listRequest(topic: string) {
  const access = accessFor(topic);
  const key = [...access.selected][0];
  if (access.action || access.selected.size !== 1 || !Object.hasOwn(listTools, key)) return;
  const text = topic.trim()
    .replace(/^(?:请问|请|我想知道|我想看看|我想看|我想|麻烦|你|给我|帮我|告诉我|查看|查询|看一下|看看|查一下|查查|查|列出|列一下|显示|展示|下|一下|\s)+/, "")
    .replace(/待办事项|待处理事项|代办/g, "待办")
    .replace(/没(?:有)?打卡/g, "未打卡")
    .replace(/[！!。？?\s]+$/g, "");
  // Never present an approximate unfiltered list as the answer to a
  // complex request. Only the simple filters below have local semantics.
  const rest = text.replace(/每日|今天|今日|明天|明日|后天|昨天|现在|当前|目前|所有|全部|正在|进行中|没完成|未完成|已完成|已取消|待验收|高优先级|低优先级|未打卡|已打卡|安排|计划|人生|成长|待办|任务|目标|项目|日程|行程|日历|习惯|领域|原则|决策|列表|清单|记录|都|有|哪[些个]|什么|还|我|的|了|吗|呢|[？?\s]/g, "");
  if (rest) return;
  const day = text.match(/今天|今日|明天|明日|后天|昨天/)?.[0];
  if (day && !["tasks", "routines", "habits"].includes(key)) return;
  if (day && key === "habits" && !/今天|今日/.test(day)) return;
  const status = /未完成|没完成/.test(text) ? "open" : /已完成/.test(text) ? "DONE" :
    /进行中/.test(text) ? "IN_PROGRESS" : /待验收/.test(text) ? "REVIEW" :
      /已取消/.test(text) ? "CANCELED" : /待办/.test(text) ? "TODO" : undefined;
  if (status && !["tasks", "goals", "projects"].includes(key)) return;
  const priority = /高优先级/.test(text) ? 1 : /低优先级/.test(text) ? 3 : undefined;
  if (priority && key !== "tasks") return;
  return { key: key as keyof typeof listTools, day, status, priority, tick: /未打卡/.test(text) ? false : /已打卡/.test(text) ? true : undefined };
}

function describe(key: Module, row: ListRow, localDate: (iso: string) => string, today: string, day?: string): CatRecord {
  const detail: string[] = [];
  if (row.status && Object.hasOwn(names, row.status)) detail.push(names[row.status]);
  if (key === "tasks") {
    if (row.priority === 1) detail.push("高优先级");
    if (row.scheduledDate) detail.push(row.scheduledDate + " 排期");
    if (row.dueDate) detail.push(localDate(row.dueDate) + " 截止");
  }
  if (key === "routines") {
    const meta = decodeNotes(row.notes).meta;
    if (meta) detail.push((meta.date ? meta.date + " " : "") + meta.startTime + "–" + meta.endTime);
    if ((!day || day === today) && row.completedToday) detail.push("今天已完成");
  }
  if (key === "habits") detail.push(row.ticks?.some(t => t.date === today) ? "今天已打卡" : "今天未打卡");
  if (key === "projects" && row.taskCount) detail.push("任务 " + (row.taskDoneCount ?? 0) + "/" + row.taskCount);
  const quickAction = key === "tasks" && ["TODO", "IN_PROGRESS", "REVIEW"].includes(row.status ?? "") ? "complete" :
    key === "habits" && row.direction !== "both" && !row.ticks?.some(t => t.date === today) ? "tick" : undefined;
  return { module: key, id: row.id, title: row.title ?? row.objective ?? row.name ?? "未命名", detail: detail.join(" · "), quickAction };
}

export async function directList(userId: string, question: string, topic: string, previousOffset?: number): Promise<CatTurn | undefined> {
  const request = listRequest(topic);
  if (!request) return;
  const { key, status, priority, day, tick } = request;
  const tool = tools.find(t => t.name === listTools[key])!;
  const [records, user] = await Promise.all([
    run(userId, tool, {}),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } }),
  ]);
  if (!Array.isArray(records)) return;
  const localDate = (iso: string) => formatYMDInTz(new Date(iso), user.timezone);
  const today = formatYMDInTz(new Date(), user.timezone);
  const date = day ? addDaysYMD(today, day === "昨天" ? -1 : day === "后天" ? 2 : /明/.test(day) ? 1 : 0) : undefined;
  const rows = (records as ListRow[]).filter(row => {
    if (priority && row.priority !== priority) return false;
    if (key === "tasks") {
      if (status === "open" ? ["DONE", "CANCELED"].includes(row.status ?? "") : status && row.status !== status) return false;
      if (date) {
        if (status === "DONE") return row.completedAt && localDate(row.completedAt) === date;
        return row.scheduledDate === date || (row.dueDate && localDate(row.dueDate) === date);
      }
    }
    if (key === "routines" && date) return routineMatchesDate(row, date);
    if (key === "habits" && tick !== undefined) return row.ticks?.some(t => t.date === today) === tick;
    if (key === "goals" || key === "projects") {
      if (status === "DONE") return row.status === "done";
      if (status === "IN_PROGRESS") return row.status === "active";
      if (status === "open") return row.status !== "done" && row.status !== "archived";
    }
    return true;
  });
  if (key === "tasks" && !status) rows.sort((a, b) => Number(["DONE", "CANCELED"].includes(a.status!)) - Number(["DONE", "CANCELED"].includes(b.status!)));
  const total = rows.length;
  const wanted = previousOffset == null ? 0 : previousOffset + (/上|前/.test(question) ? -PAGE_SIZE : PAGE_SIZE);
  const offset = Math.max(0, Math.min(wanted, Math.floor((total - 1) / PAGE_SIZE) * PAGE_SIZE));
  const page = rows.slice(offset, offset + PAGE_SIZE).map(row => describe(key, row, localDate, today, date));
  const title = assistantPage(key)!.name;
  const scope = date && key === "tasks" ? (status === "DONE" ? day + "完成的任务" : day + "排期或截止的任务") : (day ?? "") + title;
  const visible = total > page.length ? "，当前显示第 " + (offset + 1) + "–" + (offset + page.length) + " 项" : "";
  return { question, personal: true, localFact: true, destination: key, sources: [title], records: page,
    answer: total ? scope + "共 " + total + " 项" + visible + "。" : scope + "没有匹配的记录。",
    listing: { query: topic, offset, total } };
}

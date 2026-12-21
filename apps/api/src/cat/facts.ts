import type { CatTurn } from "@/lib/ai-types";
import { prisma } from "@/lib/prisma";
import { addDaysYMD, formatYMDInTz } from "@/lib/date";
import { monthKey, monthWindow } from "@/lib/finance";
import { money } from "./balance";

const statuses = {
  未完成: ["TODO", "IN_PROGRESS", "REVIEW"],
  待办: ["TODO"],
  进行中: ["IN_PROGRESS"],
  待验收: ["REVIEW"],
  已完成: ["DONE"],
  已取消: ["CANCELED"],
  全部: ["TODO", "IN_PROGRESS", "REVIEW", "DONE"],
};
type Status = keyof typeof statuses;
export function taskCountRequest(text: string) {
  const q = text.normalize("NFKC").replace(/[\s,。!?]/g, "")
    .replace(/^(?:猫猫)?(?:请问|请)?(?:帮我|给我)?(?:查询|看看|查看|查一下|查下|统计一下|告诉我)?/, "")
    .replace(/(?:只回答数量|只说数字|只回复数字|呢|呀|吧)$/, "");
  if (!/多少|几[个项条]|数量|总数/.test(q) || !/任务|待办/.test(q)) return null;
  const state = q.match(/未完成|没完成|没做完|待办|进行中|待验收|已完成|完成了|已取消|全部|所有/g) ?? [];
  if (state.length > 1 || /未完成了/.test(q)) return null;
  const rest = q.replace(/未完成|没完成|没做完|待办|进行中|待验收|已完成|完成了|已取消|全部|所有|任务|今天|今日|昨天|明天|安排|截止|到期|目前|现在|总共|一共|多少|数量|总数|还剩|剩下|还有|[我有的几项个条是]/g, "");
  if (rest) return null;
  const status: Status = state[0] === "完成了" ? "已完成" : state[0] === "所有" ? "全部" :
    state[0] && Object.hasOwn(statuses, state[0]) ? state[0] as Status :
    state.length || /还有|还剩|剩下/.test(q) ? "未完成" : "全部";
  const day = q.match(/今天|今日|昨天|明天/g) ?? [];
  if ((/安排/.test(q) && /截止|到期/.test(q)) || day.length > 1 || (!day.length && /安排|截止|到期/.test(q))) return null;
  return { status, day: day[0], due: /截止|到期/.test(q), scheduled: /安排/.test(q) };
}

async function taskCount(userId: string, request: NonNullable<ReturnType<typeof taskCountRequest>>) {
  const { status, day, due, scheduled } = request;
  const where = { userId, status: { in: statuses[status] } };
  if (!day) return (status === "全部" ? "全部任务（不含已取消）" : status + "任务") + "共 " + await prisma.task.count({ where }) + " 项。";
  const { timezone } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const date = addDaysYMD(formatYMDInTz(new Date(), timezone), day === "昨天" ? -1 : day === "明天" ? 1 : 0);
  const completed = status === "已完成" && !due && !scheduled;
  // Bound the database scan to neighbouring UTC days, then compare civil dates
  // in the account timezone so DST transitions don't shift task counts.
  const near = { gte: new Date(addDaysYMD(date, -1)), lt: new Date(addDaysYMD(date, 2)) };
  const rows = await prisma.task.findMany({
    where: { ...where, ...(completed ? { completedAt: near } : { OR: [{ scheduledDate: date }, { dueDate: near }] }) },
    select: { dueDate: true, scheduledDate: true, completedAt: true },
  });
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const count = rows.filter(t => completed ? t.completedAt && local.format(t.completedAt) === date :
    (!due && t.scheduledDate === date) || (!scheduled && t.dueDate && local.format(t.dueDate) === date)).length;
  const scope = completed ? "完成" : (due ? "截止" : scheduled ? "排期" : "排期或截止") + "的" + (status === "全部" ? "" : status);
  return day + scope + "任务共 " + count + " 项。";
}

export function monthRequest(text: string) {
  const q = text.normalize("NFKC").replace(/[\s,。!?]/g, "");
  return q.match(/^(?:请|请问)?(?:帮我)?(?:查一下|查询|看看|统计一下)?我?的?(本月|这个月|上月|上个月)我?的?(?:一共|总共|总)?(花了|花费|支出|消费|收入|退款|收支)(?:了|是|有|合计|总计|总额)*(?:多少|多少钱|多少元|情况)?$/);
}

export async function monthlyAmount(userId: string, period: string, kind: string) {
  const now = new Date();
  const month = new Date(now.getFullYear(), now.getMonth() - Number(period.startsWith("上")), 1);
  const { start, end } = monthWindow(month);
  const plan = await prisma.walletMonthlyPlan.findFirst({
    where: { userId, month: { lte: monthKey(now) } }, orderBy: { month: "desc" }, select: { initialized: true },
  });
  if (!plan?.initialized) return "钱包还没有初始化，请先到资产页设置初始余额。";
  const types = kind === "收支" ? ["income", "expense", "refund"] as const :
    [kind === "收入" ? "income" : kind === "退款" ? "refund" : "expense"] as const;
  const rows = await prisma.walletTransaction.groupBy({
    by: ["type", "currencyCode"], where: { userId, occurredAt: { gte: start, lt: end }, type: { in: [...types] } },
    _sum: { amountCents: true },
  });
  const labels = { income: "收入", expense: "支出（未扣退款）", refund: "退款" };
  const totals = types.map(type => {
    const amounts = rows.filter(r => r.type === type).map(r =>
      money(r._sum.amountCents ?? 0, r.currencyCode));
    return labels[type] + " " + (amounts.join("、") || "0.00");
  });
  if (kind === "收支") {
    const net = new Map<string, number>();
    for (const { type, currencyCode, _sum } of rows) {
      if (type !== "expense" && type !== "refund") continue;
      const cents = (_sum.amountCents ?? 0) * (type === "refund" ? -1 : 1);
      net.set(currencyCode, (net.get(currencyCode) ?? 0) + cents);
    }
    totals.push("支出减当月退款 " + ([...net].map(([currency, cents]) => money(cents, currency)).join("、") || "0.00"));
  }
  return monthKey(month) + " " + totals.join("，") + "。";
}

// Complete counts and sums come from the account, never the truncated model preview.
export async function factReply(userId: string, question: string, topic: string): Promise<CatTurn | null> {
  const tasks = taskCountRequest(topic);
  const month = monthRequest(topic);
  if (!tasks && !month) return null;
  const turn = { question, personal: true, localFact: true };
  try {
    const answer = tasks ? await taskCount(userId, tasks) : await monthlyAmount(userId, month![1], month![2]);
    return { ...turn, answer, sources: [tasks ? "任务统计" : answer.includes("初始化") ? "钱包设置" : "账本流水"] };
  } catch {
    return { ...turn, answer: "这次没能读取统计数据，请稍后重试。" };
  }
}

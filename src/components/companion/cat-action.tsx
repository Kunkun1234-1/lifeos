import type { CatAction } from "@/lib/ai-types";
import { assistantPage } from "@/lib/assistant-pages";
import { useCompanionStore } from "@/stores/companion";
import Link from "next/link";
import { decodeNotes } from "@/lib/routine-schedule";
import styles from "./cat-chat.module.css";

const fields: Record<string, string> = {
  text: "追加内容", direction: "方向", toggle: "重复时撤销", itemId: "委托", movedTaskId: "移动任务", movedStatus: "新状态",
  itemKey: "商品编号", quantity: "数量", schedule: "排期", energy: "精力", sleepQuality: "睡眠质量",
  amountCents: "金额", sourcePoolType: "转出", targetPoolType: "转入", type: "类型", currencyCode: "币种",
  necessity: "性质", allocations: "分配", livingCents: "生活费池", savingsCents: "储蓄池", flexibleCents: "自由池",
  livingBalanceCents: "生活费池余额", savingsBalanceCents: "储蓄池余额", flexibleBalanceCents: "自由池余额",
  livingTargetCents: "生活费目标", savingsRateBps: "储蓄率", carryLivingTarget: "沿用生活费目标",
  acknowledgeWarning: "接受资金池变更提醒", occurredAt: "发生时间", counterparty: "交易对象",
  id: "记录 ID", title: "标题", name: "名称", kind: "类别", body: "正文", tags: "标签", pinned: "置顶",
  priority: "优先级", estimatedMinutes: "预计分钟数", note: "备注", notes: "备注", dueDate: "截止时间",
  sourceUrl: "来源链接", coverUrl: "封面", sourceTitle: "来源标题", position: "位置", icon: "图标", author: "作者",
  daysOfWeek: "每周重复", emoji: "图标", target: "目标值", current: "当前值", keyResults: "关键结果",
  energyCategory: "精力类型", mindDelta: "思维变化", bodyDelta: "身体变化", driveDelta: "动力变化",
  class: "职业", visionStatement: "愿景", coreValues: "价值观", identityStatements: "身份", motto: "座右铭",
  birthday: "生日", region: "地区", gender: "性别", avatarUrl: "头像", action: "操作", count: "数量",
  description: "说明", status: "状态", date: "日期", xpReward: "奖励经验", goldReward: "奖励金币",
  areaId: "领域", parentId: "父页面", projectId: "项目", goalId: "目标", milestoneId: "里程碑",
  objective: "目标", mind: "思维", bodyLevel: "身体", drive: "动力", archived: "归档",
  xpPerTick: "每次经验", goldPerTick: "每次金币", frequency: "频率", completed: "完成", periodKey: "周期",
  timeframe: "时间范围", startDate: "开始日期", endDate: "结束日期", confidence: "信心", unit: "单位", krId: "关键结果",
  deliverable: "交付内容", deadline: "截止日期", gemsReward: "奖励宝石", acceptanceCriteria: "验收标准", order: "排序",
  source: "来源", category: "分类", context: "背景", stakes: "影响", options: "选项", preMortem: "失败预演",
  tenTenTen: "长短期影响", principleIds: "参考原则", chosenIndex: "所选项序号", reviewDueAt: "复盘时间", outcome: "结果",
  lessons: "经验教训", rating: "评分", content: "内容", mood: "心情", focus: "重点", imageUrl: "图片网址", tier: "等级",
  costMoneyCents: "账本金额", costGold: "所需金币", inGachaPool: "加入祈愿池", weight: "权重", key: "标识",
  rewardGold: "奖励金币", rewardGems: "奖励宝石", rewardFate: "奖励命运", themeColor: "主题色", startsAt: "开始时间",
  endsAt: "结束时间", missions: "活动任务", bonusXp: "额外经验", bonusGold: "额外金币", bonusGems: "额外宝石",
  bonusFate: "额外命运", missionKey: "活动任务", level: "等级", tasks: "看板任务",
};
const terms: Record<string, string> = {
  transfer: "转账", income: "收入", expense: "支出", living: "生活费池", savings: "储蓄池", flexible: "自由池",
  essential: "必要", optional: "非必要", note: "笔记", folder: "文件夹", TODO: "待办", IN_PROGRESS: "进行中", DONE: "已完成",
  CANCELED: "已取消", REVIEW: "待验收", active: "进行中", paused: "暂停", done: "已完成", archived: "已归档",
  DAILY: "每天", WEEKLY: "每周", MONTHLY: "每月", daily: "每日", weekly: "每周", monthly: "每月",
  highlight: "摘录", quote: "引用", link: "链接", inspiration: "灵感", fulfill: "核销", discard: "丢弃",
};
const receipts = { running: "正在执行…", done: "已执行", cancelled: "已取消", failed: "执行异常", pending: "待确认" };

function display(key: string, value: unknown, currency: unknown): string {
  if (value === null) return "清空";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "number" && key.endsWith("Cents")) {
    return (currency && currency !== "CNY" ? String(currency) + " " : "¥") + (value / 100).toFixed(2);
  }
  if (typeof value === "number" && key.endsWith("Bps")) return value / 100 + "%";
  if (key === "priority") return ["", "高", "中", "低"][Number(value)] || String(value);
  if (key === "direction") return value === "+" || value === "positive" ? "正向" : value === "both" ? "双向" : "负向";
  if (key === "daysOfWeek" && Array.isArray(value)) return value.length === 7 ? "每天" : value.map(d => "周" + "日一二三四五六"[d]).join("、");
  if (key === "notes" && typeof value === "string") {
    const { meta } = decodeNotes(value);
    if (meta) return [meta.date, meta.startDate, meta.endDate, meta.startTime + "–" + meta.endTime, meta.note].filter(Boolean).join(" · ");
  }
  if (key === "schedule" && typeof value === "object" && "scheduledStart" in value && "scheduledEnd" in value && "scheduledDate" in value) {
    const time = (n: number) => [Math.floor(n / 60), n % 60].map(v => String(v).padStart(2,"0")).join(":");
    return value.scheduledDate + " " + time(Number(value.scheduledStart)) + "–" + time(Number(value.scheduledEnd));
  }
  if (typeof value === "object") {
    if (Array.isArray(value) && value.every(s => typeof s === "string")) return value.join("、") || "无";
    if (key === "allocations") return Object.entries(value).map(([k,v]) => fields[k] + " " + display(k, v, currency)).join(" · ");
    return JSON.stringify(value, null, 2);
  }
  if (["type", "kind", "necessity", "sourcePoolType", "targetPoolType", "status", "movedStatus", "action", "frequency"].includes(key)) {
    return Object.hasOwn(terms, String(value)) ? terms[String(value)] : String(value);
  }
  return value === "" ? "（空）" : String(value);
}

export function ActionCard({ action, busy, decide, revise }: {
  action: CatAction; busy: boolean; decide?: (actionId: string, decision: "confirm" | "cancel") => void;
  revise?: () => void;
}) {
  const pending = action.status === "pending";
  const { args } = action;
  const extra = (key: string, value: unknown) => {
    if (key === "id" && action.target) return true;
    if (key === "acknowledgeWarning" || (key === "currencyCode" && value === "CNY")) return true;
    if (!action.tool.startsWith("create_")) return false;
    return value === null || value === "" || key === "pinned" && !value || Array.isArray(value) && !value.length;
  };
  const entries = Object.entries(args);
  const rows = entries.filter(([key, value]) => !extra(key, value));
  const target = action.record && assistantPage(action.record.module, action.record);
  return <section className={styles.card} aria-label={action.title}>
    <div><strong>{action.title}</strong><span role="status">{receipts[action.status]}</span></div>
    {action.target && <b>{action.target}</b>}
    <dl>
      {rows.map(([key, value]) => <div key={key}>
        <dt>{key === "body" && action.tool === "energy_calibrate" ? "身体" : fields[key] ?? key}</dt><dd dir="auto">{action.linked?.[key] ?? display(key, value, action.args.currencyCode)}</dd>
      </div>)}
    </dl>
    {rows.length < entries.length && <details>
      <summary>完整参数</summary>
      <pre>{JSON.stringify(args, null, 2)}</pre>
    </details>}
    {pending && action.warning && <p>{action.warning}</p>}
    {action.steps?.map(step => <ActionCard key={step.id} action={step} busy={busy} />)}
    {action.result && <p>{action.result}</p>}
    {target && <Link href={target.href} prefetch={false} onClick={() => useCompanionStore.getState().setChatOpen(false)}>
      打开{target.name} ↗
    </Link>}
    {pending && decide && <footer>
      <button disabled={busy} onClick={() => decide(action.id, "cancel")}>取消</button>
      {revise && <button disabled={busy} onClick={revise} title="取消这份草案并修改原问题">修改要求</button>}
      <button className={styles.create} disabled={busy} onClick={() => decide(action.id, "confirm")}>确认执行</button>
    </footer>}
  </section>;
}

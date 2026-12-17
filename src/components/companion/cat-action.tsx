import type { CatAction } from "@/lib/ai-types";
import styles from "./cat-chat.module.css";

const fields: Record<string, string> = {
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
};
const terms: Record<string, string> = {
  transfer: "转账", income: "收入", expense: "支出", living: "生活费池", savings: "储蓄池", flexible: "自由池",
  essential: "必要", optional: "非必要", note: "笔记", folder: "文件夹", TODO: "待办", IN_PROGRESS: "进行中", DONE: "已完成",
};
const receipts = { running: "正在执行…", done: "已执行", cancelled: "已取消", failed: "执行异常", pending: "待确认" };

function display(key: string, value: unknown, currency: unknown): string {
  if (value === null) return "清空";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "number" && key.endsWith("Cents")) {
    return (currency && currency !== "CNY" ? String(currency) + " " : "¥") + (value / 100).toFixed(2);
  }
  if (typeof value === "number" && key.endsWith("Bps")) return value / 100 + "%";
  if (typeof value === "object") {
    if (Array.isArray(value) && value.every(s => typeof s === "string")) return value.join("、") || "无";
    if (key === "allocations") return Object.entries(value).map(([k,v]) => fields[k] + " " + display(k, v, currency)).join(" · ");
    return JSON.stringify(value, null, 2);
  }
  if (["type", "kind", "necessity", "sourcePoolType", "targetPoolType", "status"].includes(key)) {
    return Object.hasOwn(terms, String(value)) ? terms[String(value)] : String(value);
  }
  return value === "" ? "（空）" : String(value);
}

export function ActionCard({ action, busy, decide }: {
  action: CatAction; busy: boolean; decide: (actionId: string, decision: "confirm" | "cancel") => void;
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
  return <section className={styles.card} aria-label={action.title}>
    <div><strong>{action.title}</strong><span role="status">{receipts[action.status]}</span></div>
    {action.target && <b>{action.target}</b>}
    <dl>
      {rows.map(([key, value]) => <div key={key}>
        <dt>{key === "body" && action.tool === "energy_calibrate" ? "身体" : fields[key] ?? key}</dt><dd dir="auto">{display(key, value, action.args.currencyCode)}</dd>
      </div>)}
    </dl>
    {rows.length < entries.length && <details>
      <summary>完整参数</summary>
      <pre>{JSON.stringify(args, null, 2)}</pre>
    </details>}
    {pending && action.warning && <p>{action.warning}</p>}
    {action.result && <p>{action.result}</p>}
    {pending && <footer>
      <button disabled={busy} onClick={() => decide(action.id, "cancel")}>取消</button>
      <button className={styles.create} disabled={busy} onClick={() => decide(action.id, "confirm")}>确认执行</button>
    </footer>}
  </section>;
}

import type { CatRecord, LibraryQuery } from "./ai-types";

export function libraryQuestion({ q, scope }: LibraryQuery) {
  const where = { library: "知识库", folders: "知识库文件夹", archive: "已归档笔记", trash: "知识库垃圾桶" }[scope];
  return q ? "搜索" + where + "「" + q + "」" : "查看" + where;
}

export const referencesOpenNote = /(?:当前|本页|这页|此页|正在看|打开的)(?:正在)?(?:打开|阅读|编辑)?的?(?:这篇|这个)?(?:笔记|文档|页|文件夹)|(?:这篇|本篇|此篇)(?!反思|日记|周报|复盘)|这一页/;

const pages: Record<string, [string, string]> = {
  dashboard: ["总览", "/"], analytics: ["数据分析", "/analytics"], areas: ["成长领域", "/strategy"],
  tasks: ["任务计划", "/tasks"], habits: ["习惯养成", "/habits"], routines: ["日程规划", "/routines"],
  "periodic-tasks": ["周期任务", "/events"], goals: ["人生目标", "/goals"], projects: ["项目工坊", "/projects"],
  milestones: ["项目里程碑", "/projects"], notes: ["知识库", "/notes"], trash: ["知识库垃圾桶", "/notes/trash"],
  principles: ["人生原则", "/principles"], decisions: ["决策记录", "/decisions"], review: ["成长反思", "/review"],
  rewards: ["奖励商店", "/rewards"], inventory: ["物品背包", "/inventory"], achievements: ["成就系统", "/achievements"],
  events: ["历史活动", "/events/archive"], battlepass: ["旅程通行证", "/battle-pass"], gacha: ["祈愿", "/gacha"],
  assets: ["财务资产", "/assets"], equipment: ["角色装备", "/equipment"], titles: ["称号图鉴", "/titles"],
  commissions: ["每日委托", "/"], user: ["个人资料", "/settings"], energy: ["精力", "/tasks"],
  resin: ["树脂", "/"], freeze: ["习惯冻结", "/habits"], home: ["家园", "/"], settings: ["设置", "/settings"],
  model: ["AI 模型设置", "/settings#settings-ai"], system: ["全部功能", "/system"], strategy: ["人生战略", "/strategy"],
};

export function assistantPage(key: string, record?: CatRecord): { name: string; href: string } | null {
  if (!Object.hasOwn(pages, key)) return null;
  if (key === "notes" && record?.trash) return assistantPage("trash");
  const [name, path] = pages[key];
  const detail = record && ["notes", "areas", "goals", "projects"].includes(key) && /^[\w-]+$/.test(record.id);
  return { name, href: detail ? (key === "areas" ? "/areas" : path) + "/" + record.id : path };
}

// Each example is editable. Only include a local example if it can be
// fulfilled even with model access disabled.
export const assistantExamples: {
  group: string; items: { key: string; local?: string; model?: string }[];
}[] = [
  { group: "知识与计划", items: [
    { key: "notes", local: "搜索知识库「读书」", model: "总结笔记「读书清单」并拆成三个任务" },
    { key: "tasks", local: "新建两个任务「读书」和「散步」", model: "按优先级整理我未完成的任务" },
    { key: "routines", local: "明天上午9点到10点安排日程「读书会」", model: "找出本周日程里适合运动的时段" },
    { key: "habits", local: "查看今天未打卡的习惯", model: "分析最近一周的习惯打卡情况" },
    { key: "projects", local: "新建项目「阅读计划」", model: "给项目「阅读计划」添加任务「选书」" },
    { key: "goals", local: "列出进行中的目标", model: "查看我的目标和关键结果进度" },
    { key: "milestones", local: "列出我的里程碑", model: "列出项目「阅读计划」的里程碑" },
    { key: "periodic-tasks", local: "今天的每日任务有哪些？" },
  ] },
  { group: "生活与成长", items: [
    { key: "assets", local: "我这个月花了多少钱？", model: "分析本月的收支明细" },
    { key: "areas", local: "查看我的成长领域" },
    { key: "decisions", local: "列出我的决策", model: "分析我还没决定的决策" },
    { key: "principles", local: "查看我的人生原则" },
    { key: "energy", local: "查看今日精力", model: "根据当前精力推荐一个任务" },
    { key: "review", local: "列出最近的反思", model: "结合本周的反思，帮我总结收获" },
    { key: "analytics", local: "查看成长趋势概览", model: "分析我的成长趋势" },
    { key: "user", local: "查看我的愿景和价值观" },
  ] },
  { group: "角色与奖励", items: [
    { key: "dashboard", local: "我的等级和金币有多少？" },
    { key: "commissions", local: "今天还有哪些委托？" },
    { key: "rewards", local: "查看奖励商店", model: "查看可兑换的奖励" },
    { key: "inventory", local: "我的背包里有什么？" },
    { key: "achievements", local: "列出最近解锁的成就" },
    { key: "events", local: "有哪些活动可以参与？" },
    { key: "battlepass", local: "查询通行证进度" },
    { key: "gacha", local: "查看祈愿记录和保底进度" },
    { key: "equipment", local: "当前装备的头像框是什么？" },
    { key: "titles", local: "我有哪些称号？" },
    { key: "resin", local: "我还剩多少树脂？" },
    { key: "freeze", local: "查一下习惯冻结道具的数量" },
    { key: "home", local: "列出家园里可以购买的家具" },
  ] },
];

import type { EnergyToday } from "@lifeos/contracts/energy";
import { assistantPage } from "@/lib/assistant-pages";
import type { CatRecord, CatTurn } from "@/lib/ai-types";
import type { getBPSnapshot } from "@/lib/battlepass";
import type { ResinState } from "@/lib/resin";
import type {
  AchievementDTO, CommissionsTodayDTO, EquipmentSnapshotDTO, EventSnapshotDTO, FreezeState,
  GachaState, InventorySnapshotDTO, PeriodicTasksSnapshotDTO, ReviewDTO, RewardItemDTO, TitlesSnapshot, UserSnapshot,
} from "@/lib/types";
import { prisma } from "@/lib/prisma";
import { getUserXpSnapshot } from "@/lib/rewards";
import { deriveLevel } from "@/lib/gamification";
import { PAGE_SIZE } from "./knowledge";
import { accessFor, type Module } from "./scope";
import { readOnly, run, tools } from "./tools";

// Match only the simple, complete question. A request for a particular date,
// recommendation, other filter or change must not silently get a generic total.
const topics = {
  dashboard: /^(?:等级和金币|等级|金币|宝石|经验值)(?:有多少|是多少|还有多少|余额)?$/,
  analytics: /^(?:数据分析|成长趋势)(?:概览|概况)?$/,
  energy: /^(?:今日|今天|当前|现在)?的?精力(?:如何|怎么样|概览|状态|还有多少|是多少)?$/,
  milestones: /^(?:项目)?里程碑(?:列表|进度)?$/,
  "periodic-tasks": /^(?:(?:今天的?)?每日|(?:本周的?)?每周|(?:本月的?)?每月)任务(?:有哪些|列表)?$/,
  review: /^(?:最近的?)?(?:反思|复盘|成长反思)(?:列表|记录)?$/,
  user: /^(?:个人资料|昵称|愿景和价值观|人生愿景|座右铭)$/,
  commissions: /^(?:每日|今日|今天)?(?:还有哪些|的)?委托(?:列表|进度)?$/,
  rewards: /^(?:奖励商店|商店奖励|奖励列表)$/,
  inventory: /^背包(?:里有什么|物品|概览)?$/,
  achievements: /^(?:最近|已经|已)?解锁的成就$/,
  events: /^(?:当前|正在进行的?|可参与的?)活动$|^有哪些活动可以参与$/,
  battlepass: /^(?:旅程)?(?:通行证|战令)(?:进度|等级)?$/,
  gacha: /^(?:祈愿|抽卡)(?:记录和保底(?:进度)?|记录|历史|保底|进度)$/,
  equipment: /^(?:当前|现在)?(?:装备的?)?头像框(?:是什么)?$|^装备列表$/,
  titles: /^(?:有哪些|当前|现在|已解锁的?)?(?:佩戴的?)?称号(?:是什么|列表)?$/,
  resin: /^(?:还剩多少树脂|树脂(?:余额|还剩多少|有多少|剩余量)?)$/,
  freeze: /^(?:习惯)?冻结(?:道具|卡)(?:的?数量|还剩多少)?$/,
  home: /^(?:家园(?:里可以购买的家具|商店)|家具商店|可购买的家具)$/,
} satisfies Partial<Record<Module, RegExp>>;
type Key = keyof typeof topics;

export function overviewRequest(topic: string): Key | undefined {
  const text = topic.trim().replace(/[。！!？?\s]+$/, "")
    .replace(/^(?:请问|请|帮我|给我|我想知道|我想看|查一下|查询|查看|看看|显示|列出|我的|我|\s)+/, "");
  const key = (Object.keys(topics) as Key[]).find(k => topics[k].test(text));
  if (!key) return;
  const access = accessFor(topic);
  if (!access.action && access.selected.has(key)) return key;
}

const currency = (cents: number) => "¥" + (cents / 100).toFixed(2);
const sum = (values: Record<string, number>) => Object.values(values).reduce((total, n) => total + n, 0);

export async function directOverview(userId: string, question: string, topic: string, previousOffset?: number): Promise<CatTurn | undefined> {
  const key = overviewRequest(topic);
  if (!key) return;
  const source = assistantPage(key)!.name;
  const response = (answer: string, records?: CatRecord[]): CatTurn => {
    const turn: CatTurn = { question, answer, personal: true, localFact: true, destination: key, sources: [source] };
    if (!records?.length) return turn;
    const total = records.length;
    const wanted = previousOffset == null ? 0 : previousOffset + (/上|前/.test(question) ? -PAGE_SIZE : PAGE_SIZE);
    const offset = Math.max(0, Math.min(wanted, Math.floor((total - 1) / PAGE_SIZE) * PAGE_SIZE));
    turn.records = records.slice(offset, offset + PAGE_SIZE);
    if (total > PAGE_SIZE) {
      turn.answer += " 当前显示第 " + (offset + 1) + "–" + (offset + turn.records.length) + " 项。";
      turn.listing = { total, offset, query: topic };
    }
    return turn;
  };
  const item = (id: string, title: string, detail?: string): CatRecord => ({ id, title, module: key, detail });
  const read = async <T>(name: string, args: Record<string, unknown> = {}) => {
    const tool = tools.find(t => t.name === name && readOnly(t) && t.route.split("/")[2] === key);
    if (!tool) throw new Error("Unregistered read");
    return await run(userId, tool, args) as T;
  };
  try {
    switch (key) {
      case "dashboard": {
        const [{ totalXp }, c] = await Promise.all([
          getUserXpSnapshot(userId),
          prisma.currency.findUnique({ where: { userId }, select: { gold: true, gems: true, fate: true } }),
        ]);
        return response("当前等级 " + deriveLevel(totalXp).level + "，累计经验 " + totalXp + "。\n金币 " + (c?.gold ?? 0) +
          " · 宝石 " + (c?.gems ?? 0) + " · 命运 " + (c?.fate ?? 0));
      }
      case "analytics": {
        const data = await read<{ taskByArea: Record<string, number>; heatmap: Record<string, number> }>("get_analytics");
        return response("近 30 天完成 " + sum(data.taskByArea) + " 项任务。近 90 天累计获得 " + sum(data.heatmap) + " 点经验。");
      }
      case "energy": {
        const { overall, current, needsRecovery } = await read<EnergyToday>("energy_get_today");
        return response("当前精力 " + overall + "%。\n思维 " + current.mind + " · 身体 " + current.body +
          " · 动力 " + current.drive + (needsRecovery ? "\n建议先休息一下。" : ""));
      }
      case "milestones": {
        const rows = await prisma.milestone.findMany({
          where: { userId, project: { userId } }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          select: { id: true, title: true, status: true, project: { select: { title: true } } },
        });
        return response("共 " + rows.length + " 个项目里程碑，已完成 " + rows.filter(r => r.status === "DONE").length + " 个。",
          rows.map(r => item(r.id, r.title, r.project.title + " · " + (r.status === "DONE" ? "已完成" : r.status === "IN_PROGRESS" ? "进行中" : "待办"))));
      }
      case "periodic-tasks": {
        const frequency = topic.includes("每月") ? "MONTHLY" : topic.includes("每周") ? "WEEKLY" : "DAILY";
        const data = await read<PeriodicTasksSnapshotDTO>("list_periodic_tasks", { frequency });
        const period = frequency === "DAILY" ? data.today : data.periodStart + " 至 " + data.periodEnd;
        return response(period + " 已完成 " + data.tasks.filter(t => t.completed).length + " / " + data.tasks.length + " 项。",
          data.tasks.map(t => item(t.id, t.title, t.completed ? "已完成" : "未完成")));
      }
      case "review": {
        const rows = await read<ReviewDTO[]>("list_reviews", { limit: 5 });
        const labels: Record<string, string> = { daily: "每日反思", weekly: "每周反思", monthly: "每月反思", quarterly: "季度反思" };
        return response(rows.length ? "最近 " + rows.length + " 条反思记录。" : "暂时没有反思记录。",
          rows.map(r => item(r.id, (labels[r.kind] ?? "成长反思") + " · " + r.createdAt.slice(0, 10),
            [r.mood != null && "心情 " + r.mood, r.energy != null && "精力 " + r.energy, r.focus != null && "专注 " + r.focus].filter(Boolean).join(" · "))));
      }
      case "user": {
        const user = await read<UserSnapshot>("get_profile");
        return response([user.name || "未设置昵称", "时区 " + user.timezone, "愿景 " + (user.visionStatement || "未填写"),
          "价值观 " + (user.coreValues.join("、") || "未填写"), "座右铭 " + (user.motto || "未填写")].join("\n"));
      }
      case "commissions": {
        const data = await read<CommissionsTodayDTO>("get_commissions");
        const open = data.items.filter(t => !t.done);
        return response("今日委托共 " + data.items.length + " 项，还剩 " + open.length + " 项。",
          open.map(t => item(t.id, t.title, t.xp + " 经验 · " + t.gold + " 金币")));
      }
      case "rewards": {
        const rows = await read<RewardItemDTO[]>("list_rewards");
        return response("商店里有 " + rows.length + " 项奖励。", rows.map(r => item(r.id, r.name,
          [r.costGold + " 金币", r.costMoneyCents > 0 && "账本 " + currency(r.costMoneyCents)].filter(Boolean).join(" · "))));
      }
      case "inventory": {
        const data = await read<InventorySnapshotDTO>("get_inventory");
        const rewards = data.rewards.filter(r => r.status === "available" || r.status === "pending_fulfillment");
        return response("背包内有 " + rewards.length + " 份未用奖励、" + data.freeze.count + " 枚冻结道具、" +
          data.equipment.unlockedCount + " 件装备和 " + data.titles.unlockedCount + " 个称号。",
          rewards.map(r => item(r.id, r.reward.name, r.status === "available" ? "可使用" : "待核销")));
      }
      case "achievements": {
        const rows = (await read<AchievementDTO[]>("list_achievements")).filter(t => t.unlocked)
          .sort((a, b) => (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? ""));
        return response("已解锁 " + rows.length + " 项成就。", rows.map(r => item(r.id, r.name, r.description)));
      }
      case "events": {
        const rows = (await read<EventSnapshotDTO[]>("list_events")).filter(t => t.status === "active");
        return response("当前有 " + rows.length + " 个活动正在进行。", rows.map(r => item(r.id, r.name, r.description)));
      }
      case "battlepass": {
        const data = await read<Awaited<ReturnType<typeof getBPSnapshot>>>("get_battle_pass");
        return response("本周通行证 " + data.level + " 级，累计经验 " + data.cappedXp + " / " + data.cap + "。" +
          (data.cappedXp < data.cap ? " 升到下一级还需 " + (data.xpForNext - data.xpIntoLevel) + " 点经验。" : " 已满级。"));
      }
      case "gacha": {
        const data = await read<GachaState>("get_gacha_status");
        return response("累计祈愿 " + data.totalPulls + " 次，距离最高稀有度的硬保底还差 " +
          Math.max(0, data.hardPityAt - data.pullsSinceEpic) + " 次。" + (data.ready ? "" : " 奖池尚未准备好。"),
          data.recent.map(r => item(r.id, r.reward?.name ?? "祈愿记录", r.pulledAt.slice(0, 10))));
      }
      case "equipment":
      case "titles": {
        const data = await read<EquipmentSnapshotDTO | TitlesSnapshot>(key === "titles" ? "list_titles" : "list_equipment");
        const noun = key === "titles" ? "称号" : "头像框";
        const selected = data.items.find(t => t.equipped);
        return response(noun + "已解锁 " + data.unlockedCount + " / " + data.totalCount + "。" +
          (selected ? " 当前使用「" + selected.name + "」。" : " 当前未佩戴。"),
          data.items.filter(t => t.unlocked).map(t => item(t.key, t.name, t.equipped ? "使用中" : undefined)));
      }
      case "resin": {
        const data = await read<ResinState>("get_resin");
        return response("当前树脂 " + data.current + " / " + data.max + "。" + (data.isFull ? " 已满。" :
          data.msToFull ? " 预计 " + Math.ceil(data.msToFull / 60000) + " 分钟后恢复满。" : ""));
      }
      case "freeze": {
        const data = await read<FreezeState>("get_freezes");
        return response("还有 " + data.count + " 枚冻结道具，已使用 " + data.totalUsed + " 枚。每枚 " + data.costGold + " 金币。");
      }
      case "home": {
        const { shop } = await read<{ shop: { itemKey: string; name: string; priceGold: number }[] }>("get_home");
        return response("家具商店共 " + shop.length + " 种商品。", shop.map(r => item(r.itemKey, r.name, r.priceGold + " 金币")));
      }
    }
  } catch {
    return response("暂时无法读取「" + source + "」。请打开页面核对或稍后重试。");
  }
}

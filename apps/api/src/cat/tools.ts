import { randomUUID } from "node:crypto";
import { z } from "zod";
import { BuyHomeItemInputSchema } from "@lifeos/contracts";
import { DailyTaskWeekQuerySchema } from "@lifeos/contracts/periodic-tasks";
import { getHomeItemDef, HOME_ITEM_CATALOG } from "@lifeos/domain";
import { ProjectTaskBoardOrderSchema } from "@/lib/validators";
import { FREEZE_COST_GOLD } from "@/lib/inventory";
import { GOLD_PER_PULL } from "@/lib/gacha-rules";
import type { CatAction } from "@/lib/ai-types";
import { definitions, executeLifeOsTool, type ToolDefinition } from "../mcp/tools";
import { mcpInputSchema } from "../mcp/input-schema";
import { calendarSlot, normalizeSchedule } from "./schedule";

type Args = Record<string, unknown>;
const labels: Record<string, string> = {
  dashboard: "总览", analytics: "数据分析", areas: "领域", tasks: "任务", habits: "习惯", routines: "日程",
  periodic_tasks: "周期任务", goals: "目标", key_results: "关键结果", projects: "项目", milestones: "里程碑",
  notes: "知识库笔记", principles: "原则", decisions: "决策", reviews: "反思", rewards: "奖励",
  achievements: "成就", events: "活动", commissions: "每日委托", profile: "个人资料", inventory: "背包",
  titles: "称号", assets: "钱包余额", asset_transactions: "账本流水", equipment: "装备", freezes: "冻结道具",
  custom_events: "自定义活动", custom_achievements: "自定义成就", battle_pass: "通行证", resin: "树脂",
};
const verbs: Record<string, string> = {
  create: "新建", update: "修改", delete: "删除", complete: "完成", archive: "归档", restore: "恢复",
  move: "移动", list: "查询", search: "搜索", get: "查看", equip: "装备", claim: "领取", redeem: "兑换",
  unlock: "解锁", review: "复盘", refund: "退款", check: "打卡", tick: "打卡", buy: "购买", regenerate: "刷新",
};
const special: Record<string, string> = {
  energy_get_today: "今日精力", energy_get_report: "精力报告", energy_calibrate: "校准精力",
  get_notes_tree: "知识库目录", list_note_trash: "知识库回收站", get_week_summary: "本周总结",
  get_project_tree: "项目结构", get_goal_tree: "目标结构", get_gacha_status: "祈愿记录",
  initialize_wallet: "初始化钱包", update_wallet_settings: "修改钱包分配", rollover_wallet: "钱包月结",
  create_asset_transaction: "新增账本流水", update_asset_transaction: "修改账本流水",
  delete_asset_transaction: "删除账本流水并冲销金额", refund_asset_transaction: "记录退款", delete_note: "将笔记及子页面移入回收站",
  permanently_delete_note: "永久删除笔记及子页面", pull_gacha: "祈愿", manage_inventory_reward: "处理背包奖励",
  claim_event_reward: "领取活动奖励", equip_equipment: "装备头像框",
};
export function label(tool: ToolDefinition) {
  const [verb, ...parts] = tool.name.split("_");
  const key = parts.join("_");
  const noun = labels[key] || labels[key + "s"];
  return special[tool.name] || (verbs[verb] && noun ? verbs[verb] + noun : tool.title);
}

// Share the business tool registry. Do not let the model invoke other models or arbitrary endpoints.
const additional: ToolDefinition[] = [
  {
    name: "append_note", title: "追加笔记正文", description: "在笔记末尾另起一段，只传新增内容 text。不会替换原文。",
    method: "PATCH", route: "/api/notes/:id", pathKeys: ["id"], scopes: ["lifeos:write"],
    schema: z.object({ id: z.string().min(1), text: z.string().trim().min(1).max(8000), idempotencyKey: z.string().uuid() }),
    body: a => ({ appendText: a.text }),
  },
  {
    name: "move_task", title: "移动看板任务", description: "在项目内移动任务，传入该项目的任务位置及移动后的状态。",
    method: "PATCH", route: "/api/tasks/board-move", scopes: ["lifeos:write"],
    schema: ProjectTaskBoardOrderSchema.extend({ idempotencyKey: z.string().uuid() }),
  },
  {
    name: "get_note_links", title: "笔记反向链接", description: "查询引用这篇笔记的其他页面。",
    method: "GET", route: "/api/notes/:id/links", pathKeys: ["id"],
    schema: z.object({ id: z.string().min(1) }), scopes: ["lifeos:read"],
  },
  {
    name: "get_daily_task_week", title: "每日任务周视图", description: "查询指定日期所在周的每日任务打卡情况。",
    method: "GET", route: "/api/periodic-tasks/week", queryKeys: ["date"],
    schema: DailyTaskWeekQuerySchema, scopes: ["lifeos:read"],
  },
  {
    name: "get_home", title: "家园与家具商店", description: "查看家具、摆放、金币及可购商品。",
    method: "GET", route: "/api/home", schema: z.object({}), scopes: ["lifeos:read"],
  },
  {
    name: "buy_home_item", title: "购买家具", description: "花费金币购买商店家具。",
    method: "POST", route: "/api/home/shop/buy", scopes: ["lifeos:economy"],
    schema: BuyHomeItemInputSchema.extend({ idempotencyKey: z.string().uuid() }),
  },
];
const offset = z.number().int().nonnegative().optional();
export const tools = [...definitions.filter(t => !t.openWorld && !t.scopes.includes("lifeos:ai")), ...additional].map(t => {
  if (t.name === "create_routine" || t.name === "update_routine") {
    return { ...t, schema: t.schema.and(z.object({ schedule: calendarSlot.optional() })) };
  }
  if (t.name === "search_notes") return { ...t, schema: mcpInputSchema(t.schema).extend({
    offset, parentId: z.string().nullable().optional(), pagesOnly: z.boolean().optional(),
  }) };
  if (t.name === "get_note") return { ...t, schema: mcpInputSchema(t.schema).extend({ offset }) };
  return t;
});
export const readOnly = (t: ToolDefinition) => t.method === "GET" && t.scopes.includes("lifeos:read");
export function schemaFor(t: ToolDefinition) {
  const fields = { ...mcpInputSchema(t.schema).shape };
  delete fields.idempotencyKey;
  return z.toJSONSchema(z.object(fields), { io: "input", unrepresentable: "any" });
}

export async function run(userId: string, t: ToolDefinition, args: Args, version?: string) {
  const { dispatch } = await import("./dispatch");
  const result = await executeLifeOsTool(t, args, { userId, clientId: "lifeos-cat" }, request => {
    const edit = t.name === "update_note" || t.name === "append_note";
    if (version && edit) {
      request.body = { ...request.body as Args, expectedUpdatedAt: version };
    }
    return dispatch(t, request, edit ? undefined : version);
  });
  if (t.name === "get_home") {
    const shop = HOME_ITEM_CATALOG.filter(item => item.priceGold > 0 && !item.isCoreFurniture)
      .map(({ itemKey, name, priceGold }) => ({ itemKey, name, priceGold }));
    return { shop, ...result as Args };
  }
  return result;
}

const privateKeys = /password|token|secret|keyhash|preferences|email|avatar|imageUrl|sealedKey|userId|^notes$|energyChronotypeJson/i;
export const MAX_PREVIEW_ITEMS = 24;

export function summarize(value: unknown, targets: Map<string, string>, level = 0): unknown {
  if (level > 5) return undefined;
  if (typeof value === "string") return value.length > 900 ? value.slice(0, 900) + "（已截断）" : value;
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, MAX_PREVIEW_ITEMS).map(v => summarize(v, targets, level + 1));
  const item = value as Args;
  const reward = item.reward && typeof item.reward === "object" && "name" in item.reward ? item.reward.name : undefined;
  const name = typeof item.amountCents === "number"
    ? ["¥" + (item.amountCents / 100).toFixed(2), item.counterparty, item.occurredAt].filter(Boolean).join(" ")
    : item.title ?? item.name ?? item.objective ?? reward ?? item.description;
  if (typeof item.id === "string") targets.set(item.id, String(name || item.id).slice(0, 100));
  return Object.fromEntries(Object.entries(item).filter(([k]) => !privateKeys.test(k))
    .map(([k, v]) => [k, summarize(v, targets, level + 1)]));
}

export function proposal(t: ToolDefinition, raw: Args, targets: Map<string, string>): CatAction {
  if (readOnly(t)) throw new Error("只读操作无需提交");
  const id = randomUUID();
  const args = t.schema.parse({ ...normalizeSchedule(t.name, raw), idempotencyKey: id }) as Args;
  delete args.idempotencyKey;
  if ("preferences" in args || "onboarded" in args) throw new Error("应用设置请在设置页面修改");
  const linkedIds = ["parentId", "projectId", "milestoneId", "areaId", "goalId", "krId", "itemId", "movedTaskId"].filter(k => args[k] != null);
  if (typeof args.schedule === "object" && args.schedule && "routineId" in args.schedule && !targets.has(String(args.schedule.routineId))) {
    throw new Error("请先查询目标日程");
  }
  if (t.name === "move_task" && (args.tasks as { id: string }[]).some(item => !targets.has(item.id))) {
    throw new Error("请先查询看板任务");
  }
  if (t.name.startsWith("update_") && !Object.keys(args).some(key => !t.pathKeys?.includes(key))) {
    throw new Error("没有可修改的字段，请检查参数名");
  }
  if (t.name === "update_task" && args.status === "DONE") throw new Error("完成任务请使用 complete_task");
  if (t.name === "create_note" && ![args.title, args.body, args.sourceTitle, args.sourceUrl].some(v => typeof v === "string" && v.trim())) {
    throw new Error("新建笔记需要标题或内容");
  }
  for (const key of [...(t.pathKeys ?? []), ...linkedIds]) {
    if (typeof args[key] !== "string" || !targets.has(String(args[key]))) throw new Error("先查询并核对目标的真实 ID");
  }
  const targetId = t.pathKeys?.[0] ?? (args.itemId ? "itemId" : args.movedTaskId ? "movedTaskId" : undefined);
  if ("acknowledgeWarning" in args) {
    args.acknowledgeWarning = args.sourcePoolType === "savings" || (args.type === "expense" && args.necessity === "essential" && args.sourcePoolType === "flexible");
  }
  const furniture = t.name === "buy_home_item" ? getHomeItemDef(String(args.itemKey)) : null;
  if (t.name === "buy_home_item" && (!furniture || furniture.isCoreFurniture || !furniture.priceGold)) {
    throw new Error("请先查询家园商店，使用可购买家具的 itemKey");
  }
  const warning = furniture ? "将花费 " + furniture.priceGold * Number(args.quantity ?? 1) + " 金币购买「" + furniture.name + "」。" :
    t.name === "buy_freeze" ? "将花费 " + FREEZE_COST_GOLD + " 金币购买一个习惯冻结道具。" :
    t.name === "pull_gacha" ? "将花费 " + GOLD_PER_PULL * Number(args.count ?? 1) + " 金币进行 " + (args.count ?? 1) + " 次祈愿。" :
    args.acknowledgeWarning ? (args.sourcePoolType === "savings"
    ? "将动用储蓄池余额。只修改应用账本，不会发起银行转账。"
    : "这笔必要支出将动用自由池。只修改应用账本。") :
    t.name.startsWith("permanently_") ? "此操作无法撤销。" :
    t.name === "rollover_wallet" ? "将上月生活费结余转入自由池，仅影响应用内账本。" :
    t.name === "regenerate_commissions" ? "将重新抽取今日委托，已有进度时无法重置。" :
    t.route.startsWith("/api/assets") ? "只修改应用内账本，不会发起银行转账。" :
    t.name === "update_note" && "body" in args ? "将替换这篇笔记的完整正文。" :
    t.method === "DELETE" ? "请核对删除或归档对象及其关联内容。" :
    t.scopes.includes("lifeos:economy") ? "可能消耗或变更游戏内资产。" : undefined;
  return {
    id, tool: t.name, title: label(t), args, status: "pending",
    ...(targetId ? { target: targets.get(String(args[targetId])) } : {}),
    ...(linkedIds.length ? { linked: Object.fromEntries(linkedIds.map(k => [k, targets.get(String(args[k]))!])) } : {}),
    ...(warning ? { warning } : {}),
  };
}

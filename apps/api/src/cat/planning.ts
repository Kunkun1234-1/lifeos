import { z } from "zod";
import type { CatRecord } from "@/lib/ai-types";
import { mcpInputSchema } from "../mcp/input-schema";
import type { ToolDefinition } from "../mcp/tools";
import { bundle, MAX_STEPS } from "./actions";
import { Evidence, expectedRead, initialRead } from "./reads";
import { accessFor, commandText, domain, undatedTaskRequest, type Module } from "./scope";
import { label, proposal, readOnly, tools } from "./tools";
import { checkRefund, walletDraft } from "./wallet-draft";
import { FREEZE_COST_GOLD } from "@/lib/inventory";

const operation = z.object({ tool: z.string().trim().min(1), args: z.record(z.string(), z.unknown()) }).strict();
export const step = z.union([
  z.object({ answer: z.string().trim().min(1).max(8000) }).strict(),
  operation.partial({ args: true }),
  z.object({ actions: z.array(operation).min(1).max(MAX_STEPS) }).strict(),
]);
type Access = ReturnType<typeof accessFor>;

export function toolCatalog(definitions: ToolDefinition[]) {
  return definitions.map(t => {
    if (t.name === "buy_freeze") return 'buy_freeze() 花 ' + FREEZE_COST_GOLD +
      ' 金币购买 1 个习惯冻结道具。只能返回 {"tool":"buy_freeze","args":{}}，金额和数量由系统确定。';
    const shape = mcpInputSchema(t.schema).shape;
    const fields = Object.keys(shape).filter(k => !["idempotencyKey", "preferences", "onboarded"].includes(k))
      .map(k => k + (shape[k].isOptional() ? "?" : ""));
    return t.name + "(" + fields.join(",") + ") " + label(t);
  }).join("\n") || "无";
}

export function requireKnownTargets(tool: ToolDefinition, args: Record<string, unknown>, evidence: Evidence) {
  const ids = new Set([...(tool.pathKeys ?? []), ...Object.keys(args).filter(k => k.endsWith("Id") && args[k] != null)]);
  for (const key of ids) {
    const id = String(args[key]);
    if (!evidence.targets.has(id)) throw new Error("请先查列表，用本轮结果中的真实 ID 作为 " + key);
    const expected = key === "id" ? domain(tool) :
      ({ parentId: "notes", areaId: "areas", projectId: "projects", milestoneId: "milestones", goalId: "goals",
        routineId: "routines", movedTaskId: "tasks" } as Record<string, string>)[key];
    const record = evidence.records.get(id);
    if (record && expected && record.module !== expected) throw new Error("记录类型不符，请查 " + expected);
  }
  if (Array.isArray(args.principleIds)) {
    for (const id of args.principleIds) {
      if (typeof id !== "string" || !evidence.targets.has(id)) throw new Error("请先查询所引用的人生原则。");
    }
  }
}

export function planActions(operations: z.infer<typeof operation>[], writes: ToolDefinition[], evidence: Evidence, question: string) {
  if (operations.length > 1 && !/批量|[两二三四五六多几\d](?:个|项|条|篇)|都|全部|分别|一组|一批|清单|拆[分解成]|所有|同时|并|然后|和|以及|、|\n|\band\b/i.test(commandText(question))) {
    throw new Error("用户仅要求一个操作，请勿添加额外操作");
  }
  const actions = operations.map(({ tool, args }) => {
    const definition = writes.find(t => t.name === tool);
    if (!definition) throw new Error("未授权此操作。请使用列出的工具或追问用户。");
    if (tool === "create_task" && undatedTaskRequest(question) && (args.dueDate != null || args.schedule != null)) {
      throw new Error("用户要求不设置日期。请移除 dueDate 和 schedule 后重新提交任务草案。");
    }
    if (tool === "buy_freeze") {
      const text = commandText(question).normalize("NFKC");
      const amount = text.match(/(\d+(?:\.\d+)?)\s*金币/);
      if (amount && Number(amount[1]) !== FREEZE_COST_GOLD) {
        throw new Error("每个冻结道具固定花费 " + FREEZE_COST_GOLD + " 金币，请核对预算后追问用户。");
      }
      if (Object.keys(args).length) throw new Error('购买一个冻结道具只传 {"tool":"buy_freeze","args":{}}，不要填写价格、类型或数量。');
    }
    const shape = mcpInputSchema(definition.schema).shape;
    const invalid = Object.keys(args).filter(k => !Object.hasOwn(shape, k));
    if (invalid.length) throw new Error("未识别的参数：" + invalid.join("、") + "，请查参数格式。");
    requireKnownTargets(definition, args, evidence);
    if (tool === "refund_asset_transaction") checkRefund(question, String(args.id), evidence.expenses);
    if (operations.length === 1 && evidence.focus?.module === domain(definition)
      && typeof args.id === "string" && args.id !== evidence.focus.id) {
      throw new Error("请按用户所指的记录提交操作，不要更换目标。");
    }
    if (definition.name === "create_task" && evidence.focus?.module === "projects" && args.projectId !== evidence.focus.id) {
      throw new Error("请把任务关联到用户指明的项目。");
    }
    if (tool === "update_note" && "body" in args && !evidence.noteBodies.get(String(args.id))) {
      throw new Error(evidence.noteBodies.has(String(args.id))
        ? "原文截断，不得覆盖。若用户只要追加，请用 append_note，否则请用户分段编辑。"
        : "先用 get_note 取回完整原文，不能用搜索摘要覆盖正文。");
    }
    // Reading a note to extract tasks is not a request to copy its full text
    // or internal ID into each task. Only include requested task descriptions.
    const input = { ...args };
    if (tool === "tick_habit") input.toggle = false;
    if (tool === "create_task" && typeof input.notes === "string") {
      const value = input.notes.trim();
      const includeDetails = /备注|附注|附上|写明|描述|说明|详情|任务内容|保留原文|附带原文|\b(?:description|task notes?)\b/i.test(commandText(question));
      if ((evidence.targets.has(value) && !question.includes(value)) ||
          (evidence.noteBodies.size && !includeDetails && !question.includes(value))) delete input.notes;
    }
    const values = operations.length === 1 ? walletDraft(tool, input, question, evidence.walletPlan) : input;
    const action = proposal(definition, values, evidence.targets);
    if (tool === "redeem_reward" || (tool === "manage_inventory_reward" && args.action === "fulfill")) {
      const price = evidence.prices.get(String(args.id));
      if (!price || (tool === "redeem_reward" && !price.version)) throw new Error("请先查询商品及其当前价格。");
      if (tool === "redeem_reward") action.rewardVersion = price.version;
      const cost = [
        tool === "redeem_reward" && price.costGold > 0 && price.costGold + " 金币",
        price.costMoneyCents > 0 && "账本自由池 ¥" + (price.costMoneyCents / 100).toFixed(2),
      ].filter(Boolean).join(" 和 ");
      action.warning = cost ? "将扣除 " + cost + "。" + (price.costMoneyCents ? "只记入应用账本。" : "") : "本次无需额外扣款。";
    }
    if (tool === "update_note") {
      action.noteVersion = evidence.noteVersions.get(String(args.id));
      if (!action.noteVersion) throw new Error("请用 get_note 获取当前笔记版本。");
    }
    return action;
  });
  return bundle(actions);
}

// Refresh references on every turn. A title or old ID in the chat history
// is never counted as current evidence.
export async function prefetch(userId: string, topic: string, access: Access, evidence: Evidence, focus?: CatRecord) {
  const writes = tools.filter(t => !readOnly(t) && access.canWrite(t));
  const keys = new Set(access.required);
  for (const t of writes) {
    if (t.pathKeys?.length || t.name === "complete_commission" || t.name === "move_task" ||
        t.name === "buy_freeze" || t.name === "update_wallet_settings" || t.name === "buy_home_item" || t.name.startsWith("equip_")) keys.add(domain(t));
  }
  if (access.selected.has("milestones")) keys.add("projects");
  if (focus && access.permitted.has(focus.module as Module)) {
    if (focus.module === "notes" && !focus.trash) {
      await evidence.read(userId, tools.find(t => t.name === "get_note")!, { id: focus.id });
      if (!/移动|放进|移到|移入|挪到/.test(topic)) keys.delete("notes");
    }
  }
  for (const key of keys) {
    if (evidence.calls.size >= 6) break;
    const lookup = initialRead(key, topic);
    if (!lookup) continue;
    const tool = tools.find(t => readOnly(t) && domain(t) === key && t.name === lookup.name);
    if (!tool) continue;
    await evidence.read(userId, tool, lookup.args);
    if (key === "notes" && tool.name === "search_notes" && !focus) {
      const records = [...evidence.records.values()].filter(r => r.module === "notes");
      const exact = records.filter(r => r.title.toLowerCase() === String(lookup.args.q).toLowerCase());
      const record = exact.length === 1 ? exact[0] : records.length === 1 ? records[0] : null;
      const detail = expectedRead("notes", topic);
      if (record && (detail === "get_note" || detail === "get_note_links" || /修改.*正文|替换|润色|改写/.test(topic))) {
        await evidence.read(userId, tools.find(t => t.name === (detail === "get_note_links" ? detail : "get_note"))!, { id: record.id });
      }
    }
  }
}

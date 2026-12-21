import { z } from "zod";
import type { CatRecord } from "@/lib/ai-types";
import { mcpInputSchema } from "../mcp/input-schema";
import type { ToolDefinition } from "../mcp/tools";
import { bundle, MAX_STEPS } from "./actions";
import { Evidence, expectedRead, initialRead } from "./reads";
import { accessFor, commandText, domain, noteContentLimit, undatedTaskRequest, type Module } from "./scope";
import { label, proposal, readOnly, tools } from "./tools";
import { checkRefund, transactionDraft, walletDraft } from "./wallet-draft";
import { appendDestination, moveDestination, namedNoteChange, noteTarget, sourceNoteTitle } from "./knowledge";
import { afterCommand, maskQuoted, quoted } from "./phrases";
import { FREEZE_COST_GOLD } from "@/lib/inventory";
import { noteMoveVersion } from "@/lib/note-tree-version";
import { normalizeEventMetric, type EventMetric } from "@/lib/events";

const eventMetrics = {
  task_done: "完成任务", habit_tick: "正向习惯打卡", routine_done: "完成日程", commission_full: "委托全勤",
  daily_review: "每日反思或每日复盘", weekly_review: "每周反思或每周复盘",
  decision_logged: "新增决策", decision_reviewed: "复盘决策", principle_added: "新增原则",
  note_added: "新增笔记", project_done: "完成项目", goal_done: "完成目标",
} satisfies Record<EventMetric, string>;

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
    if (t.name === "move_note") return "move_note(id,parentId,position) id 是原页面，parentId 是目标文件夹或父页面的 ID，根目录为 null，首位 position 为 0。";
    if (t.name === "regenerate_commissions") return 'regenerate_commissions() 重新生成今日委托，传 args:{}。';
    if (t.name === "rollover_wallet") return 'rollover_wallet() 上月生活费结余转入自由池，传 args:{}。';
    if (t.name === "create_custom_event") return "create_custom_event(name,startsAt,endsAt,missions) 活动起止时间传 ISO 日期时间。missions 数组中每项包含 key、title、metric、target，金币奖励用 goldReward。metric 必须对应实际达成条件：" + JSON.stringify(eventMetrics);
    if (t.name === "claim_event_reward") return "claim_event_reward(id,missionKey) 活动 ID 配合对应任务的 key 领取奖励，最终奖励用 __bonus__。";
    if (t.name === "update_asset_transaction") return "update_asset_transaction(id,amountCents?,type?,necessity?,sourcePoolType?,targetPoolType?,currencyCode?,allocations?,counterparty?,note?,occurredAt?) 只传原流水 id 和要求修改的字段，其余由系统保留。";
    if (t.name === "move_task") return "move_task(projectId,movedTaskId,movedStatus,tasks) 在项目看板移动任务，进行中为 IN_PROGRESS，tasks 必含被移动任务，格式 [{id,position:0}]。";
    const shape = mcpInputSchema(t.schema).shape;
    const fields = Object.keys(shape).filter(k => !["idempotencyKey", "preferences", "onboarded"].includes(k))
      .map(k => k + (shape[k].isOptional() ? "?" : ""));
    const signature = t.name + "(" + fields.join(",") + ") " + label(t);
    if (t.name.endsWith("_key_result")) return signature +
      "，id 用 list_goals 中的目标 id，krId 用该目标下 keyResults 中的子项 id，两者不同。";
    if (t.name === "update_milestone" || t.name === "delete_milestone") return signature +
      "，id 必须是 list_milestones 返回的里程碑 id。";
    return signature;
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
    if (expected === "milestones" && !evidence.milestoneProjects.has(id)) {
      throw new Error("请先用 list_milestones 查询所属项目，使用里程碑本身的 id。");
    }
    if (key === "krId" && (!evidence.keyResultGoals.has(id) || evidence.keyResultGoals.get(id) !== args.id)) {
      throw new Error("请用 list_goals 查询目标，并使用该目标下关键结果的 krId。");
    }
  }
  if (Array.isArray(args.principleIds)) {
    for (const id of args.principleIds) {
      if (typeof id !== "string" || !evidence.targets.has(id)) throw new Error("请先查询所引用的人生原则。");
    }
  }
}

function namedAfter(question: string, noun: RegExp) {
  const tail = afterCommand(question, noun).replace(/^(?:名为|叫做|叫|标题为)\s*/, "");
  return maskQuoted(tail, "「…」").startsWith("「…」") ? quoted(tail)[0] : undefined;
}

function checkChild(tool: string, args: Record<string, unknown>, evidence: Evidence, question: string) {
  const milestone = tool.endsWith("_milestone");
  if (!milestone && !tool.endsWith("_key_result")) return;
  const id = String(milestone ? args.id : args.krId);
  const parents = milestone ? evidence.milestoneProjects : evidence.keyResultGoals;
  const parentId = tool === "create_milestone" ? args.projectId : parents.get(id);
  const parentName = namedAfter(question, milestone ? /项目|\bproject\b/i : /目标|\bgoal\b/i);
  if (parentName) {
    const records = [...evidence.records.values()].filter(r =>
      r.module === (milestone ? "projects" : "goals") && r.title === parentName);
    if (records.length !== 1 || records[0].id !== parentId) throw new Error("请核对所属项目或目标，重名时请用户先区分。");
  }
  if (tool === "create_milestone") return;
  if (milestone && args.projectId && args.projectId !== parentId && !/移动到|移到|转移到|更换项目/.test(commandText(question))) {
    throw new Error("本次没有要求更换里程碑所属项目。");
  }
  const title = namedAfter(question, milestone ? /里程碑|\bmilestone\b/i : /关键结果|\bkr\b|key result/i);
  if (!title) return;
  const matches = [...parents].filter(([key, owner]) => owner === parentId && evidence.targets.get(key) === title);
  if (matches.length !== 1 || matches[0][0] !== id) throw new Error("请核对项目或目标下唯一同名的子项，不能更换操作对象。");
}

export function planActions(operations: z.infer<typeof operation>[], writes: ToolDefinition[], evidence: Evidence, question: string) {
  if (operations.length > 1 && !/批量|[两二三四五六多几\d](?:个|项|条|篇)|都|全部|分别|一组|一批|清单|拆[分解成]|所有|同时|并|然后|和|以及|、|\n|\band\b/i.test(commandText(question))) {
    throw new Error("用户仅要求一个操作，请勿添加额外操作");
  }
  const actions = operations.map(({ tool, args: submitted }) => {
    const definition = writes.find(t => t.name === tool);
    if (!definition) throw new Error("未授权此操作。请使用列出的工具或追问用户。");
    // Models sometimes echo a child's ID in both path slots. Its one
    // authoritative parent came from list_goals. Never override a different
    // parent or infer a child from a parent.
    const owner = tool.endsWith("_key_result") && typeof submitted.krId === "string" &&
      submitted.id === submitted.krId && evidence.keyResultGoals.get(submitted.krId);
    const args = owner ? { ...submitted, id: owner } : submitted;
    const limit = tool === "create_note" && noteContentLimit(question);
    if (limit && (operations.length !== 1 || typeof args.body !== "string" || !args.body.trim() ||
        limit.fields.some(field => JSON.stringify(args).includes(field)))) {
      throw new Error("请只生成一篇有正文的笔记，按要求省略这些字段和对应内容：" + limit.fields.join("、"));
    }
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
    checkChild(tool, args, evidence, question);
    if (domain(definition) === "tasks" && tool !== "create_task") {
      const taskId = String(tool === "move_task" ? args.movedTaskId : args.id);
      const parentId = evidence.taskProjects.get(taskId);
      if (parentId === undefined) throw new Error("请先用 list_tasks 核对任务，不能使用项目或里程碑编号。");
      const title = namedAfter(question, /任务|待办|\btask\b/i);
      if (title && operations.length === 1 && evidence.targets.get(taskId) !== title) {
        throw new Error("请核对任务标题，不能更换用户指定的任务。");
      }
      const project = namedAfter(question, /项目|\bproject\b/i);
      if (project && /项目.{0,16}(?:下|中|里|内|的)(?:的)?.{0,6}(?:任务|待办)/.test(commandText(question)) &&
          (!parentId || evidence.targets.get(parentId) !== project)) throw new Error("请核对任务所属项目。");
      if (tool === "move_task" && (args.projectId !== parentId || !Array.isArray(args.tasks) ||
          !args.tasks.some(row => row?.id === taskId) || args.tasks.some(row => evidence.taskProjects.get(row?.id) !== parentId))) {
        throw new Error("看板顺序中必须包含当前任务，只能使用该项目的任务。");
      }
    }
    if (["delete_note", "permanently_delete_note", "restore_note"].includes(tool)) {
      const named = namedNoteChange(question);
      if (named) {
        const matches = evidence.matchingNotes(named);
        if (matches.length !== 1 || matches[0].id !== args.id) {
          throw new Error("只能操作唯一匹配所指标题的页面。没有同名结果或重名时请用户核对。");
        }
      }
    }
    if (tool === "move_note") {
      if (args.id === args.parentId) throw new Error("不能把笔记移动到自身，请分别查询原页面与目标。");
      const pages = [...evidence.records.values()].filter(r => r.module === "notes" && !r.trash);
      const source = noteTarget(question).q;
      const dest = moveDestination(question);
      const matches = (q: string) => pages.filter(r => r.title.toLowerCase() === q.toLowerCase());
      const origins = source ? matches(source) : [];
      if (sourceNoteTitle(question) && !origins.some(r => r.id === args.id)) {
        throw new Error("没有查到所指标题的原页面，请核对后再移动。");
      }
      if (operations.length === 1 && !evidence.focus && origins.length &&
          (origins.length !== 1 || origins[0].id !== args.id)) {
        throw new Error("请核对要移动的原页面，同名时请用户指明。");
      }
      if (dest?.root && args.parentId !== null) throw new Error("移动到根目录须使用 parentId: null。");
      if (dest && !dest.root) {
        const parents = matches(dest.title).filter(r => !dest.folder || r.folder);
        if (parents.length !== 1 || parents[0].id !== args.parentId) {
          throw new Error("请用 search_notes 单独查询目标父页面「" + dest.title + "」，用其 ID 作为 parentId。若没有或重名请追问。");
        }
      }
    }
    if (tool === "refund_asset_transaction") checkRefund(question, String(args.id), evidence.expenses);
    const appendTo = tool === "append_note" ? appendDestination(question) : undefined;
    if (!appendTo && operations.length === 1 && evidence.focus?.module === domain(definition)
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
    if (tool === "create_custom_event" && Array.isArray(args.missions)) {
      const text = commandText(question);
      const expected = args.missions.length === 1 && !/每周.*每日|每日.*每周/.test(text)
        ? /(?:每日|每天|日常)(?:反思|复盘)/.test(text) ? "daily_review" :
          /(?:每周|每星期)(?:反思|复盘)/.test(text) ? "weekly_review" : undefined
        : undefined;
      input.missions = args.missions.map(m => {
        const metric = typeof m?.metric === "string" ? normalizeEventMetric(m.metric) : "";
        if (!Object.hasOwn(eventMetrics, metric)) throw new Error("不支持这项活动指标，请查阅可用的 metric。");
        if (expected && metric !== expected) throw new Error("请使用 " + expected + " 统计用户要求的反思次数。");
        return { ...m, metric };
      });
    }
    if (tool === "tick_habit") input.toggle = false;
    if (tool === "create_task" && typeof input.notes === "string") {
      const value = input.notes.trim();
      const includeDetails = /备注|附注|附上|写明|描述|说明|详情|任务内容|保留原文|附带原文|\b(?:description|task notes?)\b/i.test(commandText(question));
      if ((evidence.targets.has(value) && !question.includes(value)) ||
          (evidence.noteBodies.size && !includeDetails && !question.includes(value))) delete input.notes;
    }
    const editing = ["update_asset_transaction", "delete_asset_transaction", "refund_asset_transaction"].includes(tool);
    const original = editing ? evidence.transactions.get(String(args.id)) : undefined;
    if (editing && typeof original?.updatedAt !== "string") throw new Error("请先查询原流水，核对交易时间和金额。");
    const values = original ? transactionDraft(tool, input, operations.length === 1 ? question : "", original) :
      operations.length === 1 ? walletDraft(tool, input, question, evidence.walletPlan) : input;
    const action = proposal(definition, values, evidence.targets);
    if (typeof original?.updatedAt === "string") action.transactionVersion = original.updatedAt;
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
    if (tool === "move_note") {
      const source = evidence.noteVersions.get(String(args.id));
      const parent = args.parentId ? evidence.noteVersions.get(String(args.parentId)) : undefined;
      if (!source || (args.parentId && !parent)) throw new Error("请查询原页面和目标目录的当前版本。");
      action.noteVersion = noteMoveVersion(source, parent);
    }
    if (tool === "update_note" || tool === "append_note") {
      const title = appendTo || sourceNoteTitle(question);
      if (title) {
        const matches = evidence.matchingNotes({ title, trash: false });
        if (!matches.some(r => r.id === args.id) || (matches.length > 1 && evidence.focus?.id !== args.id)) {
          throw new Error("只能编辑所指标题的笔记。没有同名结果或有多个同名页面时，请先核对。");
        }
      }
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
        t.name === "buy_freeze" || t.name === "update_wallet_settings" || t.name === "rollover_wallet" ||
        t.name === "buy_home_item" || t.name.startsWith("equip_")) keys.add(domain(t));
  }
  if (access.selected.has("milestones")) keys.add("projects");
  if (focus && access.permitted.has(focus.module as Module)) {
    if (focus.module === "notes" && !focus.trash && (writes.length || expectedRead("notes", topic) !== "get_notes_tree")) {
      await evidence.read(userId, tools.find(t => t.name === "get_note")!, { id: focus.id });
      if (!/移动|放进|移到|移入|挪到/.test(topic)) keys.delete("notes");
    }
  }
  const moving = writes.some(t => t.name === "move_note") && moveDestination(topic);
  if (moving && !moving.root) {
    await evidence.read(userId, tools.find(t => t.name === "search_notes")!,
      { q: moving.title, ...(moving.folder && { kind: "folder" }) });
  }
  for (const key of keys) {
    if (evidence.calls.size >= 6) break;
    if (!writes.length && evidence.modules.has(key) && !expectedRead(key, topic)) continue;
    const lookup = initialRead(key, topic);
    if (key === "periodic-tasks" && !lookup && !writes.length && /周期任务/.test(topic) &&
        !/日|天|周(?!期)|月|年|过去|近期|最近|历史|连续|上期|下期|\d/.test(commandText(topic))) {
      const periods = tools.find(t => t.name === "list_periodic_tasks")!;
      for (const frequency of ["DAILY", "WEEKLY", "MONTHLY"]) {
        await evidence.read(userId, periods, { frequency });
      }
      continue;
    }
    if (!lookup) continue;
    const tool = tools.find(t => readOnly(t) && domain(t) === key && t.name === lookup.name);
    if (!tool) continue;
    await evidence.read(userId, tool, lookup.args);
    const editTask = key === "projects" && writes.some(t => domain(t) === "tasks" && t.name !== "create_task");
    const editChild = editTask || (key === "projects" && writes.some(t => t.name === "update_milestone" || t.name === "delete_milestone"));
    if (editChild || (!writes.length && (key === "goals" || key === "projects"))) {
      const tree = !writes.length && expectedRead(key, topic);
      const names = quoted(topic);
      const parent = editChild && namedAfter(topic, /项目|\bproject\b/i);
      const candidates = [...evidence.records.values()].filter(r => r.module === key);
      const matches = candidates.filter(r => parent ? parent === r.title :
        (names.length ? names.includes(r.title) : focus?.id === r.id) || (editChild && candidates.length === 1));
      if (editTask && matches.length === 1 && access.permitted.has("tasks")) {
        await evidence.read(userId, tools.find(t => t.name === "list_tasks")!, { projectId: matches[0].id });
      }
      if (tree && matches.length === 1) {
        await evidence.read(userId, tools.find(t => t.name === tree)!, { id: matches[0].id });
      } else if (!tree && key === "projects" && matches.length === 1 && access.selected.has("milestones") &&
          !evidence.modules.has("milestones") && !evidence.sources.some(s => s.endsWith("（部分）"))) {
        // Resolve a milestone through its owning project. Never pass a
        // project or task ID to the milestone detail endpoint.
        await evidence.read(userId, tools.find(t => t.name === "list_milestones")!, { projectId: matches[0].id });
        const milestones = [...evidence.records.values()].filter(r => r.module === "milestones" && names.includes(r.title));
        if (!writes.length && milestones.length === 1 && !evidence.sources.some(s => s.endsWith("（部分）"))) {
          await evidence.read(userId, tools.find(t => t.name === "get_milestone")!, { id: milestones[0].id });
        }
      }
    }
    if (key === "notes" && tool.name === "search_notes" && !focus) {
      const records = [...evidence.records.values()].filter(r => r.module === "notes");
      const exact = records.filter(r => r.title.toLowerCase() === String(lookup.args.q).toLowerCase());
      const namedEdit = writes.some(t => t.name === "append_note" || t.name === "update_note") && sourceNoteTitle(topic);
      const record = exact.length === 1 ? exact[0] : !namedEdit && records.length === 1 ? records[0] : null;
      const detail = expectedRead("notes", topic);
      if (record && (detail === "get_note" || detail === "get_note_links" || /修改.*正文|替换|润色|改写/.test(topic))) {
        await evidence.read(userId, tools.find(t => t.name === (detail === "get_note_links" ? detail : "get_note"))!, { id: record.id });
      }
    }
  }
}

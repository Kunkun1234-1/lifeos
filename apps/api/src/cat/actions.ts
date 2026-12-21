import { randomUUID } from "node:crypto";
import type { CatAction, CatRecord } from "@/lib/ai-types";
import type { ToolDefinition } from "../mcp/tools";
import { LifeOsApiError } from "../mcp/api-client";
import { prisma } from "@/lib/prisma";
import { planNotePermanentDelete, planNoteRestore, planNoteSoftDelete } from "@/lib/notes";
import { noteTreeVersion, treeFields } from "@/lib/note-tree-version";
import { domain } from "./scope";
import { readOnly, run, tools } from "./tools";

export const MAX_STEPS = 6;

// Use the same subtree rules as the note routes for both model and local drafts.
export async function previewNoteChanges(userId: string, action: CatAction) {
  const changes = (action.steps ?? [action]).filter(step =>
    ["delete_note", "permanently_delete_note", "restore_note"].includes(step.tool));
  if (!changes.length) return;
  const rows = await prisma.note.findMany({ where: { userId }, select: treeFields });
  const affected = new Set<string>();
  for (const step of changes) {
    const id = String(step.args.id);
    const node = rows.find(r => r.id === id);
    const permanent = step.tool === "permanently_delete_note";
    const restore = step.tool === "restore_note";
    if (!node || !!node.deletedAt !== (permanent || restore)) return "页面状态已变化，请重新查询后再操作。";
    const plan = restore ? planNoteRestore(rows, id) : undefined;
    let ids: string[];
    try {
      ids = plan?.restoredIds ?? (permanent ? planNotePermanentDelete(rows, id) : planNoteSoftDelete(rows, id));
    } catch {
      return "文件夹中仍有活动页面，不能永久删除。";
    }
    if (ids.some(key => affected.has(key))) return "选中的页面有重叠，请只选择最外层的页面。";
    for (const key of ids) affected.add(key);
    step.noteVersion = noteTreeVersion(rows, ids, plan?.detachRootIds);
    const scope = ids.length > 1 ? "将影响 " + ids.length + " 个页面，包含 " + (ids.length - 1) + " 个子页面。" : "只影响当前选中的 1 个页面。";
    step.warning = scope + (permanent ? "永久删除后无法恢复。" : restore ?
      (plan?.detachRootIds.length ? "原父页面仍在垃圾桶，所选页面将恢复到根目录。" : "将恢复到原位置。") : "可在知识库垃圾桶中恢复。");
  }
}
export function bundle(actions: CatAction[]): CatAction {
  if (!actions.length || actions.length > MAX_STEPS) throw new Error("一次请提交 1 至 6 项操作。");
  if (actions.length === 1) return actions[0];
  const unique = new Set(actions.map(action => JSON.stringify([action.tool, action.args])));
  if (unique.size !== actions.length) throw new Error("请去掉重复的操作。");
  return {
    id: randomUUID(), tool: "batch", status: "pending", args: {}, steps: actions,
    title: "共 " + actions.length + " 项操作", warning: "确认后按顺序执行。遇到失败会停止，已成功的操作会保留。",
  };
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const recordFields: Record<string, string> = {
  notes: "note", tasks: "task", habits: "habit", routines: "routine", projects: "project", milestones: "milestone",
  goals: "goal", decisions: "decision", principles: "principle", "periodic-tasks": "task",
};
export function receipt(action: CatAction, data: unknown) {
  action.status = "done";
  const tool = tools.find(t => t.name === action.tool);
  if (!tool || !object(data)) return;
  const key = domain(tool);
  // Only unwrap the object returned by this operation. A linked project,
  // goal or milestone must never become the target of a task follow-up.
  const nested = data[recordFields[key]];
  const result = object(nested) ? nested : data;
  const id = action.args.id ?? result.id;
  const title = result.title ?? result.name ?? result.objective ?? action.target ?? action.args.title;
  if (typeof id === "string" && typeof title === "string" &&
      Object.hasOwn(recordFields, key) &&
      !action.tool.startsWith("permanently_") && (tool.method !== "DELETE" || key === "notes")) {
    const record: CatRecord = { module: key, id, title, ...(action.tool === "delete_note" && { trash: true }) };
    action.record = record;
  }
  if (typeof data.deletedSubtreeSize === "number") action.result = "共处理 " + data.deletedSubtreeSize + " 个页面。";
  if (action.tool === "delete_note" && Array.isArray(data.deletedIds)) {
    action.deletedNoteIds = data.deletedIds.filter((id): id is string => typeof id === "string");
  }
  if (Array.isArray(data.restoredIds)) action.result = "已恢复 " + data.restoredIds.length + " 个页面。";
  if (typeof data.toggledOff === "boolean") action.result = data.toggledOff ? "已取消打卡。" : "已打卡。";
}

const errors: Record<string, string> = {
  "Not found": "记录不存在或已被删除。", "Task not found": "任务已不存在。",
  "Task is already complete": "这项任务已经完成。", "Already checked in for this day": "当天已打卡，没有重复记录。",
  "Cannot check in on a future day": "暂时不能提前打卡。", "Direction mismatch": "打卡方向与习惯设置不符。",
  "Level not reached": "尚未达到该等级。", "Already claimed": "已经领取过这项奖励。",
  "Insufficient gold": "金币余额不足。", "gold 余额不足": "金币余额不足。",
  "Already done": "这项委托已完成。", "Item not found": "找不到该物品或委托。",
  "Decision already reviewed": "这条决策已复盘。", "Cannot review a decision that has no chosen option yet": "请先选定一个决策选项，再复盘。",
};
export function failure(action: CatAction, error?: unknown) {
  action.status = "failed";
  action.result = "未收到成功回执，请先到对应页面核对记录。";
  if (error instanceof LifeOsApiError && error.status < 500 && object(error.payload) && typeof error.payload.error === "string") {
    const text = error.payload.error.slice(0, 180);
    action.result = Object.hasOwn(errors, text) ? errors[text] : text;
  }
}

export function finishBatch(action: CatAction) {
  if (!action.steps) return;
  const done = action.steps.filter(a => a.status === "done").length;
  action.status = done === action.steps.length ? "done" : "failed";
  action.result = "成功 " + done + " / " + action.steps.length + " 项。";
}

export async function executeAction(userId: string, action: CatAction,
  execute: (user: string, tool: ToolDefinition, args: Record<string, unknown>, version?: string) => Promise<unknown> = run) {
  let stopped = false;
  for (const step of action.steps ?? [action]) {
    if (stopped) {
      step.status = "cancelled";
      step.result = "前一项未成功，未执行。";
      continue;
    }
    const tool = tools.find(t => t.name === step.tool && !readOnly(t));
    try {
      if (!tool) throw new Error("Unsupported operation");
      const version = step.noteVersion ?? step.rewardVersion ?? step.transactionVersion;
      const data = await execute(userId, tool, { ...step.args, idempotencyKey: step.id }, version);
      receipt(step, data);
    } catch (error) {
      failure(step, error);
      stopped = true;
    }
  }
  finishBatch(action);
}

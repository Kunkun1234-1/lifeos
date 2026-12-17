import type { Prisma } from "@prisma/client";
import type { CatTurn } from "@/lib/ai-types";
import { prisma } from "@/lib/prisma";

// Only server-generated turns are persisted. Requests never supply history or action arguments.
export function readTurns(value: Prisma.JsonValue): CatTurn[] {
  return Array.isArray(value) ? value as unknown as CatTurn[] : [];
}
export function storeTurns(turns: CatTurn[]): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(turns));
}
export const full = { id: true, title: true, updatedAt: true, revision: true, turns: true } as const;
export const conflict = () => Response.json({ error: "对话已更新，请核对最新内容。" }, { status: 409 });
export const missing = () => Response.json({ error: "没有找到这段对话。" }, { status: 404 });

export async function saveTurns(userId: string, id: string, revision: number, turns: CatTurn[], db: Prisma.TransactionClient = prisma) {
  const updated = await db.catConversation.updateMany({
    where: { id, userId, revision },
    data: { turns: storeTurns(turns), revision: { increment: 1 } },
  });
  return updated.count === 1;
}

// A process can exit between the business API returning and the receipt being saved.
// Only reconcile the audit record. Never repeat a write to find out whether it succeeded.
export async function reconcile(userId: string, thread: { id: string; updatedAt: Date; revision: number; turns: Prisma.JsonValue }) {
  if (Date.now() - thread.updatedAt.getTime() < 120000) return;
  const turns = readTurns(thread.turns);
  const action = turns.at(-1)?.action;
  if (action?.status !== "running") return;
  const audit = await prisma.agentAction.findFirst({
    where: { userId, clientId: "lifeos-cat", toolName: action.tool, idempotencyKey: action.id },
    select: { status: true },
  });
  if (audit?.status === "succeeded") action.status = "done";
  else {
    action.status = "failed";
    action.result = "未收到成功回执，请先到对应页面核对记录。";
  }
  await saveTurns(userId, thread.id, thread.revision, turns);
  return prisma.catConversation.findFirst({ where: { id: thread.id, userId }, select: full });
}

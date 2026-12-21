import { failure, finishBatch, receipt } from "./actions";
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

// A shortcut is often the first message of many different conversations.
// Use the first specific search or selected page to tell those threads apart.
export function conversationTitle(turns: readonly CatTurn[]) {
  const first = turns[0];
  let text = first.question;
  if (first.search && !first.search.q && !first.search.tag) {
    for (const turn of turns.slice(1)) {
      if (!turn.personal) break;
      const subject = turn.search?.q || (turn.search?.tag && "#" + turn.search.tag) ||
        (!turn.search && turn.records?.length === 1 && turn.records[0].module === "notes" && turn.records[0].title);
      if (subject) { text = "知识库 · " + subject; break; }
      if (!turn.search && !turn.listing) { text = turn.question; break; }
    }
  }
  return Array.from(text.replace(/\s+/g, " ")).slice(0, 30).join("");
}
export const full = { id: true, title: true, updatedAt: true, revision: true, turns: true } as const;
export const conflict = () => Response.json({ error: "对话已更新，请核对最新内容。" }, { status: 409 });
export const missing = () => Response.json({ error: "没有找到这段对话。" }, { status: 404 });

export async function saveTurns(userId: string, id: string, revision: number, turns: CatTurn[], db: Prisma.TransactionClient = prisma, title?: string) {
  const updated = await db.catConversation.updateMany({
    where: { id, userId, revision },
    data: { turns: storeTurns(turns), revision: { increment: 1 }, title },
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
  const steps = action.steps ?? [action];
  const audits = await prisma.agentAction.findMany({
    where: { userId, clientId: "lifeos-cat", idempotencyKey: { in: steps.map(step => step.id) } },
    select: { status: true, idempotencyKey: true, toolName: true, result: true },
  });
  for (const step of steps) {
    const audit = audits.find(row => row.idempotencyKey === step.id && row.toolName === step.tool);
    if (audit?.status === "succeeded") receipt(step, audit.result);
    else failure(step);
  }
  finishBatch(action);
  await saveTurns(userId, thread.id, thread.revision, turns);
  return prisma.catConversation.findFirst({ where: { id: thread.id, userId }, select: full });
}

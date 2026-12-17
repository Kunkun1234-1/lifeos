import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { conflict, full, missing, readTurns, saveTurns } from "../../../../cat/turns";
import { readOnly, run, tools } from "../../../../cat/tools";
import { LifeOsApiError } from "../../../../mcp/api-client";

const Decision = z.object({
  id: z.string().cuid(), revision: z.number().int().positive(),
  actionId: z.string().uuid(), decision: z.enum(["confirm", "cancel"]),
}).strict();

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const parsed = Decision.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请重新核对操作。" }, { status: 400 });
  const { id, revision, actionId, decision } = parsed.data;
  const thread = await prisma.catConversation.findFirst({ where: { id, userId }, select: full });
  if (!thread) return missing();
  const turns = readTurns(thread.turns);
  const action = turns.at(-1)?.action;
  if (revision !== thread.revision || action?.id !== actionId || action.status !== "pending") return conflict();

  // Claim the saved proposal before calling a business endpoint, even across tabs.
  action.status = decision === "cancel" ? "cancelled" : "running";
  if (!await saveTurns(userId, id, revision, turns)) return conflict();
  if (decision === "confirm") {
    const tool = tools.find(t => t.name === action.tool && !readOnly(t));
    try {
      if (!tool) throw new Error("Unsupported operation");
      await run(userId, tool, { ...action.args, idempotencyKey: action.id });
      action.status = "done";
    } catch (error) {
      action.status = "failed";
      action.result = "未收到成功回执，请先到对应页面核对记录。";
      if (error instanceof LifeOsApiError && error.status < 500) {
        const detail = z.object({ error: z.string() }).safeParse(error.payload);
        if (detail.success) action.result = detail.data.error.slice(0, 180);
      }
    }
    if (!await saveTurns(userId, id, revision + 1, turns)) return conflict();
  }
  return Response.json({ ...thread, turns, updatedAt: new Date(), revision: revision + (decision === "cancel" ? 1 : 2) });
}

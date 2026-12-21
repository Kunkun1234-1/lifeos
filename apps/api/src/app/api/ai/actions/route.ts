import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { conflict, full, missing, readTurns, saveTurns } from "../../../../cat/turns";
import { executeAction } from "../../../../cat/actions";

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
  for (const step of action.steps ?? []) step.status = action.status;
  if (!await saveTurns(userId, id, revision, turns)) return conflict();
  if (decision === "confirm") {
    await executeAction(userId, action);
    if (!await saveTurns(userId, id, revision + 1, turns)) return conflict();
  }
  return Response.json({ ...thread, turns, updatedAt: new Date(), revision: revision + (decision === "cancel" ? 1 : 2) });
}

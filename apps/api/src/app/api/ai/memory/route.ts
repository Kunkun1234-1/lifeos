import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { MEMORY_LIMIT, validateMemory, extractMemories, sameMemory } from "@/lib/cat-memory";
import { getMemory, writeMemory, changed, MemoryConflict } from "../../../../cat/memory";
import { readTurns } from "../../../../cat/turns";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string) => Response.json({ error }, { status: 400 });
const id = z.string().uuid();
const text = z.string().trim();
const version = { revision: z.number().int().nonnegative() };
const Input = z.discriminatedUnion("action", [
  z.object({ ...version, action: z.literal("toggle"), enabled: z.boolean() }).strict(),
  z.object({ ...version, action: z.literal("save"), id: id.optional(), text }).strict(),
  z.object({ ...version, action: z.literal("remove"), id }).strict(),
  z.object({ ...version, action: z.literal("clear") }).strict(),
]);

export async function GET(req: Request) {
  const userId = await getCurrentUserId();
  const state = await getMemory(userId);
  if (new URL(req.url).searchParams.get("history") !== "1") return Response.json(state, { headers });
  if (!state.enabled) return fail("请先开启长期记忆。");
  // Scan only on explicit request. No model call, no background backfill after deletion.
  const threads = await prisma.catConversation.findMany({
    where: { userId }, orderBy: { updatedAt: "desc" }, take: 20, select: { turns: true },
  });
  const suggestions: string[] = [];
  for (const thread of threads) {
    for (const turn of readTurns(thread.turns).reverse()) {
      if (!turn.personal || turn.action) continue;
      for (const fact of extractMemories(turn.question)) {
        if (!state.entries.some(e => sameMemory(e.text, fact)) && !suggestions.some(t => sameMemory(t, fact))) suggestions.push(fact);
        if (suggestions.length >= 12) return Response.json(suggestions, { headers });
      }
    }
  }
  return Response.json(suggestions, { headers });
}

export async function PATCH(req: Request) {
  const userId = await getCurrentUserId();
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("请检查记忆内容。");
  const input = parsed.data;
  const state = await getMemory(userId);
  if (state.revision !== input.revision) return changed();
  if (input.action === "toggle") state.enabled = input.enabled;
  else if (input.action === "clear") state.entries = [];
  else {
    if (input.id && !state.entries.some(e => e.id === input.id)) return changed();
    const rest = state.entries.filter(e => e.id !== input.id);
    if (input.action === "remove") state.entries = rest;
    else {
      const error = validateMemory(input.text);
      if (error) return fail(error);
      if (rest.length >= MEMORY_LIMIT) return fail("记忆已满，请先删除一条。");
      if (rest.some(e => sameMemory(e.text, input.text))) return fail("这条记忆已经存在。");
      state.entries = [{ id: input.id ?? randomUUID(), text: input.text }, ...rest];
    }
  }
  try {
    return Response.json(await writeMemory(prisma, userId, state), { headers });
  } catch (e) {
    if (e instanceof MemoryConflict) return changed();
    throw e;
  }
}

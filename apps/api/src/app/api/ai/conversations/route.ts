import { randomUUID } from "node:crypto";
import { extractMemories, explicitMemory, incorporate, recall } from "@/lib/cat-memory";
import { getMemory, writeMemory, changed, MemoryConflict } from "../../../../cat/memory";
import { libraryScopes, type CatTurn } from "@/lib/ai-types";
import { libraryQuestion } from "@/lib/assistant-pages";
import { z } from "zod";
import { reply } from "../../../../cat/assistant";
import { deviceConnection, DeviceInference, deviceRequest } from "../../../../cat/device";
import { noteList } from "../../../../cat/direct";
import { previewNoteChanges } from "../../../../cat/actions";
import { accessFor, blockedRead, modules } from "../../../../cat/scope";
import { conversationTitle, readTurns, reconcile, storeTurns, saveTurns, full, missing, conflict } from "../../../../cat/turns";
import { getLLM, LLMError } from "@/lib/llm";
import { getCurrentUserId } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

class ThreadConflict extends Error {}
const select = { id: true, title: true, updatedAt: true, revision: true } as const;
export const maxDuration = 120;
const Thread = z.object({
  id: z.string().cuid().optional(),
  revision: z.number().int().nonnegative(),
}).strict();
const Send = z.union([
  Thread.extend({
    personal: z.boolean().default(false), noteId: z.string().cuid().optional(),
    device: deviceRequest.optional(),
    question: z.string().trim().min(1).max(2000),
  }),
  Thread.extend({
    personal: z.literal(true),
    library: z.object({ scope: z.enum(libraryScopes), q: z.string().trim().max(200) }).strict(),
  }),
]);
export async function GET(req: Request) {
  const userId = await getCurrentUserId();
  const id = new URL(req.url).searchParams.get("id");
  const headers = { "Cache-Control": "private, no-store" };
  if (id !== null) {
    const thread = await prisma.catConversation.findFirst({ where: { id, userId }, select: full });
    if (!thread) return missing();
    const recovered = await reconcile(userId, thread);
    return recovered === null ? missing() : Response.json(recovered ?? thread, { headers });
  }
  const threads = await prisma.catConversation.findMany({ where: { userId }, select, orderBy: { updatedAt: "desc" } });
  return Response.json(threads, { headers });
}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const parsed = Send.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "每条消息请写 1 到 2000 字。" }, { status: 400 });
  const { id, revision } = parsed.data;
  const library = "library" in parsed.data ? parsed.data.library : undefined;
  const question = "question" in parsed.data ? parsed.data.question : libraryQuestion(parsed.data.library);
  const thread = id ? await prisma.catConversation.findFirst({ where: { id, userId }, select: full }) : null;
  if (id && !thread) return missing();
  if ((thread?.revision ?? 0) !== revision) return conflict();
  const turns = readTurns(thread?.turns ?? []);
  const status = turns.at(-1)?.action?.status;
  if (status === "pending" || status === "running") return conflict();
  if (turns.length >= 50) return Response.json({ error: "这段对话已满，请新建对话。" }, { status: 400 });
  if (!rateLimit(userId + ":cat-requests", 48, 60000).ok) {
    return Response.json({ error: "先歇一会儿，一分钟后再试。" }, { status: 429 });
  }
  try {
    const { personal } = parsed.data;
    const device = "device" in parsed.data && parsed.data.device
      ? deviceConnection(userId, parsed.data.device) : null;
    const memory = personal && !library && !blockedRead(question) ? await getMemory(userId) : null;
    const recordRequest = /^(?:猫猫[，, ]*)?(?:请|麻烦)?(?:你)?(?:帮我)?记(?:一下|下)/.test(question)
      && (Object.values(modules).some(re => re.test(question)) || accessFor(question).action);
    const facts = memory?.enabled && !recordRequest ? extractMemories(question) : [];
    const relevant = memory?.enabled ? recall(memory.entries, question).map(m => m.text) : [];
    const rememberOnly = !recordRequest && explicitMemory(question) && !/[？?]|[，,。；]\s*(?:帮|请|给我|安排|建议|如何|怎么)/.test(question);
    // Handle direct requests locally so the model cannot falsely claim a save.
    let turn: CatTurn;
    if (library) {
      // The search box is always a literal lookup, even with quotes or commands in its text.
      turn = await noteList(userId, question, {
        ...(library.q && { q: library.q }),
        ...(library.scope === "folders" && { kind: "folder" }),
        ...(library.scope === "archive" && { archived: true }),
        ...(library.scope === "trash" && { trash: true }),
      });
    } else if (rememberOnly) {
      turn = { question, personal, answer: !personal ? "普通聊天不会保存长期记忆。勾选「结合应用数据」后再告诉我吧。"
        : !memory?.enabled ? "长期记忆已暂停，可在「设置 → AI 模型」中开启。"
        : !facts.length ? "这次没有保存。请用一句简短的话描述固定习惯或偏好，避免临时安排和敏感信息。"
        : "记住了。下次新建对话时，我也会参考这个偏好。" };
    } else {
      turn = await reply(userId, device ?? await getLLM(userId), turns, question, personal, relevant,
        personal && "noteId" in parsed.data ? parsed.data.noteId : undefined);
    }
    device?.checkComplete();
    if (turn.action) {
      const error = await previewNoteChanges(userId, turn.action);
      if (error) return Response.json({ error }, { status: 409 });
    }
    const next = memory?.enabled && facts.length && !turn.action
      ? incorporate(memory.entries, facts, randomUUID) : null;
    if (next?.saved.length) turn.remembered = next.saved;
    if (next?.full) {
      turn.memoryFull = true;
      if (rememberOnly) turn.answer = "记忆已满，有些内容没有保存。请先在设置中整理记忆。";
    }
    turns.push(turn);
    const title = conversationTitle(turns);
    const saved = await prisma.$transaction(async db => {
      if (memory && next?.saved.length) await writeMemory(db, userId, { ...memory, entries: next.entries });
      if (!id) {
        return db.catConversation.create({ data: { userId, title, turns: storeTurns(turns) }, select: full });
      }
      if (!await saveTurns(userId, id, revision, turns, db, title)) throw new ThreadConflict();
      return { ...thread, turns, title, revision: revision + 1, updatedAt: new Date() };
    });
    return Response.json(saved, { status: id ? 200 : 201 });
  } catch (e) {
    if (e instanceof DeviceInference) return Response.json({ devicePrompt: e.prompt, progress: e.progress }, {
      status: 202, headers: { "Cache-Control": "private, no-store" },
    });
    if (e instanceof ThreadConflict) return conflict();
    if (e instanceof MemoryConflict) return changed();
    if (e instanceof LLMError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export async function DELETE(req: Request) {
  const userId = await getCurrentUserId();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return missing();
  const thread = await prisma.catConversation.findFirst({ where: { id, userId }, select: full });
  if (!thread) return missing();
  if (readTurns(thread.turns).at(-1)?.action?.status === "running") return conflict();
  const result = await prisma.catConversation.deleteMany({ where: { id, userId, revision: thread.revision } });
  return result.count ? Response.json({ ok: true }) : missing();
}

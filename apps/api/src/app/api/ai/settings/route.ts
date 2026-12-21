import { z } from "zod";
import { aiState, chat, LLMError, parseModelObject, sealKey } from "@/lib/llm";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId } from "@/lib/user";
import { thinkingModes, type AiRun } from "@/lib/ai-types";
import { modelId, runMode } from "@/lib/ai-models";

export const maxDuration = 90;
const Mode = z.enum(thinkingModes);
const Server = z.object({ server: z.literal(true), thinkingMode: Mode.optional() }).strict();
const Personal = z.object({
  thinkingMode: Mode.optional(),
  endpoint: z.string().min(1).max(512),
  model: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_.:/-]+$/),
  key: z.string().trim().max(1024).regex(/^[!-~]*$/),
}).strict();

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const status = async (userId: string) => Response.json((await aiState(userId)).settings, {
  headers: { "Cache-Control": "private, no-store" },
});

export async function GET() {
  return status(await getCurrentUserId());
}

async function configure(req: Request, test: boolean) {
  const userId = await getCurrentUserId();
  if (!rateLimit(userId + ":ai-settings", 10, 60000).ok) return fail("操作太频繁，稍后再试。", 429);
  const data = await req.json().catch(() => null);
  const { settings, connection } = await aiState(userId);
  try {
    let candidate = connection;
    let reuse = false;
    const server = Server.safeParse(data);
    if (server.success) {
      if (settings.endpoint || !connection) return fail("当前没有可用的默认连接。");
      candidate = { ...connection, thinkingMode: server.data.thinkingMode ?? settings.thinkingMode };
    } else {
      const parsed = Personal.safeParse(data);
      if (!parsed.success) return fail("请检查模型名称和 API 密钥格式。");
      const { endpoint, model, key } = parsed.data;
      if (!settings.endpoints.some(item => item.url === endpoint)) return fail("不支持这个服务地址。");
      // Never reuse a server credential, or forward an existing key to a new host.
      const stored = settings.endpoint === endpoint ? connection?.key : null;
      if (!key && !stored) return fail("请输入该服务的 API 密钥。");
      reuse = !key;
      candidate = { endpoint, model: modelId(endpoint, model), key: key || stored!,
        thinkingMode: parsed.data.thinkingMode ?? settings.thinkingMode };
    }
    if (!candidate) return fail("请先配置模型。");
    const { thinkingMode, endpoint, model, key } = candidate;
    if (thinkingMode !== "auto" && runMode(candidate, true) !== thinkingMode) {
      return fail("此模型不支持所选思考模式，请选择自动或更换模型。");
    }
    if (test) {
      let aiRun: AiRun | undefined;
      const probe = await chat(candidate, {
        messages: [{ role: "user", content: '这是连接测试。请只返回这个 JSON 对象 {"answer":"OK"}' }],
        maxTokens: 256, allowJsonPromptFallback: true,
        timeoutMs: thinkingMode === "deep" ? 75000 : 15000, onUsage: run => { aiRun = run; },
      }, true);
      if (!z.object({ answer: z.string().trim().min(1) }).safeParse(parseModelObject(probe)).success) {
        return fail("模型可连接，但未能按要求返回 JSON。请更换支持结构化问答的模型后重试。");
      }
      return Response.json({ ok: true, aiRun });
    }
    if (reuse) {
      const saved = await prisma.aiConnection.updateMany({
        where: { userId, endpoint, sealedKey: { not: null } }, data: { enabled: true, model, thinkingMode },
      });
      if (!saved.count) return fail("连接已更改，请刷新后重试。", 409);
    } else {
      const values = server.success ? { enabled: true, thinkingMode }
        : { enabled: true, endpoint, model, thinkingMode, sealedKey: sealKey(userId, endpoint, key) };
      await prisma.aiConnection.upsert({ where: { userId }, create: { userId, ...values }, update: values });
    }
    return status(userId);
  } catch (e) {
    if (e instanceof LLMError) return fail(e.message, e.status);
    throw e;
  }
}

export const POST = (req: Request) => configure(req, true);
export const PUT = (req: Request) => configure(req, false);

export async function PATCH(req: Request) {
  const userId = await getCurrentUserId();
  const parsed = z.object({ enabled: z.boolean() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("请选择启用或停用。");
  const { enabled } = parsed.data;
  await prisma.aiConnection.upsert({ where: { userId }, create: { userId, enabled }, update: { enabled } });
  return status(userId);
}

export async function DELETE() {
  const userId = await getCurrentUserId();
  await prisma.aiConnection.deleteMany({ where: { userId } });
  return status(userId);
}

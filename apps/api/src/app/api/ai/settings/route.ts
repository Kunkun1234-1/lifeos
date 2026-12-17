import { z } from "zod";
import { aiState, chat, LLMError, sealKey } from "@/lib/llm";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId } from "@/lib/user";

const Personal = z.object({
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
    if (test && data?.server === true) {
      if (settings.endpoint || !connection) return fail("当前没有可测试的默认连接。");
    } else {
      const parsed = Personal.safeParse(data);
      if (!parsed.success) return fail("请检查模型名称和 API 密钥格式。");
      const { endpoint, model, key } = parsed.data;
      if (!settings.endpoints.some(item => item.url === endpoint)) return fail("不支持这个服务地址。");
      // Never reuse a server credential, or forward an existing key to a new host.
      const stored = settings.endpoint === endpoint ? connection?.key : null;
      if (!key && !stored) return fail("请输入该服务的 API 密钥。");
      candidate = { endpoint, model, key: key || stored! };
    }
    if (!candidate) return fail("请先配置模型。");
    if (test) {
      await chat(candidate, { messages: [{ role: "user", content: "请只回答 OK" }], maxTokens: 32, timeoutMs: 15000 });
      return Response.json({ ok: true });
    }
    const { endpoint, model, key } = candidate;
    const values = { enabled: true, endpoint, model, sealedKey: sealKey(userId, endpoint, key) };
    await prisma.aiConnection.upsert({ where: { userId }, create: { userId, ...values }, update: values });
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

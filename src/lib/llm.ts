// Server only. Credentials never belong in user preferences or client responses.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { AiConnection } from "@prisma/client";
import { prisma } from "./prisma";
import type { AiEndpoint, AiRun, AiSettings, ThinkingMode } from "./ai-types";
import { deepseek, openai, modelId, modelParams, providerFor, runMode, runReceipt, type ModelConfig } from "./ai-models";

export type ChatOptions = {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  complex?: boolean;
  // Some endpoints reject response_format or replace invalid JSON with spaces.
  allowJsonPromptFallback?: boolean;
  onUsage?: (run: AiRun) => void;
};

type Connection = ModelConfig & { key: string; serverDefault?: boolean };

export class LLMError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
    this.name = "LLMError";
  }
}

const serverModel = () => process.env.DEEPSEEK_MODEL?.trim() || "deepseek-flash";
const serverEndpoint = () => (process.env.DEEPSEEK_BASE_URL?.trim() || deepseek).replace(/\/+$/, "");

// Dashboard pastes can include an entire Authorization header, paired
// quotes or a literal trailing line break. Never rewrite a personal key.
function serverCredential() {
  const raw = process.env.DEEPSEEK_API_KEY?.trim() ?? "";
  if (serverEndpoint() !== deepseek) return raw;
  return raw.replace(/(?:\\r)?\\n$/, "").trim()
    .replace(/^(['"])(.+)\1$/, "$2").replace(/^(?:Authorization:\s*)?Bearer\s+/i, "").trim();
}

// Only administrator-approved destinations may receive credentials. Never follow redirects.
function endpoints(): AiEndpoint[] {
  const list = [
    { url: deepseek, label: "DeepSeek", model: "deepseek-flash" },
    { url: openai, label: "OpenAI", model: "gpt-5.4-mini" },
  ];
  for (const entry of (process.env.LLM_ALLOWED_BASE_URLS || "").split(",")) {
    const url = entry.trim().replace(/\/+$/, "");
    if (!url || list.some(item => item.url === url) || !URL.canParse(url)) continue;
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.search || parsed.hash) continue;
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname))) continue;
    list.push({ url, label: parsed.host, model: "" });
  }
  return list;
}

function encryptionKey(userId: string) {
  const secret = process.env.LLM_ENCRYPTION_KEY || process.env.API_JWT_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new LLMError("服务端尚未配置密钥保护。", 503);
  return Buffer.from(hkdfSync("sha256", secret, userId, "lifeos/ai-key/v1", 32));
}

export function sealKey(userId: string, endpoint: string, key: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(userId), iv);
  cipher.setAAD(Buffer.from(endpoint));
  const encrypted = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

function openKey(row: AiConnection) {
  const buf = Buffer.from(row.sealedKey!, "base64");
  const decoder = createDecipheriv("aes-256-gcm", encryptionKey(row.userId), buf.subarray(0, 12));
  decoder.setAAD(Buffer.from(row.endpoint!));
  decoder.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decoder.update(buf.subarray(28)), decoder.final()]).toString("utf8");
}

export async function aiState(userId: string) {
  const row = await prisma.aiConnection.findUnique({ where: { userId } });
  const providers = endpoints();
  const serverKey = serverCredential();
  const enabled = row?.enabled ?? true;
  const thinkingMode: ThinkingMode = row?.thinkingMode === "deep" || row?.thinkingMode === "fast" ? row.thinkingMode : "auto";
  const defaultModel = modelId(serverEndpoint(), serverModel());
  let connection: Connection | null = null;
  if (row?.endpoint) {
    if (row.model && row.sealedKey && providers.some(p => p.url === row.endpoint)) {
      try {
        connection = { endpoint: row.endpoint, key: openKey(row), model: modelId(row.endpoint, row.model), thinkingMode };
      } catch { /* Key rotation requires re-entry. Never fall back to a different provider. */ }
    }
  } else if (serverKey) {
    connection = { endpoint: serverEndpoint(), key: serverKey, model: defaultModel, thinkingMode, serverDefault: true };
  }
  const settings: AiSettings = {
    endpoints: providers, thinkingMode, serverProvider: providerFor(serverEndpoint()), serverModel: serverKey ? defaultModel : null,
    endpoint: row?.endpoint ?? null, model: connection?.model ?? row?.model ?? "",
    enabled, configured: enabled && !!connection, hasKey: !!row?.endpoint && !!connection,
  };
  return { settings, connection };
}

export async function getLLM(userId: string) {
  const { settings, connection } = await aiState(userId);
  return settings.enabled ? connection : null;
}

export async function chat(connection: Connection, opts: ChatOptions, json = false): Promise<string> {
  const controller = new AbortController();
  const complex = opts.complex ?? false;
  const deep = runMode(connection, complex) === "deep";
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? (deep ? 75000 : 30000));
  try {
    const request = (jsonMode: boolean) => fetch(connection.endpoint + "/chat/completions", {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { Authorization: "Bearer " + connection.key, "Content-Type": "application/json" },
      body: JSON.stringify({
        ...modelParams(connection, complex, opts.maxTokens ?? 800, opts.temperature),
        messages: opts.messages,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });
    // Both attempts share the original deadline. Never retry an application action here.
    const modes = json && opts.allowJsonPromptFallback ? [true, false] : [json];
    for (const jsonMode of modes) {
      const res = await request(jsonMode);
      const canRetry = jsonMode && modes.length > 1;
      if (!res.ok) {
        if (canRetry && [400, 422].includes(res.status) &&
          /response[_ ]format|json[_ ](?:object|mode)/i.test((await res.text()).slice(0, 2000))) continue;
        if ([401, 402, 403].includes(res.status)) {
          const issue = res.status === 401 ? "密钥无效或已过期" : res.status === 402 ? "额度不足" : "没有访问权限";
          throw new LLMError(connection.serverDefault
            ? "服务器默认模型" + issue + "。可在 AI 模型设置中选择个人连接。"
            : "当前模型" + issue + "，请在 AI 模型设置中检查个人连接。");
        }
        if (res.status === 429) throw new LLMError("模型请求过于频繁或额度不足，请稍后再试。", 429);
        if ([400, 404, 422].includes(res.status)) throw new LLMError("请检查模型名称和接口兼容性。");
        throw new LLMError("模型服务暂时不可用，请稍后再试。");
      }
      const data = await res.json();
      const choice = data?.choices?.[0];
      if (choice?.finish_reason === "length") throw new LLMError("模型输出达到上限，请缩小问题范围后重试。");
      const text = choice?.message?.content;
      if (typeof text !== "string") break;
      opts.onUsage?.(runReceipt(connection, complex, data?.usage?.completion_tokens_details?.reasoning_tokens,
        typeof choice.message.reasoning_content === "string" && choice.message.reasoning_content.trim().length > 0));
      if (text.trim()) return text.trim();
      if (!canRetry || choice.finish_reason !== "stop") break;
    }
    throw new LLMError("模型没有返回文字，请重试。");
  } catch (e) {
    if (e instanceof LLMError) throw e;
    if (controller.signal.aborted) throw new LLMError("模型响应超时，请重试。", 504);
    throw new LLMError("未能连接模型服务，请检查网络和设置。");
  } finally {
    clearTimeout(timeout);
  }
}

export function parseModelObject(text: string): unknown {
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  try { return JSON.parse(fenced?.[1] ?? text); } catch { return null; }
}

export async function chatJSON<T = unknown>(connection: Connection, opts: ChatOptions): Promise<T> {
  const text = await chat(connection, { allowJsonPromptFallback: true, ...opts }, true);
  const result = parseModelObject(text);
  if (!result || typeof result !== "object") throw new LLMError("模型返回格式异常，请重试。");
  return result as T;
}

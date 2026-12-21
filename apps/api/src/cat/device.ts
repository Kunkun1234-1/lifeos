import { createHash } from "node:crypto";
import { z } from "zod";
import { deepseek, runMode } from "@/lib/ai-models";
import { localModelId, thinkingModes, type DevicePrompt } from "@/lib/ai-types";
import { LLMError, type ChatOptions } from "@/lib/llm";

export const deviceRequest = z.object({
  model: z.enum(["deepseek-flash", "deepseek-v4-pro", localModelId]),
  thinkingMode: z.enum(thinkingModes),
  answers: z.array(z.object({
    observedAt: z.number().int().nonnegative().optional(),
    tag: z.string().regex(/^[a-f0-9]{64}$/), content: z.string().trim().min(1).max(24000),
  }).strict()).max(8),
}).strict().refine(d => d.model !== localModelId || d.thinkingMode === "fast");

export class DeviceInference {
  progress?: string;
  constructor(readonly prompt: DevicePrompt) {}
}

// Re-run scoped reads for every step. The tag detects stale data, it never
// authorizes a read or a write. Device output goes through the same parser,
// permissions, target checks, stored proposal and explicit confirmation.
export function deviceConnection(userId: string, request: z.infer<typeof deviceRequest>) {
  let cursor = 0;
  const observedAt = request.answers[0]?.observedAt ?? Date.now();
  const local = request.model === localModelId;
  const config = { endpoint: local ? "lifeos:local" : deepseek, model: request.model, thinkingMode: request.thinkingMode };
  return {
    ...config,
    observedAt,
    replay: request.answers.length > 0,
    checkComplete() {
      if (cursor !== request.answers.length) throw stale();
    },
    async complete(options: ChatOptions, json = false): Promise<string> {
      const mode = local ? "fast" : runMode(config, !!options.complex);
      const payload = {
        model: request.model, messages: options.messages, deep: mode === "deep",
        limit: options.maxTokens ?? 800, json,
      };
      // A turn may cross a clock minute. Ignore only our own overview clock,
      // keeping the date, zone, all records and user-provided text intact.
      const messages = payload.messages.map((m, i) => {
        if (!json || m.role !== "user" || i === 0) return m;
        try {
          const envelope = JSON.parse(m.content);
          if (typeof envelope?.今日概览?.time !== "string" || !("用户问题" in envelope)) return m;
          envelope.今日概览.time = envelope.今日概览.time.replace(/ \d\d:\d\d /, " ");
          return { ...m, content: JSON.stringify(envelope) };
        } catch { return m; }
      });
      const tag = createHash("sha256").update(JSON.stringify([userId, cursor, { ...payload, messages }])).digest("hex");
      const answer = request.answers[cursor];
      if (!answer) throw new DeviceInference({ ...payload, tag, observedAt });
      if (answer.tag !== tag) throw stale();
      cursor++;
      options.onUsage?.({ model: config.model, mode, desktop: true });
      return answer.content;
    },
  };
}

function stale() {
  return new LLMError("生成期间相关记录发生了变化，未提交操作。请重新发送问题。", 409);
}

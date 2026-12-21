import { localModelId, type AiRun, type AiSettings, type ThinkingMode } from "./ai-types";

export const deepseek = "https://api.deepseek.com";
export const openai = "https://api.openai.com/v1";
export const modelChoices = {
  deepseek: [
    { id: "deepseek-flash", name: "DeepSeek Flash", thinking: true },
    { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", thinking: true },
  ],
  openai: [
    { id: "gpt-5.4-mini", name: "GPT-5.4 mini", thinking: true },
    { id: "gpt-5.4", name: "GPT-5.4", thinking: true },
    { id: "gpt-4o-mini", name: "GPT-4o mini", thinking: false },
  ],
  other: [],
};

export function providerFor(endpoint: string): AiSettings["serverProvider"] {
  return endpoint === deepseek ? "deepseek" : endpoint === openai ? "openai" : "other";
}

// Legacy DeepSeek aliases used to encode the thinking switch in the model ID.
// Resolve only on DeepSeek's own endpoint. Never rewrite custom gateway IDs.
export function modelId(endpoint: string, id: string) {
  return endpoint === deepseek && ["deepseek-chat", "deepseek-reasoner", "deepseek-v4-flash"].includes(id)
    ? "deepseek-flash" : id;
}

export function needsThinking(question: string, modules = 0) {
  const text = question.replace(/「[^」]*」|“[^”]*”|"[^"]*"/g, "");
  return modules > 1 || text.length >= 180 ||
    /深度思考|仔细想|分析|推理|评估|比较|对比|权衡|优先级排序|排优先级|规划|制定|拆解|方案|取舍|优化|策略|利弊|为什么|怎么安排|如何安排|复盘一下|帮我复盘|总结一下|建议|推荐|适合做什么|怎样做|怎么办|预算分配|安排.{0,10}(一周|本周|下周|明天|计划)|排一下|制定计划|做个计划|安排一下|安排今天|给我排|排个日程|(?:本周|下周|一周|明天).{0,10}(安排|计划)|\b(?:analy[sz]e|reason|compare|plan|prioriti[sz]e|recommend|evaluate|strategy|why)\b/i.test(text);
}

export type ModelConfig = { endpoint: string; model: string; thinkingMode: ThinkingMode };
export function runMode(config: ModelConfig, complex: boolean): AiRun["mode"] {
  const model = modelChoices[providerFor(config.endpoint)].find(m => m.id === modelId(config.endpoint, config.model));
  if (!model) return "provider";
  if (!model.thinking) return "fast";
  return config.thinkingMode === "deep" || (config.thinkingMode === "auto" && complex) ? "deep" : "fast";
}

// Only send parameters supported by the selected provider and model.
export function modelParams(config: ModelConfig, complex: boolean, limit: number, temperature = 0.7) {
  const mode = runMode(config, complex);
  const model = modelId(config.endpoint, config.model);
  const deep = mode === "deep";
  const max = deep ? Math.max(limit, 8192) : limit;
  if (mode !== "provider" && config.endpoint === deepseek) {
    return { model, max_tokens: max, thinking: { type: deep ? "enabled" : "disabled" },
      ...(deep ? { reasoning_effort: "high" } : {}) };
  }
  if (mode !== "provider" && config.endpoint === openai && model.startsWith("gpt-5.")) {
    return { model, max_completion_tokens: max, reasoning_effort: deep ? "high" : "none" };
  }
  return { model, max_tokens: max, temperature };
}

// Keep only the public model ID and usage metadata. Never persist raw reasoning.
export function runReceipt(config: ModelConfig, complex: boolean, tokens: unknown, hasReasoning: boolean): AiRun {
  const mode = runMode(config, complex);
  const count = typeof tokens === "number" && Number.isSafeInteger(tokens) && tokens >= 0 ? tokens : undefined;
  return { model: modelId(config.endpoint, config.model), mode,
    ...(count != null ? { reasoningTokens: count } : {}),
    ...(hasReasoning || (count ?? 0) > 0 ? { verified: true } : {}) };
}

export function runLabel(run: AiRun) {
  if (run.desktop && run.model === localModelId) return "本机模型 · Qwen3 4B";
  const label = run.verified ? "深度思考" : run.mode === "deep" ? "已请求深度思考"
    : run.mode === "fast" ? "快速回答" : "模型默认";
  return (run.desktop ? "桌宠模型 · " : "") + label +
    (run.reasoningTokens ? " · " + run.reasoningTokens.toLocaleString("zh-CN") + " 推理 tokens" : "");
}

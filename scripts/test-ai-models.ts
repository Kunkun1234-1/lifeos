import assert from "node:assert/strict";
import { deepseek, openai, modelId, modelParams, needsThinking, runLabel, runMode, runReceipt, type ModelConfig } from "../src/lib/ai-models";

import { localModelId } from "../src/lib/ai-types";

assert.equal(runLabel({ model: localModelId, mode: "fast", desktop: true }), "本机模型 · Qwen3 4B");
assert.doesNotMatch(runLabel({ model: localModelId, mode: "provider" }), /本机/);

const config: ModelConfig = { endpoint: deepseek, model: "deepseek-chat", thinkingMode: "auto" };
assert.equal(modelId(deepseek, "deepseek-reasoner"), "deepseek-flash");
assert.equal(modelId("https://example.org", "deepseek-chat"), "deepseek-chat");
for (const q of ["你好", "查一下我的笔记", "帮我新建任务「分析项目」", "查看树脂", "查一下"]) {
  assert.equal(runMode(config, needsThinking(q)), "fast", q);
}
for (const q of ["帮我规划下周", "复盘一下这个月", "给我分析一下消费", "帮我决定优先级排序", "Compare these options"]) {
  assert.equal(runMode(config, needsThinking(q)), "deep", q);
}
assert.ok(needsThinking("一起看一下", 2));
assert.equal(runMode({ ...config, thinkingMode: "fast" }, true), "fast");
assert.equal(runMode({ ...config, thinkingMode: "deep" }, false), "deep");
assert.deepEqual(modelParams(config, false, 1200), { model: "deepseek-flash", max_tokens: 1200, thinking: { type: "disabled" } });
assert.deepEqual(modelParams({ ...config, model: "deepseek-v4-pro" }, true, 1200), {
  model: "deepseek-v4-pro", max_tokens: 8192, thinking: { type: "enabled" }, reasoning_effort: "high",
});
for (const model of ["gpt-5.4-mini", "gpt-5.4"]) {
  const ai = { ...config, endpoint: openai, model };
  assert.deepEqual(modelParams(ai, true, 800), { model, max_completion_tokens: 8192, reasoning_effort: "high" });
  assert.equal(modelParams(ai, false, 800).reasoning_effort, "none");
}
assert.equal(runMode({ ...config, endpoint: openai, model: "gpt-4o-mini" }, true), "fast");
assert.deepEqual(modelParams({ ...config, endpoint: "https://example.org" }, true, 500), {
  model: "deepseek-chat", max_tokens: 500, temperature: 0.7,
});
assert.match(runLabel(runReceipt(config, true, undefined, false)), /已请求/);
assert.equal(runLabel(runReceipt(config, true, undefined, true)), "深度思考");
assert.match(runLabel(runReceipt(config, true, 91, false)), /91/);
assert.equal(runLabel(runReceipt(config, false, 0, false)), "快速回答");
console.log("AI mode selection, provider payloads and response receipts passed");

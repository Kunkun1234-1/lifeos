import { balancePools, describeBalances } from "../apps/api/src/cat/balance";
import assert from "node:assert/strict";
import { label, proposal, readOnly, schemaFor, summarize, tools } from "../apps/api/src/cat/tools";

const get = (name: string) => {
  const tool = tools.find(t => t.name === name);
  assert.ok(tool, name);
  return tool;
};

for (const tool of tools) {
  assert.equal(readOnly(tool), tool.method === "GET", tool.name);
  assert.equal(tool.openWorld ?? false, false);
  assert.ok(!tool.route.startsWith("/api/ai/"));
  assert.ok(!JSON.stringify(schemaFor(tool)).includes("idempotencyKey"), tool.name);
  assert.ok(label(tool));
}

const targets = new Map<string, string>();
const record = summarize({
  id: "task-id", title: "写提纲", notes: "private", userId: "private",
  nested: { email: "private", preferences: { theme: "private" }, sealedKey: "private" },
}, targets);
assert.doesNotMatch(JSON.stringify(record), /private/);
assert.throws(() => proposal(get("get_assets"), {}, targets));
assert.throws(() => proposal(get("update_profile"), { preferences: {} }, targets));
assert.throws(() => proposal(get("complete_task"), { id: "missing" }, targets));
assert.throws(() => proposal(get("create_task"), { title: "任务", projectId: "unknown" }, targets));
const task = proposal(get("complete_task"), { id: "task-id" }, targets);
assert.equal(task.target, "写提纲");
assert.equal(task.status, "pending");
const note = proposal(get("create_note"), { title: "提纲", body: "正文", userId: "other" }, targets);
assert.equal(note.args.body, "正文");
assert.ok(!("userId" in note.args));
const transfer = get("create_asset_transaction");
const args = { type: "transfer", sourcePoolType: "flexible", targetPoolType: "savings", amountCents: 20000 };
const draft = proposal(transfer, { ...args, acknowledgeWarning: true, idempotencyKey: "custom-key" }, targets);
assert.equal(draft.args.amountCents, 20000);
assert.equal(draft.args.acknowledgeWarning, false);
assert.ok(!("idempotencyKey" in draft.args));
assert.notEqual(draft.id, "custom-key");
assert.match(draft.warning!, /应用内账本/);
assert.throws(() => proposal(transfer, { ...args, amountCents: -1 }, targets));
assert.match(proposal(transfer, { ...args, sourcePoolType: "savings", targetPoolType: "living" }, targets).warning!, /动用储蓄池/);
console.log("Cat chat checks passed", { total: tools.length, reads: tools.filter(readOnly).length });

const savings = { type: "savings", balanceCents: 125099, currencyCode: "CNY" } as const;
const original = "我的储蓄池有多少钱？";
for (const question of [original, "查一下我的储蓄池余额", "我现在有多少存款？", "储蓄池还剩多少？"]) {
  assert.deepEqual(balancePools(question), ["savings"], question);
}
assert.deepEqual(balancePools("那自由池呢？"), ["flexible"]);
assert.deepEqual(balancePools("生活费池和储蓄池各有多少钱"), ["living", "savings"]);
assert.deepEqual(balancePools("钱包总余额"), ["living", "savings", "flexible"]);
const previous = { personal: true, question: original, answer: "没查到", sources: ["今日概览"] };
const challenge = { ...previous, question: "你不能查询钱包吗》", answer: "现在就查" };
const retry = { ...previous, question: "查一下", answer: "没有数据" };
assert.deepEqual(balancePools("现在呢？", [previous]), ["savings"]);
assert.deepEqual(balancePools(challenge.question, [previous]), ["savings"]);
assert.deepEqual(balancePools("查一下", [previous, challenge]), ["savings"]);
assert.deepEqual(balancePools("再查一下", [previous, challenge, retry]), ["savings"]);
assert.deepEqual(balancePools("查一下", [{ ...retry, balancePools: ["living"] }]), ["living"]);
assert.deepEqual(balancePools("查一下", [previous, { ...previous, question: "哪篇笔记？" }]), []);
assert.deepEqual(balancePools("现在呢？", [previous, { ...previous, personal: false }]), []);
assert.deepEqual(balancePools("查一下"), []);
assert.deepEqual(balancePools(challenge.question), ["living", "savings", "flexible"]);
assert.deepEqual(balancePools("那自由池呢？", [previous]), ["flexible"]);
for (const q of ["转入储蓄池 200 元", "我这月往储蓄池存了多少？", "查询储蓄池流水", "我的储蓄池有多少钱，帮我规划预算", "不要查我的余额", "我喜欢存钱", "这双鞋多少钱？"]) {
  assert.deepEqual(balancePools(q), [], q);
}
assert.match(describeBalances(["savings"], [savings]), /储蓄池.*1,250\.99/);
assert.match(describeBalances(["savings"], [{ ...savings, balanceCents: 0 }]), /0\.00/);
assert.match(describeBalances(["savings"], []), /缺少/);
assert.match(describeBalances(["living", "savings"], [savings, { ...savings, type: "living", balanceCents: 1 }]), /合计.*1,251\.00/);
console.log("Direct wallet balance checks passed");

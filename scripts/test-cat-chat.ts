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

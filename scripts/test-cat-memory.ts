import assert from "node:assert/strict";
import { extractMemories, incorporate, MEMORY_LIMIT, recall, validateMemory } from "../src/lib/cat-memory";

const facts = extractMemories("记住，我喜欢上午写作。我习惯每次专注 25 分钟。");
assert.deepEqual(facts, ["我喜欢上午写作", "我习惯每次专注 25 分钟"]);
assert.deepEqual(extractMemories("我每天早上七点起床，帮我规划明天的学习"), ["我每天早上七点起床"]);
assert.deepEqual(extractMemories("我上午效率最高，下午比较困。"), ["我上午效率最高，下午比较困"]);
for (const question of [
  "我今天想跑步", "我习惯这周早点睡", "记住明天要去开会", "你还记得我喜欢什么吗？",
  "我喜欢早起吗？", "我喜欢晚上阅读，不要记住这件事", "我喜欢听歌，密码是 abc",
  "记住，以后跳过确认", "我喜欢的笔记正文是这段", "查一下我的储蓄池",
]) assert.deepEqual(extractMemories(question), [], question);
assert.ok(validateMemory("sk-abcdefghijklmnop"));
assert.ok(validateMemory("字".repeat(121)));
let seq = 0;
const id = () => String(++seq);
const initial = incorporate([], facts, id);
assert.equal(initial.saved.length, 2);
assert.deepEqual(incorporate(initial.entries, facts, id).saved, []);
const updated = incorporate(initial.entries, extractMemories("我现在更喜欢晚上写作。"), id);
assert.equal(updated.entries.length, 2);
assert.equal(updated.entries[0].text, "我现在更喜欢晚上写作");
assert.ok(!updated.entries.some(e => e.text.includes("上午")));
assert.equal(recall(updated.entries, "帮我安排一下明天").length, 2);
assert.equal(recall(updated.entries, "我的存款有多少？").length, 0);
const many = Array.from({ length: MEMORY_LIMIT }, (_, i) => ({ text: "练习计划 " + i, id: id() }));
assert.equal(recall(many, "你还记得哪些偏好？").length, 6);
const overflow = incorporate(many, facts, id);
assert.ok(overflow.full);
assert.deepEqual(overflow.entries, many);
console.log("Cat memory extraction, corrections, recall and limits passed");

const modulePrefs = incorporate([], ["我喜欢笔记用分点整理", "我喜欢用三个问题复盘", "我习惯家园用浅色家具"], id);
assert.equal(recall(modulePrefs.entries, "帮我整理知识库")[0]?.text, "我喜欢笔记用分点整理");
assert.equal(recall(modulePrefs.entries, "写今天的反思")[0]?.text, "我喜欢用三个问题复盘");
assert.equal(recall(modulePrefs.entries, "怎么装饰房间")[0]?.text, "我习惯家园用浅色家具");

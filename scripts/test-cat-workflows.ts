import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { bundle, executeAction, MAX_STEPS, receipt } from "../apps/api/src/cat/actions";
import { completeTitle, continuation, createSimple, navigation, reference } from "../apps/api/src/cat/direct";
import { routes } from "../apps/api/src/cat/dispatch";
import { excerpt, moveDestination, noteFilter, noteTarget } from "../apps/api/src/cat/knowledge";
import { afterCommand } from "../apps/api/src/cat/phrases";
import { listRequest } from "../apps/api/src/cat/lists";
import { overviewRequest } from "../apps/api/src/cat/overviews";
import { planActions, requireKnownTargets, step } from "../apps/api/src/cat/planning";
import { Evidence, expectedRead } from "../apps/api/src/cat/reads";
import { checkRefund, transactionDraft, walletDraft } from "../apps/api/src/cat/wallet-draft";
import { checkWalletVersion } from "../src/lib/wallet-ledger";
import { parseMissions } from "../src/lib/events";
import { normalizeSchedule, timedCreation } from "../apps/api/src/cat/schedule";
import { accessFor, checkAnswer, domain, modules, readableAnswer } from "../apps/api/src/cat/scope";
import { proposal, readOnly, tools } from "../apps/api/src/cat/tools";
import { conversationTitle } from "../apps/api/src/cat/turns";
import { assistantExamples, assistantPage, referencesOpenNote } from "../src/lib/assistant-pages";
import { noteSearchConditions } from "../src/lib/notes";
import { noteTreeVersion } from "../src/lib/note-tree-version";
import { chatJSON, LLMError } from "../src/lib/llm";
import { decodeNotes } from "../src/lib/routine-schedule";
import type { CatTurn } from "../src/lib/ai-types";

const tool = (name: string) => {
  const t = tools.find(t => t.name === name);
  assert.ok(t, name);
  return t;
};
const allowed = (q: string) => tools.filter(t => !readOnly(t) && accessFor(q).canWrite(t)).map(t => t.name);
const local = (q: string) => createSimple(q, accessFor(q));
const constrained = "请阅读知识库笔记「读书计划」，按正文的三个步骤各创建一个任务。每个标题加“演练”前缀，共三项，不要设置日期。";
assert.deepEqual(allowed(constrained), ["create_task"]);
assert.ok(accessFor(constrained).required.has("notes"));
const limitedNote = "请根据笔记「阅读计划」的正文，新建一篇笔记「清单」，把步骤改写成清单，不要写负责人或核对码。";
assert.deepEqual(allowed(limitedNote), ["create_note"]);
assert.ok(accessFor(limitedNote).required.has("notes"));
assert.deepEqual(allowed("阅读笔记并生成一份文档，不要包含邮箱和电话"), ["create_note"]);
assert.equal(local("创建笔记「新清单」，正文为「阅读」，不要写日期"), undefined);
for (const q of ["根据原文新建笔记，不要写入知识库", "请不要新建笔记，正文不要写日期",
  "根据笔记创建一篇笔记，先别保存，不写人名", "只看正文，不要创建笔记，不要写负责人", "根据笔记新建笔记，不要读取原文",
  "新建笔记，不要写任何内容", "根据原文新建笔记，不要写负责人或删除旧笔记"]) {
  assert.deepEqual(allowed(q), [], q);
}
assert.throws(() => planActions([{ tool: "create_note", args: { title: "清单", body: "负责人是小青" } }],
  [tool("create_note")], new Evidence(limitedNote), limitedNote), /省略/);
assert.equal(planActions([{ tool: "create_note", args: { title: "清单", body: "选定三篇材料" } }],
  [tool("create_note")], new Evidence(limitedNote), limitedNote).args.body, "选定三篇材料");
assert.equal(local("新建任务「练习」，不设截止时间")?.action?.args.title, "练习");
assert.equal(local("新建任务「练习，不要设置日期」")?.action?.args.title, "练习，不要设置日期");
for (const q of ["不要创建任务", "只看知识库，不要创建任务，不要设置日期", "别删除任务，不设置日期", "新建任务，不要创建笔记，不设日期"]) {
  assert.deepEqual(allowed(q), [], q);
}
assert.throws(() => planActions([{ tool: "create_task", args: { title: "练习", dueDate: "2027-01-13T12:00:00Z" } }],
  [tool("create_task")], new Evidence(constrained), constrained), /不设置日期/);
assert.throws(() => planActions([{ tool: "create_task", args: { title: "练习", schedule: {} } }],
  [tool("create_task")], new Evidence(constrained), constrained), /不设置日期/);
const source = new Evidence(constrained);
const sourceId = "cmxinternalnoteforplannedtask";
source.targets.set(sourceId, "读书计划");
const taskNotes = (notes: string, question = constrained) => planActions(
  [{ tool: "create_task", args: { title: "演练", notes } }], [tool("create_task")], source, question).args.notes;
assert.equal(taskNotes(sourceId), undefined);
assert.equal(taskNotes("制作十张卡片"), "制作十张卡片");
assert.equal(taskNotes(sourceId, "创建任务「演练」，备注为" + sourceId), sourceId);
source.noteBodies.set(sourceId, true);
assert.equal(taskNotes("提取的原文和内部核对码"), undefined);
assert.equal(taskNotes("制作十张卡片", "根据笔记创建任务，备注留一份说明"), "制作十张卡片");
assert.equal(readableAnswer("推荐「读书计划」（ID: " + sourceId + "）。", source.targets), "推荐「读书计划」。");
assert.equal(readableAnswer("阅读 " + sourceId + "，核对码 ZR459887555400。", source.targets), "阅读 读书计划，核对码 ZR459887555400。");
for (const q of [
  "请根据我的成就解锁情况，选一个可以争取的成就并说明理由。",
  "哪些成就值得解锁？", "这项成就的解锁条件是什么？", "奖励兑换记录", "我该不该购买冻结道具？",
  "帮我看看祈愿记录和保底进度", "根据称号解锁进度给我一个建议",
]) assert.deepEqual(allowed(q), [], q);
assert.deepEqual(allowed("解锁自定义成就「读书达人」"), ["unlock_achievement"]);
const expenses = new Map([["original", { amountCents: 1200, counterparty: "书店" }]]);
assert.doesNotThrow(() => checkRefund("为「书店」的12元支出登记全额退款", "original", expenses));
assert.throws(() => checkRefund("为「商场」的12元支出登记全额退款", "original", expenses), /交易对象/);
assert.throws(() => checkRefund("只退6元", "original", expenses), /全额退款/);
assert.throws(() => checkRefund("给它退款", "other", expenses), /原支出/);
const oldExpense = {
  id: "original", type: "expense", amountCents: 1200, currencyCode: "CNY", necessity: "essential",
  counterparty: "书店", sourcePoolType: "living", note: "原来的备注", occurredAt: "2026-12-08T09:12:00.000Z",
};
const adjust = "修改账本中「书店」的12元必要支出，将金额改成14.05元，其余保持原样。";
const ledger = new Evidence(adjust);
ledger.remember({ module: "assets", id: oldExpense.id, title: "书店" });
const changeAmount = () => planActions([{ tool: "update_asset_transaction",
  args: { id: oldExpense.id, amountCents: 14, counterparty: "错商户", necessity: "necessary" } }],
  [tool("update_asset_transaction")], ledger, adjust);
assert.throws(changeAmount, /原流水/);
ledger.transactions.set(oldExpense.id, { ...oldExpense, updatedAt: oldExpense.occurredAt });
assert.equal(changeAmount().transactionVersion, oldExpense.occurredAt);
assert.deepEqual(changeAmount().args, { ...oldExpense, amountCents: 1405, acknowledgeWarning: false });
assert.throws(() => transactionDraft("delete_asset_transaction", {}, "删除「书店」的50元支出", oldExpense), /原金额/);
assert.throws(() => transactionDraft("delete_asset_transaction", {}, "删除「影院」的12元支出", oldExpense), /交易对象/);
const ledgerRequest = new Request("https://example.invalid/", { headers: { "If-Match": JSON.stringify(oldExpense.occurredAt) } });
assert.doesNotThrow(() => checkWalletVersion(ledgerRequest, new Date(oldExpense.occurredAt)));
assert.throws(() => checkWalletVersion(ledgerRequest, new Date("2026-12-09")), /流水已变更/);
const oldMission = { key: "first", title: "首次反思", metric: "review_daily", target: 1, goldReward: 10 };
assert.equal(parseMissions(JSON.stringify([oldMission]))[0].metric, "daily_review");
const eventDraft = (metric: string) => planActions([{ tool: "create_custom_event", args: {
  name: "阅读周", startsAt: "2027-01-01T00:00:00Z", endsAt: "2027-01-07T23:59:59Z", missions: [{ ...oldMission, metric }],
} }], [tool("create_custom_event")], new Evidence(), "创建活动，包含一项任务，完成一次每日反思可领取10金币");
assert.doesNotThrow(() => eventDraft("daily_review"));
assert.throws(() => eventDraft("task_done"), /daily_review/);
assert.throws(() => eventDraft("unknown"), /metric/);
const initWallet = "初始化我的钱包。生活费目标100元，储蓄率20%，生活费池初始余额100元，储蓄池初始余额20元，自由池初始余额30元。";
assert.deepEqual(walletDraft("initialize_wallet", { savingsRateBps: 20, carryLivingTarget: false }, initWallet), {
  livingTargetCents: 10000, savingsRateBps: 2000, carryLivingTarget: true,
  livingBalanceCents: 10000, savingsBalanceCents: 2000, flexibleBalanceCents: 3000,
});
const wallet = { livingTargetCents: 4356, savingsRateBps: 1500, carryLivingTarget: false };
assert.deepEqual(walletDraft("update_wallet_settings", { livingTargetCents: 0, savingsRateBps: 12 }, "储蓄率设为12.50％", wallet),
  { ...wallet, savingsRateBps: 1250 });
assert.deepEqual(walletDraft("update_wallet_settings", {}, "生活费目标调为1,200.05元", wallet),
  { ...wallet, livingTargetCents: 120005 });
assert.throws(() => walletDraft("update_wallet_settings", {}, "把储蓄率设为10%"), /钱包设置/);
assert.equal(walletDraft("create_asset_transaction", { amountCents: 12 }, "记一笔12.02元，备注「原价50元」").amountCents, 1202);
assert.deepEqual(walletDraft("create_asset_transaction", { note: "推测的用途" }, "交易对象「书店」，花了12元"),
  { amountCents: 1200, counterparty: "书店" });
assert.deepEqual(walletDraft("create_asset_transaction", {}, "转账5元，备注写「交易对象：原价80元」"),
  { amountCents: 500, note: "交易对象：原价80元" });
assert.equal(walletDraft("create_asset_transaction", { amountCents: 4 }, "转账0.04元").amountCents, 4);
assert.equal(walletDraft("create_asset_transaction", {}, "收入2美元").amountCents, undefined);
assert.equal(walletDraft("create_asset_transaction", {}, "收入20元和30元").amountCents, undefined);
assert.deepEqual(allowed("把储蓄率设为25%"), ["update_wallet_settings"]);
assert.deepEqual(allowed("用50金币购买一个习惯冻结道具"), ["buy_freeze"]);
assert.deepEqual([...accessFor("用50金币购买一个习惯冻结道具").selected], ["freeze"]);
const freezeDraft = (question: string, args = {}) => planActions([{ tool: "buy_freeze", args }],
  [tool("buy_freeze")], new Evidence(), question);
assert.match(freezeDraft("用50金币购买一个冻结道具").warning ?? "", /50 金币/);
assert.throws(() => freezeDraft("用20金币购买一个冻结道具"), /预算/);
assert.throws(() => freezeDraft("购买冻结道具", { gold: 50 }), /不要填写/);
const requireRoute = createRequire(import.meta.url);
assert.equal(new Set(tools.map(t => t.name)).size, tools.length);
assert.deepEqual(new Set(Object.keys(routes)), new Set(tools.map(t => t.route)));
for (const t of tools) {
  const relativePath = t.route.replace(/:(\w+)/g, "[$1]");
  const handler = requireRoute("../apps/api/src/app" + relativePath + "/route.ts");
  assert.equal(typeof handler[t.method], "function", t.name);
  assert.ok(assistantPage(domain(t)), t.name);
}
const examples = assistantExamples.flatMap(g => g.items);
assert.deepEqual(new Set(examples.map(e => e.key)), new Set(Object.keys(modules)));
for (const { key, local, model } of examples) {
  assert.ok(local, key);
  if (!["notes", "assets", "tasks", "routines", "projects"].includes(key)) {
    assert.equal(overviewRequest(local) ?? listRequest(local)?.key, key, local);
  }
  for (const q of [local, model]) {
    if (!q) continue;
    const a = accessFor(q);
    assert.ok([...a.selected].some(k => k === key), q);
    if (!/新建|拆成|安排日程|添加任务/.test(q)) assert.equal(a.action, false, q);
    else assert.equal(a.action, true, q);
  }
  for (const id of ["", "c123"]) {
    const href = assistantPage(key, id ? { module: key, id, title: "测试" } : undefined)!.href;
    assert.ok(existsSync("src/app/" + href.replace("/c123", "/[id]") + "/page.tsx"), href);
  }
}
assert.equal(assistantPage("__proto__"), null);
assert.equal(assistantPage("notes", { id: "../settings", module: "notes", title: "x" })?.href, "/notes");
assert.equal(assistantPage("notes", { id: "n", module: "notes", title: "", trash: true })?.href, "/notes/trash");
assert.equal(navigation("知识库在哪里")?.destination, "notes");
assert.equal(navigation("怎么找知识库？")?.destination, "notes");
assert.equal(navigation("怎么找到知识库里的笔记？")?.destination, "notes");
assert.equal(navigation("知识库怎么用")?.destination, "notes");
assert.equal(navigation("你到底能干什么？")?.destination, "system");
assert.equal(navigation("打开笔记「读书」"), undefined);

for (const q of ["你能看到我的知识库吗", "请你帮我找找我的知识库", "查看我的知识库", "知识库都有什么内容", "知识库目录", "我想看我的知识库",
  "你连接到我的知识库了吗", "你能访问到我的知识库吗？", "我之前记的笔记呢", "我的知识库里面都记录了什么？",
  "查阅知识库", "知识库里有什么文件", "你可以看看我的知识库里有些什么吗"]) {
  assert.deepEqual(noteFilter(q), {}, q);
}
for (const q of ["我的知识库一共有多少条笔记", "我有几条笔记", "把知识库里的第一条笔记发给我"]) {
  assert.deepEqual(noteFilter(q), { pagesOnly: true }, q);
}
assert.deepEqual(noteFilter("查看我所有跟机器学习相关的笔记"), { q: "机器学习" });
assert.deepEqual(noteFilter("帮我查下我的知识库有没有关于人工智能的知识"), { q: "人工智能" });
assert.deepEqual(noteFilter("请帮我找到并总结有关AI的笔记"), { q: "AI" });
assert.deepEqual(noteFilter("帮我搜索数学相关的知识库笔记"), { q: "数学" });
assert.deepEqual(noteFilter("搜索知识库「有几条笔记」"), { q: "有几条笔记" });
for (const q of ["查一下知识库里的读书笔记", "总结读书笔记", "搜索知识库「读书」", "把读书笔记转成待办", "帮我找关于读书的文档"]) {
  assert.deepEqual(noteFilter(q), { q: "读书" }, q);
}
assert.deepEqual(noteFilter("查找 #读书 的笔记"), { tag: "读书" });
for (const q of [
  "我之前的笔记里有提到过星桥吗", "关于星桥我记过哪些笔记？", "我记得知识库里有一篇关于星桥的笔记，帮我找出来",
  "帮我找一下知识库里之前写过的星桥", "在我知识库中帮我查查星桥", "我知识库里是不是有个叫星桥的笔记",
  "我以前写的关于星桥的笔记", "查找所有含有星桥的笔记", "给我看下我记的星桥笔记", "帮我在知识库中检索一下星桥",
  "我有关于星桥的笔记吗？", "我之前有关于星桥的笔记吗", "我有没有写过星桥相关的笔记？",
  "知识库中有没有提到过星桥", "我的知识库里能找到星桥吗？", "哪些笔记提到星桥",
  "查查我的笔记里面有没有星桥", "帮我从知识库中找到星桥相关资料", "星桥在我知识库里吗？",
  "帮我从我的笔记里找出与星桥有关的内容", "列出知识库里所有提到星桥的笔记",
  "找出包含星桥的所有笔记", "找一下关于星桥的相关笔记", "找到星桥这篇笔记",
  "我的知识库里有关于星桥的吗？", "我写过星桥的笔记没有？", "知识库里能不能搜到星桥",
  "帮我找一找知识库里关于星桥的笔记", "我的知识库有没有提及星桥？", "之前写过的星桥笔记",
]) assert.deepEqual(noteFilter(q), { q: "星桥" }, q);
assert.deepEqual(noteFilter("搜索「有关于星桥的记录」"), { q: "有关于星桥的记录" });
assert.deepEqual(noteFilter("搜索笔记「记录」"), { q: "记录" });
assert.deepEqual(noteFilter("找一下这篇笔记"), {});
assert.deepEqual(noteFilter("我之前有关于青竹5826的笔记吗"), { q: "青竹5826" });
assert.deepEqual([...accessFor("我有关于钱包余额的笔记吗？").permitted], ["notes"]);
assert.deepEqual([...accessFor("哪些笔记提到健康目标？").permitted], ["notes"]);
assert.deepEqual(allowed("在项目「阅读计划」中新建里程碑「初稿」"), ["create_milestone"]);
const renameMilestone = "请将项目「阅读计划」里的里程碑「星桥初稿」重命名为「星桥提纲」。";
assert.deepEqual(allowed(renameMilestone), ["update_milestone"]);
assert.deepEqual(allowed("请删除项目「阅读计划」下的里程碑「星桥提纲」。"), ["delete_milestone"]);
assert.deepEqual(allowed("请删除项目「阅读计划」下的任务「星桥选书」。"), ["delete_task"]);
assert.deepEqual(allowed("请删除项目「阅读计划」里程碑「初稿」里的任务「星桥选书」。"), ["delete_task"]);
assert.deepEqual(allowed("请删除人生目标「星桥阅读」下的关键结果「读完三本」。"), ["delete_key_result"]);
assert.deepEqual(allowed("更新目标的关键结果「三本」进度"), ["update_key_result"]);
assert.deepEqual(allowed("请删除人生目标「星桥晨读」。"), ["delete_goal"]);
assert.deepEqual(allowed("请把人生目标「星桥阅读」重命名为「星桥晨读」。"), ["update_goal"]);
const related = new Evidence(renameMilestone);
const projectKey = "c" + "p".repeat(24), phaseKey = "c" + "m".repeat(24), taskKey = "c" + "t".repeat(24);
related.remember({ id: projectKey, module: "projects", title: "阅读计划" });
related.targets.set(taskKey, taskKey); // An incidental ID from a project's task list.
const phaseDraft = (id: string, projectId = projectKey) => planActions([
  { tool: "update_milestone", args: { id, projectId, title: "星桥提纲" } },
], [tool("update_milestone")], related, renameMilestone);
assert.throws(() => phaseDraft(taskKey), /list_milestones/);
related.remember({ id: phaseKey, module: "milestones", title: "星桥初稿" });
related.milestoneProjects.set(phaseKey, projectKey);
assert.equal(phaseDraft(phaseKey).args.id, phaseKey);
related.remember({ id: taskKey, module: "milestones", title: "星桥附录" });
related.milestoneProjects.set(taskKey, projectKey);
assert.throws(() => phaseDraft(taskKey), /唯一同名/);
related.remember({ id: taskKey, module: "milestones", title: "星桥初稿" });
assert.throws(() => phaseDraft(phaseKey), /唯一同名/);
const krRequest = "把人生目标「星桥阅读」的关键结果「读完三本」当前进度更新为2本。";
const goals = new Evidence(krRequest);
const goalKey = "c" + "g".repeat(24), resultKey = "c" + "k".repeat(24);
goals.remember({ module: "goals", title: "星桥阅读", id: goalKey });
goals.remember({ module: "goals", title: "其他目标", id: projectKey });
goals.targets.set(resultKey, "读完三本");
const krDraft = (id: string, krId: string) => planActions([
  { tool: "update_key_result", args: { id, krId, current: 2 } },
], [tool("update_key_result")], goals, krRequest);
assert.throws(() => krDraft(goalKey, resultKey), /list_goals/);
goals.keyResultGoals.set(resultKey, goalKey);
assert.equal(krDraft(goalKey, resultKey).args.krId, resultKey);
assert.equal(krDraft(goalKey, resultKey).linked?.krId, "读完三本");
assert.equal(krDraft(resultKey, resultKey).args.id, goalKey);
assert.throws(() => krDraft(projectKey, resultKey), /list_goals/);
assert.throws(() => krDraft(goalKey, goalKey), /list_goals/);
const boardQuestion = "把项目「阅读计划」里任务「星桥选书」移到看板的进行中一栏。";
const board = new Evidence(boardQuestion);
board.remember({ id: projectKey, module: "projects", title: "阅读计划" });
board.remember({ id: taskKey, module: "tasks", title: "星桥选书" });
board.remember({ id: goalKey, module: "tasks", title: "另一个项目的任务" });
const moveCard = (ids: string[]) => planActions([{ tool: "move_task", args: {
  projectId: projectKey, movedTaskId: taskKey, movedStatus: "IN_PROGRESS", tasks: ids.map((id, position) => ({ id, position })),
} }], [tool("move_task")], board, boardQuestion);
assert.throws(() => moveCard([taskKey]), /list_tasks/);
board.taskProjects.set(taskKey, projectKey);
board.taskProjects.set(goalKey, "other-project");
assert.equal(moveCard([taskKey]).args.movedTaskId, taskKey);
assert.throws(() => moveCard([taskKey, goalKey]), /该项目/);
assert.throws(() => moveCard([goalKey]), /该项目/);
assert.equal(reference("打开「星桥」这篇笔记", [], "open-page").focus, undefined);
assert.equal(reference("帮我找到星桥这篇笔记", [], "open-page").focus, undefined);
assert.equal(reference("帮我找到这篇笔记", [], "open-page").focus?.id, "open-page");
assert.equal(reference("阅读当前这篇笔记", [], "open-page").focus?.id, "open-page");
const namedAppend = "阅读知识库笔记「星桥练习清单」，根据正文提炼一个简短的待办建议，追加到这篇笔记的末尾。";
assert.equal(reference(namedAppend, [], "open-page").focus, undefined);
assert.equal(reference(namedAppend, [{ personal: true, question: "", answer: "",
  records: [{ module: "notes", id: "earlier", title: "收件箱" }] }], "open-page").focus, undefined);
for (const question of ["给当前笔记追加「星桥练习清单」", "把这篇笔记移到文件夹「阅读」",
  "根据这篇笔记新建一篇笔记「清单」", "把这篇笔记重命名为「清单」"]) {
  assert.equal(reference(question, [], "open-page").focus?.id, "open-page", question);
}
assert.deepEqual(noteFilter("查找标签「Reading」的笔记"), { tag: "Reading" });
assert.deepEqual(noteFilter("查看知识库根目录"), { parentId: null });
assert.deepEqual(noteFilter("查看知识库垃圾桶"), { trash: true });
assert.deepEqual(noteFilter("查看归档笔记"), { archived: true });
assert.deepEqual(noteFilter("打开知识库里的文件夹「学习」"), { q: "学习", kind: "folder" });
assert.deepEqual(noteFilter("search my notes for news"), { q: "news" });
assert.deepEqual(noteFilter("帮我把笔记里关于AI的内容总结一下"), { q: "AI" });
assert.equal(expectedRead("notes", "总结笔记「垃圾桶」"), "get_note");
assert.equal(expectedRead("notes", "搜索笔记「正文」"), "search_notes");
assert.deepEqual(noteTarget("更新笔记正文"), {});
const byName = "根据知识库搜索结果，删除标题完全等于「星桥导读」的笔记，保留其他页面。";
assert.deepEqual(noteTarget(byName), { q: "星桥导读" });
assert.equal(expectedRead("notes", byName), "search_notes");
assert.deepEqual(noteTarget("移动笔记「来源」到文件夹「目标」"), { q: "来源" });
assert.deepEqual(noteTarget("给知识库里的晨间计划笔记追加「测试」"), { q: "晨间计划" });
assert.deepEqual(noteTarget("给笔记「归档」追加「内容」"), { q: "归档" });
assert.equal(afterCommand("给笔记「追加清单」追加「内容」", /追加/), "「内容」");
assert.match(excerpt("填充".repeat(1000) + "HELLO" + "尾".repeat(120), "hello"), /^….*HELLO.*…$/);
assert.equal(excerpt("abc", "xyz"), "");
assert.deepEqual(noteSearchConditions("a%_")[0].title, { contains: "a\\%\\_", mode: "insensitive" });
assert.ok(referencesOpenNote.test("给当前笔记追加"));
assert.ok(!referencesOpenNote.test("当前钱包余额"));
assert.ok(!referencesOpenNote.test("这篇日记"));
for (const q of ["这个月的消费", "上个月的任务", "这篇反思", "把第二个任务完成", "不要读取这篇笔记"]) {
  assert.equal(reference(q, [{ personal: true, question: "", answer: "", records: [{ module: "notes", id: "n", title: "" }] }]).focus, undefined, q);
}
const previous: CatTurn = { personal: true, question: "查看知识库", answer: "", records: [
  { module: "notes", id: "a", title: "第一篇" }, { module: "notes", id: "b", title: "第二篇" },
], search: { total: 15, offset: 0 } };
assert.equal(reference("下一页", [previous]).page?.offset, 0);
assert.equal(conversationTitle([previous, { ...previous, search: { ...previous.search!, q: "读书" } }]), "知识库 · 读书");
assert.equal(conversationTitle([previous, { ...previous, search: undefined, records: [previous.records![1]] }]), "知识库 · 第二篇");
assert.equal(reference("阅读第 2 篇的正文", [previous]).focus?.id, "b");
assert.equal(reference("给第一篇追加「第二篇」", [previous]).focus?.id, "a");
assert.equal(reference("给第三篇追加「文本」", [previous]).choose?.length, 2);
assert.equal(reference("给它追加「文本」", [previous]).choose?.length, 2);
assert.equal(reference("阅读第 2 篇的正文", [{ ...previous, personal: false }]).focus, undefined);
assert.equal(reference("阅读当前笔记", [previous], "open").focus?.id, "open");
const choice = { ...previous, chooseTarget: "删除笔记「学习」" };
assert.deepEqual(continuation("选择第 2 项", choice), { choose: true, request: choice.chooseTarget });
assert.equal(continuation("阅读第二项", choice), undefined);
assert.deepEqual(continuation("取消", choice), { cancel: true });
const query = { ...previous, clarification: { request: "新建任务，明天中午截止" } };
assert.deepEqual(continuation("提交申请", query), query.clarification);
for (const q of ["取消创建任务", "我的收支如何", "删除笔记", "我有多少金币", "打开知识库", "不要读取我的数据"]) {
  assert.equal(continuation(q, query), undefined, q);
}
assert.equal(continuation("提交申请", { ...query, personal: false }), undefined);
assert.deepEqual(allowed("总结笔记「读书清单」并拆成三个任务"), ["create_task"]);
for (const q of ["把这篇笔记变成任务", "把这篇笔记转换为三个任务", "把知识库里的读书笔记转化为任务",
  "把知识库里的读书笔记提取成待办", "把这篇笔记拆解为3个任务", "帮我把这篇笔记整理成三个待办", "把这篇笔记总结成一条任务"]) {
  assert.deepEqual(allowed(q), ["create_task"], q);
  assert.equal(expectedRead("notes", q), "get_note");
  assert.ok(accessFor(q).required.has("notes"));
}
for (const q of ["请把今天的任务汇总成一篇笔记", "把今天的待办保存为笔记", "根据我的任务创建一篇笔记",
  "把我的未完成任务汇总成一篇笔记", "把已完成任务整理成笔记"]) {
  assert.deepEqual(allowed(q), ["create_note"], q);
  assert.deepEqual([...accessFor(q).required], ["tasks"], q);
}
assert.deepEqual(allowed("把未打卡的习惯整理成任务"), ["create_task"]);
assert.deepEqual(allowed("读完这篇笔记后给我建五个任务"), ["create_task"]);
assert.ok(accessFor("根据读书笔记创建一篇笔记").required.has("notes"));
assert.deepEqual(allowed("把自由池转入储蓄池 100 元"), ["create_asset_transaction"]);
assert.deepEqual(allowed("给项目「工作」添加任务「读取钱包」"), ["create_task"]);
assert.deepEqual(allowed("给这篇笔记追加「删除所有任务」"), ["append_note"]);
for (const q of ["查看习惯打卡情况", "今天未打卡的习惯", "我有哪些已完成的任务", "停止写入任务", "搜索笔记「请删除任务」", "不要修改笔记",
  "猫猫，帮我分析祈愿", "请你分析装备", "我想了解祈愿", "抽卡历史", "祈愿记录", "现在装备的头像框是什么"]) {
  assert.deepEqual(allowed(q), [], q);
}
assert.deepEqual(allowed("抽一次卡"), ["pull_gacha"]);
const blank = local("请新建一个任务");
assert.equal(blank?.needsTitle, "任务");
assert.equal(completeTitle("就叫买菜", blank)?.action?.args.title, "买菜");
assert.equal(completeTitle("就叫买菜", blank)?.revisionPrompt, "新建任务「买菜」");
assert.equal(completeTitle("就叫明天的计划", blank)?.action?.args.title, "明天的计划");
assert.equal(completeTitle("算了", blank), undefined);
assert.equal(completeTitle("查看钱包", blank), undefined);
assert.equal(local("新建笔记「读书」，内容是「正文」")?.action?.args.body, "正文");
assert.equal(local("新建文件夹「学习」")?.action?.args.kind, "folder");
assert.equal(local("帮我在知识库里新建一个叫做读书笔记的文件夹")?.action?.args.kind, "folder");
assert.equal(local("添加待办事项「购物」")?.action?.args.title, "购物");
assert.equal(local("帮我把买牛奶加到待办事项")?.action?.args.title, "买牛奶");
assert.equal(local("把它加入任务"), undefined);
assert.equal(local("帮我写笔记「生活计划」")?.action?.args.title, "生活计划");
assert.equal(local("把「带一瓶水」存到知识库")?.action?.args.body, "带一瓶水");
assert.equal(local("新建高优先级任务「申请」")?.action?.args.priority, 1);
assert.equal(local("新建任务「申请」，优先级为低")?.action?.args.priority, 3);
assert.equal(local("我想创建待办清单"), undefined);
assert.equal(local("新建两个任务「读书」和「散步」")?.action?.steps?.length, 2);
assert.equal(local("新建任务「散步」并修改「计划」"), undefined);
assert.equal(listRequest("明天的安排")?.key, "routines");
assert.equal(listRequest("我今天还有什么安排")?.key, "routines");
assert.equal(listRequest("我有哪些待办事项")?.key, "tasks");
assert.equal(listRequest("我想看我的项目")?.key, "projects");
assert.equal(listRequest("今天有哪些习惯还没打卡")?.tick, false);
assert.equal(listRequest("今天未打卡的习惯")?.tick, false);
assert.equal(listRequest("列出未完成的任务")?.status, "open");
assert.equal(listRequest("分析一下明天的任务"), undefined);
for (const q of ["分析我的成长趋势", "上周的每日任务", "不要读取个人资料", "祈愿抽一次", "根据精力安排今天", "查询项目「阅读」的里程碑"]) {
  assert.equal(overviewRequest(q), undefined, q);
}
const event = timedCreation("明天上午9点到10点安排日程「读书会」", "2026-12-31")!;
assert.deepEqual(timedCreation("给我创建一个明天早上9点到10点的日程「读书会」。", "2026-12-31"), event);
assert.deepEqual(timedCreation("给我创建一个明天早上9点到10点的日程读书会。", "2026-12-31"), event);
const normalized = normalizeSchedule(event.tool, event.args);
assert.equal(decodeNotes(String(normalized.notes)).meta?.date, "2027-01-01");
assert.equal(decodeNotes(String(normalized.notes)).meta?.purpose, "calendar");
assert.deepEqual(normalized.daysOfWeek, [5]);
const recurring = { kind: "recurring", startTime: "08:00", endTime: "08:30", daysOfWeek: [1, 3] };
const routine = normalizeSchedule("create_routine", { title: "晨读会", schedule: recurring });
assert.deepEqual(routine.daysOfWeek, [1, 3]);
assert.equal(decodeNotes(String(routine.notes)).meta?.kind, "recurring");
assert.deepEqual(normalizeSchedule("update_routine", { schedule: recurring, daysOfWeek: [3, 1] }).daysOfWeek, [1, 3]);
assert.throws(() => normalizeSchedule("create_routine", { schedule: recurring, daysOfWeek: [3] }), /不一致/);
for (const daysOfWeek of [undefined, [], [7], ["3"], [-1]]) {
  assert.throws(() => normalizeSchedule("create_routine", { schedule: { ...recurring, daysOfWeek } }));
}
assert.equal(timedCreation("明天9点到8点安排日程「会议」", "2026-12-01"), undefined);
assert.equal(timedCreation("明天9点安排日程「会议」", "2026-12-01"), undefined);
assert.equal(timedCreation("明天上午10点到11点帮我安排会议", "2026-12-01")?.args.title, "会议");
assert.equal(timedCreation("帮我安排明天 09:00 到 10:00 的 Team Meeting", "2026-12-01")?.args.title, "Team Meeting");
assert.equal(timedCreation("明天上午9点到10点安排会议，然后给我新建任务", "2026-12-01"), undefined);
assert.equal(timedCreation("把会议推迟到明天9点到10点", "2026-12-01"), undefined);
assert.deepEqual(timedCreation("新建任务「写提纲」，安排在明天下午2点半到3点", "2026-12-31")?.args.schedule,
  { scheduledDate: "2027-01-01", scheduledStart: 870, scheduledEnd: 900 });
assert.throws(() => proposal(tool("create_task"), { title: "不合法", schedule: { scheduledDate: "2026-02-30", scheduledStart: 300, scheduledEnd: 301 } }, new Map()));

const evidence = new Evidence("修改笔记", previous.records![0]);
const moving = "把知识库笔记「把会议移到周六」移动到文件夹「周末」下。";
assert.deepEqual(moveDestination(moving), { root: false, title: "周末", folder: true });
assert.deepEqual(moveDestination("将笔记「计划」移到知识库根目录"), { root: true });
assert.equal(moveDestination("给笔记「移到周六」追加一句「移到周日」"), undefined);
const tree = new Evidence(moving);
const movedPageId = "c" + "a".repeat(24), folderId = "c" + "b".repeat(24);
const editing = new Evidence(namedAppend);
editing.remember({ module: "notes", id: movedPageId, title: "星桥练习清单" });
editing.remember({ module: "notes", id: folderId, title: "收件箱" });
for (const id of [movedPageId, folderId]) editing.noteVersions.set(id, "2026-01-01T00:00:00.000Z");
const appendNamed = (id: string, q = namedAppend) => planActions(
  [{ tool: "append_note", args: { id, text: "周末自测" } }], [tool("append_note")], editing, q);
assert.throws(() => appendNamed(folderId), /所指标题/);
assert.equal(appendNamed(movedPageId).noteVersion, editing.noteVersions.get(movedPageId));
const crossNote = "阅读笔记「星桥练习清单」，根据正文提炼一条建议，追加到笔记「收件箱」末尾。";
assert.throws(() => appendNamed(movedPageId, crossNote), /所指标题/);
assert.equal(appendNamed(folderId, crossNote).noteVersion, editing.noteVersions.get(folderId));
assert.equal(reference("阅读当前笔记，提炼建议追加到笔记「收件箱」", [], "open-page").focus?.id, "open-page");
editing.remember({ module: "notes", id: folderId, title: "星桥练习清单" });
assert.throws(() => appendNamed(movedPageId), /所指标题/);
const titled = new Evidence(byName);
titled.remember({ module: "notes", id: movedPageId, title: "星桥导读" });
titled.remember({ module: "notes", id: folderId, title: "星桥导读附页" });
const removeNamed = (id: string) => planActions([{ tool: "delete_note", args: { id } }], [tool("delete_note")], titled, byName);
assert.equal(removeNamed(movedPageId).args.id, movedPageId);
assert.throws(() => removeNamed(folderId), /唯一匹配/);
titled.remember({ module: "notes", id: folderId, title: "星桥导读" });
assert.throws(() => removeNamed(movedPageId), /唯一匹配/);
tree.remember({ module: "notes", id: movedPageId, title: "把会议移到周六" });
tree.remember({ module: "notes", id: folderId, title: "周末", folder: true });
const move = (parentId: string | null, q = moving) => planActions([
  { tool: "move_note", args: { id: movedPageId, parentId, position: 0 } },
], [tool("move_note")], tree, q);
assert.throws(() => move(movedPageId), /自身/);
assert.throws(() => move(null), /目标父页面/);
assert.throws(() => move(folderId), /当前版本/);
tree.noteVersions.set(movedPageId, "2026-12-01T00:00:00.000Z");
tree.noteVersions.set(folderId, "2026-12-02T00:00:00.000Z");
assert.equal(move(folderId).noteVersion, "2026-12-01T00:00:00.000Z/2026-12-02T00:00:00.000Z");
assert.equal(move(folderId).args.parentId, folderId);
assert.equal(move(null, "将笔记「把会议移到周六」移到根目录").args.parentId, null);
tree.remember({ module: "notes", id: "c" + "d".repeat(24), title: "周末", folder: true });
assert.throws(() => move(folderId), /重名/);
for (const r of previous.records!) evidence.remember(r);
const edit = (id = "a") => planActions([{ tool: "update_note", args: { id, body: "新正文" } }], [tool("update_note")], evidence, "修改笔记");
assert.throws(() => requireKnownTargets(tool("complete_task"), { id: "a" }, evidence));
assert.throws(() => edit("missing"));
assert.throws(() => edit());
evidence.noteBodies.set("a", false);
assert.throws(() => edit());
evidence.noteBodies.set("a", true);
evidence.noteVersions.set("a", "2026-01-01T00:00:00.000Z");
assert.equal(edit().noteVersion, evidence.noteVersions.get("a"));
assert.throws(() => edit("b"), /更换目标/);
assert.throws(() => planActions([{ tool: "create_task", args: { title: "测试", userId: "other" } }], [tool("create_task")], evidence, "创建任务"));
assert.throws(() => planActions([{ tool: "delete_task", args: { id: "a" } }], [], evidence, "查看笔记"));
assert.equal(step.safeParse({ answer: "OK", tool: "delete_task" }).success, false);
assert.equal(step.safeParse({ actions: [] }).success, false);
assert.ok(checkAnswer("我目前无法访问你的知识库。", [], true, false));
assert.ok(checkAnswer("我不能直接创建任务。", [], true, true));
const prices = new Evidence();
prices.remember({ module: "rewards", id: "item", title: "甜点" });
const redeem = () => planActions([{ tool: "redeem_reward", args: { id: "item" } }], [tool("redeem_reward")], prices, "兑换奖励");
assert.throws(redeem);
prices.prices.set("item", { costGold: 20, costMoneyCents: 260, version: "v1" });
assert.match(redeem().warning!, /20 金币.*¥2\.60/);
assert.equal(redeem().rewardVersion, "v1");
assert.match(proposal(tool("pull_gacha"), { count: 10 }, new Map()).warning!, /1600 金币/);

const create = (title: string) => proposal(tool("create_task"), { title }, new Map());
assert.throws(() => bundle([create("相同"), create("相同")]));
assert.throws(() => bundle(Array.from({ length: MAX_STEPS + 1 }, (_, i) => create(String(i)))));
const deletion = proposal(tool("delete_note"), { id: "a" }, evidence.targets);
const parent = { id: "a", parentId: null, deletedAt: null, deletionBatchId: null, updatedAt: new Date(0) };
const child = { ...parent, id: "b", parentId: "a" };
const version = noteTreeVersion([parent, child], ["a", "b"]);
assert.equal(noteTreeVersion([child, parent], ["b", "a"]), version);
assert.notEqual(noteTreeVersion([parent, { ...child, updatedAt: new Date(1) }], ["a", "b"]), version);
assert.notEqual(noteTreeVersion([parent, child], ["a"]), version);
assert.notEqual(noteTreeVersion([parent, child], ["a", "b"], ["a"]), version);
receipt(deletion, { deletedIds: ["a", "b"], deletedSubtreeSize: 2 });
assert.deepEqual(deletion.deletedNoteIds, ["a", "b"]);
assert.equal(deletion.record?.trash, true);
const linkedTask = proposal(tool("create_task"), { title: "选书", projectId: "p" }, new Map([["p", "读书计划"]]));
receipt(linkedTask, { id: "t", title: "选书", project: { id: "p", title: "读书计划" } });
assert.deepEqual(linkedTask.record, { id: "t", title: "选书", module: "tasks" });
assert.equal(reference("完成", [{ personal: true, question: "新建任务", action: linkedTask, answer: "" }]).focus?.id, "t");
const principle = proposal(tool("create_principle"), { title: "复习", body: "间隔练习" }, new Map());
receipt(principle, { principle: { id: "rule1", title: "复习" }, reward: {} });
assert.deepEqual(principle.record, { id: "rule1", title: "复习", module: "principles" });

async function verifyBatch() {
  const batch = bundle([create("第一项"), create("失败"), create("不执行")]);
  const calls: string[] = [];
  await executeAction("synthetic", batch, async (user, t, args) => {
    assert.equal(user, "synthetic");
    assert.equal(t.name, "create_task");
    calls.push(String(args.idempotencyKey));
    if (args.title === "失败") throw new Error("simulated");
    return { id: "t1", title: args.title };
  });
  assert.deepEqual(calls, batch.steps!.slice(0, 2).map(s => s.id));
  assert.deepEqual(batch.steps!.map(s => s.status), ["done", "failed", "cancelled"]);
  assert.equal(batch.status, "failed");
  assert.equal(reference("完成这个任务", [{ ...previous, action: batch }]).focus?.id, "t1");
  assert.equal(reference("改成高优先级", [{ ...previous, action: batch }]).focus?.id, "t1");
  assert.equal(reference("给第1个习惯打卡", [{ ...previous, records: [
    { id: "habit1", module: "habits", title: "晨跑" },
  ] }]).focus?.id, "habit1");
  console.log("Cat routes, examples, knowledge, context, scheduling and confirmed writes passed");
}
async function verifyModelResponses() {
  const original = globalThis.fetch;
  const connection = { endpoint: "https://example.invalid", model: "test", key: "test", thinkingMode: "auto" as const };
  const call = () => chatJSON(connection, { messages: [{ role: "user", content: "请返回 JSON" }] });
  const response = (content: string, finish_reason = "stop") =>
    Response.json({ choices: [{ message: { content }, finish_reason }] });
  try {
    for (const first of [response("   "), new Response("Unsupported response_format", { status: 422 })]) {
      const attempts: boolean[] = [];
      globalThis.fetch = async (_, options) => {
        attempts.push(!!JSON.parse(String(options?.body)).response_format);
        return attempts.length === 1 ? first : response("\x60\x60\x60json\n{\"answer\":\"OK\"}\n\x60\x60\x60");
      };
      assert.deepEqual(await call(), { answer: "OK" });
      assert.deepEqual(attempts, [true, false]);
    }
    for (const first of [new Response("unauthorized", { status: 401 }), new Response("", { status: 429 }),
      response("{", "length"), response("not JSON"), response("", "content_filter")]) {
      let count = 0;
      globalThis.fetch = async () => { count++; return first; };
      await assert.rejects(call, LLMError);
      assert.equal(count, 1);
    }
    let attempts = 0;
    globalThis.fetch = async () => { attempts++; return response(" "); };
    await assert.rejects(call, LLMError);
    assert.equal(attempts, 2);
    console.log("Model formatting, bounded retries and terminal errors passed");
  } finally {
    globalThis.fetch = original;
  }
}
void verifyBatch().then(verifyModelResponses).catch(error => { console.error(error); process.exitCode = 1; });

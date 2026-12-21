import { afterCommand, maskQuoted, quoted } from "./phrases";
import type { CatAction, CatRecord, CatTurn } from "@/lib/ai-types";
import { assistantPage, referencesOpenNote } from "@/lib/assistant-pages";
import { prisma } from "@/lib/prisma";
import { bundle, MAX_STEPS } from "./actions";
import { appendDestination, namedNoteChange, namedNoteLookup, noteFilter, noteRecord, noteTarget, PAGE_SIZE, readKnowledge, searchKnowledge, sourceNoteTitle } from "./knowledge";
import { accessFor, blockedRead, commandText, noteContentLimit, undatedTaskRequest, type Module } from "./scope";
import { proposal, readOnly, tools } from "./tools";
import { directList } from "./lists";
import { directOverview } from "./overviews";
import { timedCreation } from "./schedule";
import { formatYMDInTz } from "@/lib/date";

type Access = ReturnType<typeof accessFor>;
const nextPage = /^(?:请|再|还有|给我|继续)*(?:下一页|下一批|更多|往下看|还有呢|上(?:一)?页|前一页)[。？！!?]?$/;
const readBody = /(?:正文|全文|原文|打开|阅读|读一下|读一读|发给我|给我看|写了什么|内容是什么|读第|看第|看这篇)/;
const needsModel = /总结|概括|提炼|整理|分析|提取|生成|汇总|列出要点|对比|比较|结合|根据|改写|写一篇关于|归纳|找出.*原因|怎么|如何|为什么|建议|翻译|解释|讲了什么|讲的什么|讲什么|续写|润色|帮我写|推荐|计划一下|要点|摘要|问答|反向链接|双向链接|引用|什么是|转化|转为|转成|拆解|提到的|说的是什么|有什么区别|有哪些方法|告诉我.*是什么|summari[sz]e|compare|according to/i;
const clean = (text: string) => text.trim().replace(/[。！!？?]+$/, "").trim();
const unquote = (s: string) => s.trim().replace(/^[「“"《『]([\s\S]*)[」”"》』]$/, "$1");
const turn = (question: string, answer: string, extra: Partial<CatTurn> = {}): CatTurn =>
  ({ question, answer, personal: true, localFact: true, ...extra });
const draft = (question: string, action: CatAction, sources?: string[]) =>
  turn(question, "请核对下面的操作，确认后才会执行。", { action, sources });
const write = (access: Access, name: string) => tools.find(t => t.name === name && !readOnly(t) && access.canWrite(t));

export function navigation(question: string) {
  const text = clean(question);
  if (/^(?:请问|我想知道|我|请|帮我|你|告诉我|我的)*(?:(?:如何|怎么)(?:找到?|用|使用|打开|进入)(?:我的)?(?:知识库|笔记库)(?:里面?|中)?的?(?:笔记|页面|文档)?|(?:知识库|笔记库)(?:怎么|如何)(?:找到?|用|使用|打开|进入))$/.test(text)) {
    return turn(question, "点下方入口打开知识库。也可以直接问我“知识库里有什么”或“搜索知识库「读书」”，再说“阅读第一篇”。", { destination: "notes" });
  }
  if (/^(?:猫猫|你|请问|我|AI|助手|都|可以|能|有|到底|现在|这个|的|在系统里|帮我|支持)*(?:做什么|做些什么|干什么|干啥|什么功能|哪些功能|操作什么|操作哪些模块|哪些操作|干嘛|帮助|功能列表|使用说明)$/i.test(text)) {
    return turn(question, "我可以查知识库、读正文、管理任务和日程，也能查项目、目标、习惯、账本与游戏进度。\n\n试试“查看知识库目录”“给第二篇追加「下周再读」”“新建任务「整理书桌」”。操作会先给你核对，确认后执行。", { destination: "system" });
  }
  if (!/^(?:请|你|帮我|给我|带我|麻烦|能不能|可以)*(?:打开|前往|去|进入|跳转到|带我去|带我到|我想去|找不到)|在哪[里儿]?|怎么(?:打开|进入)|入口在哪/.test(text)) return;
  const key = /模型设置|AI 设置|配置模型|长期记忆|AI 模型/i.test(text) ? "model" :
    /系统设置|设置页面|^打开设置$/.test(text) ? "settings" : /全部功能/.test(text) ? "system" :
    /人生战略/.test(text) ? "strategy" : /(?:笔记|知识库)(?:入口)?在哪/.test(text) ? "notes" :
    [...accessFor(question).selected].find(k => k !== "notes");
  if (!key || /「|“|"|《|第[一二三四五六七八九\d]|然后|并且|新增|创建|修改|删除/.test(text)) return;
  const page = assistantPage(key);
  if (page) return turn(question, "点击下方入口即可前往" + page.name + "。", { destination: key });
}

function recordIndex(text: string, length: number) {
  const ordinal = text.match(/第\s*([一二三四五六七八九十两]|\d{1,3})\s*(?:篇|个|项|条|本|份|张|行|页|$)/)?.[1];
  if (ordinal) return (/^\d/.test(ordinal) ? Number(ordinal) : "一二三四五六七八九十".indexOf(ordinal.replace("两", "二")) + 1) - 1;
  return /最后一(?:篇|项|个|条)/.test(text) ? length - 1 : null;
}

export function reference(question: string, turns: readonly CatTurn[], noteId?: string) {
  const text = commandText(question);
  if (blockedRead(text)) return {};
  if (sourceNoteTitle(question) || namedNoteLookup(question)) return {};
  if (appendDestination(question) && !referencesOpenNote.test(text)) return {};
  // When revising a cancelled proposal, preserve the list the ordinal referred to.
  let i = turns.length - 1;
  while (i > 0 && turns[i].personal && turns[i].action?.status === "cancelled" &&
    commandText(turns[i].question) === text) i--;
  const last = turns[i];
  if (noteId && referencesOpenNote.test(text) &&
    (!/这篇/.test(text) || /当前/.test(text) || !last?.records?.some(r => r.module === "notes"))) {
    return { focus: { id: noteId, module: "notes", title: "" } as CatRecord };
  }
  if (!last?.personal) return {};
  if (last.reading && last.records?.length === 1 && /^(?:继续阅读|继续读|往下读|下一段|上一段|接着读)[。！!？?]?$/.test(question)) {
    return { reading: last.reading, focus: last.records[0] };
  }
  if (last.listing && nextPage.test(question)) return { listing: last.listing };
  if (last.search && nextPage.test(question)) return { page: last.search };
  const records = last.action
    ? (last.action.steps ?? [last.action]).flatMap(step => step.status === "done" && step.record ? [step.record] : [])
    : last.records;
  if (!records?.length) return {};
  const explicit = accessFor(question).selected;
  if (explicit.size && !records.some(r => explicit.has(r.module as Module)) &&
    !/转成|转为|拆解|根据|参考|结合|提取|关联|添加到|加到|加入|保存到|写入|放到|存到|为它|给它|总结|生成/.test(text)) return {};
  const index = recordIndex(text, records.length);
  if (index !== null) return records[index] ? { focus: records[index] } : { choose: records };
  if (/^(?:帮我|请|再|继续)*(?:(?:改为|改成|设为|设置为|调整为|标为)[高中低]优先级|完成|做完|改名为.+|标记为已?完成)[?？。！!]*$/.test(text) &&
    records.every(r => r.module === "tasks")) {
    return records.length === 1 ? { focus: records[0] } : { choose: records };
  }
  if (/它|[这那][条项篇本份页]|[这那]个(?!月|星期|礼拜|季度|周|问题|功能|系统)|上(?:一[条项篇个]|面|个(?!月|星期|礼拜|季度|周)|篇|条|项)|刚才|刚建|刚创建|^把其|^(?:帮我|请|再|继续)*(?:追加|重命名)|^(?:帮我|请|再|继续)*(?:置顶|删掉|删除|打卡|归档|还原|打开看看|读一下|看正文|读正文|阅读全文|总结一下|总结下|分析一下|展开|详细说说|看下内容)[?？。！!]*$/.test(text)) {
    return records.length === 1 ? { focus: records[0] } : { choose: records };
  }
  return {};
}

export type Reference = ReturnType<typeof reference>;

// Only a server-generated clarification can preserve an earlier request.
// A short answer supplies information, never additional tool permissions.
export function continuation(question: string, previous?: CatTurn) {
  if (!previous?.personal || previous.action || !previous.chooseTarget && !previous.clarification) return;
  const text = clean(question);
  if (/^(?:算了|不用了?|先不|不建了?|取消|停下|放弃|没事了?)$/i.test(text)) return { cancel: true } as const;
  if (previous.chooseTarget) {
    if (/^(?:就选|选|选择|用|就是)?\s*(?:第\s*[一二三四五六七八九十两\d]+\s*[篇个项条本份张行页]?|最后一[篇项个条])$/.test(text)) {
      return { choose: true, request: previous.chooseTarget } as const;
    }
    return;
  }
  if (!previous.clarification || !text || text.length > 300 || /[?？\n]/.test(question)) return;
  const command = commandText(text);
  if (/不要|别|取消|不用|先不|停止|谢谢|好的?$|^是的?$|^确认|^执行|^继续|^同意|怎么|如何|为什么|哪里|什么|帮我|搜索|查询|打开|查看|看看|换个|换一|列出|总结|分析|创建|新建|添加|删除|修改|记住|读取|展示|操作|放弃|忘掉/.test(command)) return;
  const next = accessFor(text);
  if (next.action || blockedRead(text)) return;
  const original = accessFor(previous.clarification.request);
  if ([...next.selected].some(k => !original.selected.has(k))) return;
  return previous.clarification;
}

// Only a server-authored request for a missing title can continue a creation.
// A new question, another command, or a boundary with ordinary chat ends it.
export function completeTitle(question: string, previous?: CatTurn) {
  const kind = previous?.personal && previous.needsTitle;
  const text = clean(question).replace(/^(?:就叫|标题(?:为|是)?|名称(?:为|是)?|叫做|叫|名字是)[：:\s]*/, "");
  if (!kind || !text || text.length > 200 || /[?？\n]|算了|不用|不要|取消|先不|不建|不想|等下|停止|放弃|^好的?$|^谢谢|^再见/.test(question)) return;
  const outside = commandText(text);
  if (text === clean(question) && /查|找|看一下|列出|帮我|搜索|统计|创建|添加|修改|更新|新建|删除|打卡|分析|总结|打开|请问|写一|为什么|如何|怎么|有哪些|明天|几点|截止|优先级|[，,。]/.test(outside)) return;
  const title = unquote(text);
  if (/[「」]|^$/.test(title)) return;
  const request = "新建" + kind + "「" + title + "」";
  const draft = createSimple(request, accessFor(request));
  if (draft?.action) return { ...draft, question, revisionPrompt: request };
}

export function createSimple(question: string, access: Access): CatTurn | undefined {
  if (!access.action || access.selected.size !== 1 || noteContentLimit(question)) return;
  let text = clean(undatedTaskRequest(question) ?? question).replace(/^(?:猫猫|请|你|帮我|给我|麻烦|替我|我想|在知识库里|在知识库中|在知识库|往知识库里|向知识库|\s)+/, "")
    .replace(/^(?:新建|创建|新增|添加|建|加)一?[个条篇项份]?(?:名为|叫做|叫)(.+?)的(笔记|文件夹|任务|项目|习惯|待办)$/, "新建$2$1")
    .replace(/^(?:把|将)(.+?)(?:加到|加入|添加到)(?:我的?)?(?:任务|待办)(?:清单|列表|事项)?$/, "新建任务$1")
    .replace(/^((?:新建|创建|新增|添加|建|加)一?[个项条]?)(?:待办事项|代办|待处理事项)/, "$1待办");
  const saved = quoted(text);
  if (saved.length === 1 && /^(?:把|将)?(?:记到|存入|收录到|保存到|写入|存到)(?:我的)?知识库(?:里|中)?$/.test(commandText(text))) {
    const tool = write(access, "create_note");
    if (tool) return draft(question, proposal(tool, { body: saved[0] }, new Map()));
  }
  const priority = text.match(/^(?:创建|新建|新增|添加|建|加)一?[个项条]?([高中低])优先级的?(?:任务|待办)/)
    ?? text.match(/^(?:创建|新建|新增|添加|建|加)一?[个项条]?(?:任务|待办).+?[，,]\s*(?:优先级(?:设为|为|是)?\s*)?([高中低])(?:优先级)?$/);
  const options = priority ? { priority: "高中低".indexOf(priority[1]) + 1 } : {};
  if (priority) {
    text = text.replace(/^((?:创建|新建|新增|添加|建|加)一?[个项条]?)[高中低]优先级的?/, "$1")
      .replace(/[，,]\s*(?:优先级(?:设为|为|是)?\s*)?[高中低](?:优先级)?$/, "");
  }
  const missing = text.match(/^(?:新建|创建|新增|添加|建|加|写|记|记录)一?[个条篇项份]?(?:新的?)?(笔记|文档|文件夹|任务|待办|习惯|项目)[：:]?$/);
  if (missing && priority) return;
  if (missing) return turn(question, "这" + (["笔记", "文档"].includes(missing[1]) ? "篇" : "个") + missing[1] +
    "叫什么名字？直接回复标题就可以了。", { needsTitle: missing[1] as CatTurn["needsTitle"] });
  const parsed = text.match(/^(?:新建|创建|新增|添加|建|加|写|记|记录)(?:一|两|[二三四五六2-6])?(?:个|条|篇|项|份)?(?:新的?)?(笔记|文档|文件夹|任务|待办|习惯|项目)(?:，?\s*(?:标题(?:为|是)?|名为|名称(?:为|是)?|叫做|叫|为))?\s*[:：，,]?\s*([\s\S]+)$/);
  if (!parsed) return;
  const [, kind, input] = parsed;
  if (/任务|待办/.test(kind) && /^(?:清单|列表|计划)/.test(input)) return;
  const tool = write(access, ({ 笔记: "create_note", 文档: "create_note", 文件夹: "create_note", 任务: "create_task",
    待办: "create_task", 习惯: "create_habit", 项目: "create_project" } as Record<string, string>)[kind]);
  if (!tool) return;
  const list = quoted(input);
  if (/^(?:任务|待办)$/.test(kind) && list.length > 1 && list.length <= MAX_STEPS &&
    !commandText(input).replace(/[、，,和与\s]/g, "") && list.every(t => t.length <= 200) && new Set(list).size === list.length) {
    return draft(question, bundle(list.map(title => proposal(tool, { title }, new Map()))));
  }
  const parts = input.match(/^(.+?)(?:[，,；;\n\s]+|(?<=[」”"》]))(?:正文|内容)(?:为|是|写)?\s*[:：]?\s*([\s\S]+)$/);
  if (parts && tool.name !== "create_note") return;
  const title = unquote(parts?.[1] ?? input);
  const rest = commandText(parts?.[1] ?? input);
  if (/^(?:它|这个|这些|上面|第一[个项条]|这篇|这条|这一项)/.test(rest)) return;
  if (!title || title.length > 200 || /[，,。；;、\n「“"《]|今天|明天|后天|这周|下周|周[一二三四五六日]|优先级|截止|每天|每日|\d+[点时]|\d{1,2}[:：]\d\d|关于|然后|记得|提醒|并且|并把|放到|加到|属于|关联|标签|目录|内容|如下|^叫|^一个|按照|根据|帮我|如下|分[钟鐘]/.test(rest)) return;
  if (list.length > (parts ? 2 : 1) || /^关于|^为我|^用/.test(input) ||
    /(?:并|后|再)(?:加|建|写|删|把|设置|修改|创建|完成|标记|提醒|安排)/.test(rest) ||
    (list.length && rest.trim())) return;
  return draft(question, proposal(tool, { title, ...options, ...(kind === "文件夹" && { kind: "folder" }),
    ...(parts && { body: unquote(parts[2]) }) }, new Map()));
}

export async function noteList(userId: string, question: string, filter: Parameters<typeof searchKnowledge>[1], allowKeywords = false) {
  // A literal title and an explicit phrase stay exact. For a plain search,
  // retry separated keywords together, inside the same account and folder.
  let result = await searchKnowledge(userId, filter);
  if (allowKeywords && !result.search.total && !filter.allWords && filter.q && !filter.offset) {
    const words = filter.q.trim().split(/\s+/);
    if (words.length >= 2 && words.length <= 5 && words.every(w => w.length > 1)) {
      result = await searchKnowledge(userId, { ...filter, allWords: true });
    }
  }
  const { records, search } = result;
  const { q, tag, total, offset, trash, archived } = search;
  const scope = trash ? "知识库垃圾桶" : archived ? "已归档笔记" : filter.kind === "folder" ? "知识库文件夹" : "知识库";
  const heading = search.allWords && q ? scope + "中同时包含「" + q.split(/\s+/).join("」「") + "」的结果" :
    q || tag ? scope + "中匹配「" + (q || "#" + tag) + "」的结果" :
    scope + (filter.parentId === null ? "根目录" : "") + (filter.pagesOnly ? "中的笔记（不含文件夹）" : "");
  const visible = total > records.length && records.length ? "，当前显示第 " + (offset + 1) + "–" + (offset + records.length) + " 项" : "";
  const answer = total && records.length ? heading + "共 " + total + " 项" + visible + "。" :
    !total && !q && !tag && !filter.kind && filter.parentId === undefined
      ? scope + (filter.pagesOnly ? "里暂时没有笔记。" : "里暂时没有页面。") + (!trash && !archived ? "可以说“新建笔记「我的第一篇笔记」”。" : "")
      : scope + "没有找到" + (q || tag ? "匹配「" + (q || "#" + tag) + "」的" : "") + "页面。可以换个关键词，或查看归档和垃圾桶。";
  return turn(question, answer, { records, search, sources: [scope], destination: trash ? "trash" : "notes" });
}

async function noteOperation(userId: string, question: string, access: Access, focus?: CatRecord) {
  const text = clean(question);
  const destination = appendDestination(text);
  const literal = destination && /^(?:请你|请|帮我|麻烦|将|把|\s)*「…」\s*(?:追加|补充|附加)(?:到|至|进)/.test(maskQuoted(text, "「…」"));
  const append = literal ? quoted(text)[0] : afterCommand(text, /(?:追加|补充|附加|末尾加上?|加上)(?:一(?:行|句|段|条))?(?:内容|正文|文字)?\s*[:：]?\s*/);
  const rename = afterCommand(text, /(?:重命名为?|改名为?|标题改[为成])\s*[:：]?\s*/);
  const command = commandText(text);
  if (!literal && /(?:追加|补充|附加)(?:到|至|进)/.test(command)) return;
  if (/然后|同时|并且|分别|全部|所有|并把|总结|分析|生成|整理|再把|提炼|提取|概括|改写|润色/.test(command)) return;
  if (/根据/.test(command) && !(focus && namedNoteChange(question))) return;
  const name = append ? "append_note" : rename || /置顶|归档/.test(command) ? "update_note" :
    /还原|恢复/.test(command) ? "restore_note" : /彻底删除|永久删除/.test(command) ? "permanently_delete_note" :
    /删除|删掉|移入垃圾桶|移入回收站/.test(command) ? "delete_note" : "";
  const tool = write(access, name);
  if (!tool || /移动|移到|修改正文|替换|到文件夹/.test(command)) return;
  const trash = ["restore_note", "permanently_delete_note"].includes(name);
  const title = destination || sourceNoteTitle(question);
  let id = focus?.id;
  if (!id) {
    const filter = { ...noteTarget(text), ...(destination && { q: destination }), trash };
    if (!filter.q || (!title && /第[一二三四五六七八九十\d]+[篇个项]|这篇|本篇|当前笔记/.test(command))) {
      const list = await noteList(userId, question, { trash, archived: filter.archived });
      if (list.records?.length) list.answer = "请先指定要操作的页面，例如“给第 1 篇追加「下周复习」”。";
      return list;
    }
    const found = await searchKnowledge(userId, filter);
    if (found.exactCount !== 1) {
      const records = title ? found.records.slice(0, found.exactCount) : found.records;
      return turn(question, records.length ? "请核对目标，告诉我要操作第几项。" : "没有找到同名页面，请确认标题或先搜索知识库。",
        { records, chooseTarget: records.length ? question : undefined, sources: ["知识库"], destination: trash ? "trash" : "notes" });
    }
    id = found.records[0].id;
  }
  const note = await readKnowledge(userId, id, trash);
  if (!note) return turn(question, "该页面不存在或状态已变化，请重新搜索。", { destination: "notes" });
  const expected = namedNoteChange(question)?.title ?? title;
  if (expected && note.title.toLowerCase() !== expected.toLowerCase()) {
    return turn(question, "页面标题已变化，请重新核对要操作的标题。", { destination: trash ? "trash" : "notes" });
  }
  const patch = append ? { text: unquote(append) } : rename ? { title: unquote(rename) } :
    /置顶/.test(command) ? { pinned: !/取消|不再/.test(command) } : /归档/.test(command) ? { archived: !/取消|不再/.test(command) } : {};
  const action = proposal(tool, { id, ...patch }, new Map([[id, note.title]]));
  if (name === "update_note" || name === "append_note") action.noteVersion = note.updatedAt.toISOString();
  return draft(question, action, ["知识库"]);
}

async function tickHabit(userId: string, question: string, access: Access, focus?: CatRecord) {
  const tool = write(access, "tick_habit");
  const text = clean(question);
  const command = commandText(text);
  if (!tool || /取消|撤销|昨天|明天|星期|[周月日号\d]|全部|所有|批量|两次|然后|并且|同时|负向|正向/.test(command.replace(/今日|第\s*\d+\s*[个项条]/g, ""))) return;
  const names = quoted(text);
  const raw = text.replace(/^(?:麻烦|请|帮我|给我|给|把|为|我|的|今天|今日|\s)+/, "")
    .replace(/(?:打(?:个|一下)?卡|签到|习惯|一次|一下|[:：\s])/g, "");
  const title = names[0] ?? raw;
  if (names.length > 1 || (!focus && !title)) return;
  const habits = await prisma.habit.findMany({
    where: { userId, archived: false, ...(focus ? { id: focus.id } : { title: { equals: title, mode: "insensitive" } }) },
    select: { id: true, title: true, direction: true }, take: PAGE_SIZE,
  });
  if (!habits.length && !names.length && !focus) return;
  if (habits.length !== 1) return turn(question, habits.length ? "有同名习惯，请告诉我要给第几项打卡。" : "没有找到这项习惯，请核对名称。",
    { sources: ["习惯"], destination: "habits", chooseTarget: habits.length ? question : undefined, records: habits.map(h => ({ id: h.id, module: "habits", title: h.title })) });
  const habit = habits[0];
  if (habit.direction === "both") return;
  return draft(question, proposal(tool, { id: habit.id, direction: habit.direction === "negative" ? "-" : "+", toggle: false },
    new Map([[habit.id, habit.title]])), ["习惯"]);
}

async function taskOperation(userId: string, question: string, access: Access, focus?: CatRecord) {
  const text = clean(question);
  const command = commandText(text);
  if (/全部|所有|然后|并且|同时|分别|批量|取消|未完成|再把|并把|之后|每个|昨天|明天|下周|延期|提前|截止/.test(command)) return;
  const rename = text.match(/(?:重命名为?|改名为?|标题改[为成])\s*[:：]?\s*(.+)$/);
  const priority = command.match(/(?:设为|改为|改成|设置为|调整为|标为)([高中低])优先级/);
  const tool = rename || priority ? write(access, "update_task") :
    write(access, "complete_task") ?? write(access, "delete_task");
  if (!tool) return;
  const names = quoted(text);
  if (names.length > (rename ? 2 : 1) || (focus && names.length && !rename && !names.includes(focus.title))) return;
  const raw = text.replace(/^(?:麻烦|请|帮我|给我|把|将|我|的|这个|这项|这条|完成|任务|待办|\s)+/, "")
    .replace(/(?:这个|这项|这条)?(?:任务|待办)?(?:标记为|标为|设为)?已?(?:完成|做完|勾掉)$/, "");
  const title = names[0] ?? (tool.name === "complete_task" ? raw : "");
  if (!focus && (!title || rename && names.length < 2)) return;
  const tasks = await prisma.task.findMany({
    where: { userId, ...(focus ? { id: focus.id } : { title: { equals: title, mode: "insensitive" } }) },
    select: { id: true, title: true, status: true, project: { select: { title: true } } }, take: PAGE_SIZE,
  });
  if (!tasks.length && !names.length && !focus) return;
  if (tasks.length !== 1) return turn(question, tasks.length ? "有同名任务，请指明要操作第几项。" : "没有找到这项任务，请核对标题。",
    { sources: ["任务"], destination: "tasks", chooseTarget: tasks.length ? question : undefined, records: tasks.map(t =>
      ({ id: t.id, module: "tasks", title: t.title, detail: [t.project?.title, t.status === "DONE" && "已完成"].filter(Boolean).join(" · ") })) });
  const task = tasks[0];
  if (tool.name === "complete_task" && task.status === "DONE") {
    return turn(question, "任务「" + task.title + "」已经完成，无需重复操作。", { sources: ["任务"] });
  }
  const patch = rename ? { title: unquote(rename[1]) } : priority ? { priority: "高中低".indexOf(priority[1]) + 1 } : {};
  return draft(question, proposal(tool, { id: task.id, ...patch }, new Map([[task.id, task.title]])), ["任务"]);
}

export async function directReply(userId: string, question: string, topic: string, access: Access, ref: Reference) {
  if (blockedRead(question)) return turn(question, "好的，这次不读取应用记录。");
  if (ref.choose) return turn(question, "请指出要用第几项，并说明想查看的内容或要做的改动。", { records: ref.choose });
  if (ref.listing) {
    const { query, offset } = ref.listing;
    return await directList(userId, question, query, offset) ?? directOverview(userId, question, query, offset);
  }
  if (ref.page) {
    const offset = Math.max(0, ref.page.offset + (/上|前/.test(question) ? -PAGE_SIZE : PAGE_SIZE));
    if (offset >= ref.page.total) return turn(question, "已经是最后一页了。", { search: ref.page, destination: "notes" });
    return noteList(userId, question, { ...ref.page, offset });
  }
  if (access.action && !undatedTaskRequest(question) && (access.selected.has("tasks") || access.selected.has("routines")) &&
    /\d(?:点|[:：]\d\d)/.test(question) && quoted(question).length <= 1) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
    const timed = timedCreation(question, formatYMDInTz(new Date(), user.timezone));
    const tool = timed && write(access, timed.tool);
    if (timed && tool) return draft(question, proposal(tool, timed.args, new Map()));
  }
  const simple = createSimple(question, access);
  if (simple) return simple;
  if (!access.action && !ref.focus) {
    const overview = await directOverview(userId, question, topic);
    if (overview) return overview;
  }
  if (access.selected.size !== 1) return;
  const text = commandText(topic);
  if (access.selected.has("notes")) {
    if (access.action) return noteOperation(userId, question, access, ref.focus);
    const filter = noteFilter(topic);
    // A subject such as “关于阅读的笔记” asks for matches. Only the words
    // outside that subject describe what to do with them.
    // Keep a boundary around the search term. Removing it from “提到 X 的笔记”
    // would create “提到的” and route a plain lookup to the model.
    const intent = quoted(topic).length ? maskQuoted(topic, "·") :
      filter.q && /关于|有关|相关|关键词|含有|包含|提到/.test(text) ? text.replace(filter.q, "·") : text;
    if (needsModel.test(intent)) return;
    const folder = /文件夹(?:里|中|下|内|的内容)|目录下|子页面/.test(text);
    if (ref.focus || folder || readBody.test(intent) && !/打开(?:我的)?知识库[。？！!？]?$/i.test(text)) {
      if (folder) filter.kind = "folder";
      const index = recordIndex(text, PAGE_SIZE);
      const match = !ref.focus && (filter.q || index !== null) ? await searchKnowledge(userId, filter) : undefined;
      const record = ref.focus ?? (match && index !== null ? match.records[index] :
        match?.exactCount === 1 || match?.records.length === 1 ? match.records[0] : undefined);
      if (record) {
        const note = await readKnowledge(userId, record.id, !!record.trash);
        if (!note) return turn(question, "找不到这篇笔记，可能已经移动或删除。", { destination: "notes" });
        if (record.trash) return turn(question, "这篇笔记在垃圾桶中，恢复后即可查看正文。", { records: [record], destination: "trash" });
        if (note.kind === "folder") return noteList(userId, question, { parentId: note.id, archived: note.archived });
        const body = note.body || "这篇笔记暂时没有正文。";
        const limit = 3600;
        const version = note.updatedAt.toISOString();
        const changed = ref.reading && ref.reading.version !== version;
        const offset = ref.reading && !changed ? Math.max(0, Math.min(Math.floor((body.length - 1) / limit) * limit,
          ref.reading.offset + (question.startsWith("上") ? -limit : limit))) : 0;
        const heading = changed ? "原文有改动，已从头开始。\n" : "";
        const section = body.length > limit ? " · 第 " + (offset / limit + 1) + " / " + Math.ceil(body.length / limit) + " 段" : "";
        return turn(question, heading + "「" + note.title + "」" + section + "\n" + body.slice(offset, offset + limit),
          { records: [noteRecord(note)], sources: ["笔记正文" + (section ? "（部分）" : "")],
            ...(section && { reading: { offset, more: offset + limit < body.length, version } }) });
      }
      if (!filter.q && /当前|这篇|那篇|某篇|正文|全文/.test(text)) {
        return turn(question, "请先选一篇笔记，或告诉我标题，例如“阅读笔记「读书清单」的正文”。", { destination: "notes" });
      }
    }
    return noteList(userId, question, noteFilter(topic), !quoted(question).length && !/关键[字词]|搜索词/.test(question));
  }
  if (!access.action && !ref.focus) return directList(userId, question, topic);
  if (access.selected.has("tasks")) return taskOperation(userId, question, access, ref.focus);
  if (access.selected.has("habits")) return tickHabit(userId, question, access, ref.focus);
}

export function referenceModule(ref: Reference): Module | undefined {
  return ref.focus?.module as Module | undefined;
}

import { afterCommand, maskQuoted, quoted } from "./phrases";
import { commandText } from "./scope";
import type { Prisma } from "@prisma/client";
import type { CatRecord, CatSearch } from "@/lib/ai-types";
import { noteSearchConditions, tagsFromString, tagFilterPattern } from "@/lib/notes";
import { prisma } from "@/lib/prisma";

export const PAGE_SIZE = 8;
export const BODY_SIZE = 12000;
type Filter = Partial<Omit<CatSearch, "total">> & { projectId?: string; areaId?: string; goalId?: string };
const summary = {
  id: true, title: true, kind: true, parentId: true, pinned: true, tags: true,
  updatedAt: true, archived: true, deletedAt: true, parent: { select: { title: true, userId: true } },
} satisfies Prisma.NoteSelect;
type Note = Prisma.NoteGetPayload<{ select: typeof summary }>;

export function noteRecord(note: Pick<Note, "id" | "title" | "kind" | "archived"> & { deletedAt?: Date | null; trash?: boolean }, detail?: string): CatRecord {
  return {
    module: "notes", id: note.id, title: note.title || "未命名页面",
    detail: [note.kind === "folder" && "文件夹", note.archived && "已归档", detail].filter(Boolean).join(" · "),
    ...((note.deletedAt || note.trash) && { trash: true }),
    ...(note.kind === "folder" && { folder: true }),
  };
}

export function excerpt(body: string, q: string) {
  const at = body.toLocaleLowerCase().indexOf(q.toLocaleLowerCase());
  if (at === -1) return "";
  const left = Math.max(0, at - 42);
  const right = at + q.length + 76;
  return (left ? "…" : "") + body.slice(left, right).replace(/\s+/g, " ") + (body.length > right ? "…" : "");
}

// Match the whole library before paging. A new folder with many children or
// many recently edited notes must not hide an older exact title.
export async function searchKnowledge(userId: string, input: Filter) {
  const { offset = 0, tag, kind, parentId, archived = false, trash = false, areaId, goalId, projectId } = input;
  const q = input.q?.trim() || "";
  const words = input.allWords ? q.split(/\s+/) : [];
  const where: Prisma.NoteWhereInput = {
    userId, kind: kind ?? (input.pagesOnly ? { not: "folder" } : undefined), parentId, areaId, goalId, projectId,
    ...(trash ? { deletedAt: { not: null } } : { archived, deletedAt: null }),
    ...(tag && { tags: { contains: tagFilterPattern(tag), mode: "insensitive" } }),
    ...(words.length ? { AND: words.map(word => ({ OR: noteSearchConditions(word) })) }
      : q ? { OR: noteSearchConditions(q) } : {}),
  };
  const exact = { title: { equals: q, mode: "insensitive" as const } };
  const orderBy: Prisma.NoteOrderByWithRelationInput[] = [
    ...(trash ? [{ deletedAt: "desc" as const }] : [{ pinned: "desc" as const }]),
    ...(parentId !== undefined ? [{ position: "asc" as const }] : []),
    { updatedAt: "desc" }, { id: "asc" },
  ];
  const [total, exactCount] = await Promise.all([
    prisma.note.count({ where }),
    q ? prisma.note.count({ where: { ...where, ...exact } }) : 0,
  ]);
  const select = { ...summary, body: !!q && !trash };
  const [titles, rest] = await Promise.all([
    exactCount > offset ? prisma.note.findMany({ where: { ...where, ...exact }, select, orderBy, skip: offset, take: PAGE_SIZE }) : [],
    total > Math.max(offset, exactCount) && exactCount < offset + PAGE_SIZE ? prisma.note.findMany({
      where: { ...where, ...(exactCount && { NOT: exact }) }, select, orderBy,
      skip: Math.max(0, offset - exactCount), take: PAGE_SIZE - Math.max(0, exactCount - offset),
    }) : [],
  ]);
  const notes = [...titles, ...rest].map(note => {
    const parent = note.parent?.userId === userId ? note.parent.title : undefined;
    const snippet = q && note.body ? excerpt(note.body, q) ||
      words.map(word => excerpt(note.body, word)).find(Boolean) : undefined;
    return {
      id: note.id, title: note.title, kind: note.kind, parentId: note.parentId, parent,
      archived: note.archived, pinned: note.pinned, tags: tagsFromString(note.tags),
      updatedAt: note.updatedAt.toISOString(), snippet, trash,
    };
  });
  const records = notes.map(n => noteRecord(n,
    [n.parent, n.snippet || n.tags.map(t => "#" + t).join(" ")].filter(Boolean).join(" · ")));
  return { search: { ...input, offset, total } as CatSearch, notes, records, exactCount };
}

// A title before the operation binds later pronouns in the same request.
// Exclude text to append, new titles and destinations such as folders.
export function sourceNoteTitle(question: string) {
  const title = quoted(question)[0];
  if (!title || title.length > 200 || noteTarget(question).q !== title) return;
  const masked = maskQuoted(question, "「…」");
  const index = masked.indexOf("「…」");
  const before = masked.slice(0, index).trimEnd();
  const after = masked.slice(index + 3).trimStart();
  if (/(?:新建|创建|添加|新增|生成|转成|另存为|重命名为?)(?:一[个篇份条])?(?:新的?)?(?:笔记|文档|页面)?$/.test(before)) return;
  if (/(?:当前|正在(?:打开|编辑|阅读)的?|本页)(?:这篇)?(?:笔记|文档|页面)/.test(masked)) return;
  if (/(?:笔记|文档|页面|知识库|阅读|读完|打开)(?:名为|标题为|叫做|叫)?$/.test(before) ||
      /^(?:这篇|那篇|的)?(?:笔记|文档|正文|全文)/.test(after)) return title;
}

// A request can read one note and append the result to a different one.
export function appendDestination(question: string) {
  const tail = afterCommand(question, /(?:追加|补充|附加)(?:到|至|进)\s*(?:我的?)?(?:知识库(?:中|里)?的?)?(?:笔记|文档|页面)?(?:名为|标题为|叫做|叫)?\s*/);
  if (!maskQuoted(tail, "「…」").startsWith("「…」")) return;
  return quoted(tail)[0];
}

// "找《标题》这篇笔记" names a page. It is not the open page or the last search result.
export function namedNoteLookup(question: string) {
  const named = question.match(/(?:查找|寻找|找到|找出|找一下|搜索|检索|搜一下|找(?!到|出|找|一下)|打开|阅读)\s*([^，。？！,?!]{1,100}?)[这那]篇(?:笔记|文档)[？?。！!\s]*$/)?.[1]?.trim();
  return !!named && !/^(?:找|一下|我的?|当前|刚才|我?正在(?:看|打开|编辑)的?|最近(?:看过|打开)的?)$/.test(named);
}

export function noteFilter(question: string): Filter {
  const text = question.trim().replace(/[？?。！!]+$/, "");
  const unquoted = commandText(text);
  const trash = /垃圾桶|回收站|已删除|已删掉|删除过|恢复(?:一下)?笔记|还原笔记/.test(unquoted);
  const archived = /归档/.test(unquoted) && !/未归档/.test(unquoted);
  const phrase = quoted(text)[0];
  const tag = unquoted.match(/#([^\s，,。？！!?「」“”"]{1,40})/)?.[1] ??
    (/标签/.test(unquoted) ? phrase ?? text.match(/标签(?:为|是|叫|[:：])?\s*([\w\u4e00-\u9fff]{1,40}?)(?:的笔记|的文档|$)/)?.[1] : undefined);
  const folder = /文件夹/.test(unquoted) && !/文件夹(?:里|下|中)/.test(unquoted);
  const root = /根目录|顶层|一级目录/.test(unquoted);
  const pagesOnly = !folder && /(?:几|多少|第[一二三四五六七八九十两\d]+)[条篇个份]?(?:笔记|文档)|(?:笔记|文档)(?:一共|总共)?(?:有多少|有几|数量|总数)/.test(unquoted);
  const filtered = { ...(trash && { trash }), ...(archived && { archived }), ...(folder && { kind: "folder" }),
    ...(pagesOnly && { pagesOnly }), ...(root && { parentId: null }) };
  if (!phrase && !namedNoteLookup(text) && /(?:当前|这篇|那篇|本篇|某篇)(?:正在编辑的|打开的)?(?:笔记|文档|页面)/.test(text)) return filtered;
  if (tag) return { ...filtered, tag: tag.replace(/的笔记$/, "") };
  if (phrase) return { ...filtered, q: phrase.slice(0, 200) };
  const keyword = text.match(/(?:关键[字词]|搜索词)(?:为|是|叫|[:：])?\s*([^，,。？！!?]{1,100})$/)?.[1];
  if (keyword?.trim()) return { ...filtered, q: keyword.trim() };
  const english = text.match(/(?:^|\s)(?:my\s+)?(?:notes?|knowledge\s*base)(?:\s+(?:for|about|on|containing|called|titled|named|with))?(?:[ :]+(.*))?$/i);
  if (english) return english[1]?.trim() ? { ...filtered, q: english[1].trim().slice(0, 200) } : filtered;
  if (/^(?:.*(?:找到|访问|看[得不]?到|看见|打开|检索|读取|查到|连接|使用|搜索|查看|操作|管理|查找|找不到|进入))?(?:一下)?(?:我的?)?(?:知识[库庫]|笔记库|笔记)(?:里|里面|中)?(?:了?[吗么呢吧]?|都?有什么东西|都?有什么内容|都有啥|都有些什么|都有哪些内容|在哪[里儿]?|找不到|都?写了什么)$/.test(text)) return filtered;
  // Keep the subject of a compound request separate from its destination.
  const source = text.match(/(?:根据|参考|把|将|从|用)(?:我?的?知识库(?:里|中)?的?)?(.{1,60}?)(?:这篇|的)?(?:笔记|文档)(?:中|里|转|变成|提|的|来|整理|总结|汇总|做成|生成|拆|创建|新建|添加|[,，])/);
  if (source && !/^(?:这|那|第.{1,3}|我的?|知识库|所有|全部|当前|今天)$/.test(source[1])) {
    return { ...filtered, q: source[1].trim() };
  }
  if (/根据|结合|转成|转为|提取|拆解|规划|总结.*(?:创建|新建)/.test(unquoted)) return filtered;
  // Strip conversational framing only after literal titles, keywords and tags have taken precedence.
  if (/(?:连接到?|接入|访问到?|连上|连到|读到|搜到|查到)(?:了)?(?:我的?)?(?:知识[库庫]|笔记库|笔记)(?:了?[吗么呢]?|了没|没有)$/.test(text)) return filtered;
  const related = text.match(/^关于(.{1,100}?)(?:我)?(?:记|写|保存|记录)过(?:哪些|什么|哪几篇)(?:笔记|文档)$/);
  if (related?.[1].trim()) return { ...filtered, q: related[1].trim() };
  const request = text
    .replace(/^我?还?记得(?=(?:我的?)?(?:知识库|笔记|以前|之前|曾经|写过))/, "")
    .replace(/[，,]\s*(?:能不能|可以)?(?:请|麻烦|帮我|给我)?(?:找出来|找找|找一下|查一下|打开|发给我|列出来|找得到吗)$/, "")
    .replace(/^我?(?:以前|之前|曾经|过去)的?(?=笔记(?:里|中)|写[的过]|记[的过])/, "我")
    .trim();
  const subject = /有没有|有关于|有叫|有跟|是否有/.test(request)
    ? request.replace(/的[吗呢么]?$/, "") : request;
  const term = subject
    .replace(/^(.{1,100}?)在(?:我的?)?(?:知识库|笔记库|笔记|文档)(?:里面|里|中)?[吗么呢]$/, "$1")
    .replace(/^(?:检查|确认)一下(?=(?:我的?)?(?:知识库|笔记|文档))/, "")
    .replace(/^(?:有哪|哪|有没有)些?(?:笔记|文档)(?=提到|包含|涉及|记录了)/, "")
    .replace(/查阅|翻阅|浏览一下|读一读/g, "查看")
    .replace(/(?:一共|总共)?有?(?:多少|几)[条篇个份]?(?=笔记|文档|文件夹|$)/, "")
    .replace(/(?:发给我|给我看看|给我看|让我看看|给我读一下)$/, "")
    .replace(/(?:的内容|的正文)?(?:帮我)?(?:总结|概括|分析|整理|提炼)(?:一下|一下子|下|要点)?$/, "")
    .replace(/^介绍一下(?:我的?)?/, "")
    .replace(/^(?:猫猫|请问|我想知道|我想|请|麻烦|你能不能|你可以|之前写的|(?:以前|之前|曾经)(?=有|写过|记过)|前几天写的|最近写的|帮我|给我|替我|能不能|能否|能|可以|你|在|到|从|去|进|把|检索|搜一搜|搜一下|搜索|搜搜|搜|找一找|找一下|找找|找出|找到|寻找|查找|查一查|找|查询|查一下|查看|查查|查下|查|看一下|看一看|看看|看下|看(?=我的|笔记|知识库)|列出|列一下|打开|展示|浏览|显示|阅读|读取|读一下|读(?=这篇|那篇|我的|笔记|第)|总结一下|总结|概括|告诉我|有没有|有哪些|我的|我|一下|一下子|\s)+/, "")
    .replace(/^(?:知识[库庫]|笔记库|第二大脑|(?:笔记|文档)(?=里|中)|垃圾桶|回收站|已归档|归档|已删除)(?:里面|里|下|中)?的?/, "")
    .replace(/^并(?:总结|概括|分析)/, "")
    .replace(/^(?:我)?(?:以前|之前|曾经|过去)?(?:写|保存|收藏|记录|记)(?:过的?|的)/, "")
    .replace(/^(?:是不是|是否)?有(?:一?个|一?篇|一?条)(?=名为|叫|关于|有关)/, "")
    .replace(/(?:的?(?:相关|有关)的?|的(?:所有|全部)?)(?:知识|资料|东西|信息|记录)(?=吗?$)/, "")
    .replace(/^(?:帮我|请|给我|并告诉我|告诉我|有没有|是否有|是否(?=收录|写过|提到)|有关于|关于|有关|(?:提到|提及)[了过]?|包含了?|含有|涉及到?|(?:记录|写|记|收录)过的?|写(?=关于)|收录了|记录了|(?:能不能|能|可以)(?:找到|搜到|查到)|名为|标题是|标题为|叫做|叫|有哪些|有|查一下|查查|查一查|查找|查看|检索一下|检索|搜索一下|搜索|搜一下|搜|找到|找出|找一找|找一下|找找|找|看一下|看看|我的|和|与|跟|所有|全部|最近更新的|最近的|最新的|一篇|那篇|这篇|[:：，,\s])+/, "")
    .replace(/(笔记|文档)没有$/, "$1")
    .replace(/(?:的?(?:正文|全文|内容|摘要|反向链接|目录|列表|层级|结构)|(?:的?(?:所有|全部)?|这篇|那篇)(?:知识库|笔记|文档|文件夹|知识页面|文章|页面)|的?(?:相关|有关)|吗|呢|吧|有哪些|有什么|有多少篇|有几篇|有多少|[？?。！!\s])+$/, "")
    .replace(/^(?:笔记|文档)(?:里面|里|中)?(?:的|有没有|关于|包含|叫|名为|和|与|[:：\s])?/, "")
    .replace(/^(?:我?写的|我?之前写的|我?保存的|我?收藏的)/, "").trim();
  const generic = !term || /^[一二三四五六七八九十两0-9]+篇$/.test(term)
    || /^(?:里面|里|中)?(?:都|一共)?(?:记录|保存|收藏|写|记)了?(?:些|过)?(?:什么|哪些|啥)(?:内容|东西|笔记)?$/.test(term)
    || /^(?:都|还有|都有)?(?:有)?(?:些什么|什么|哪些|啥)?(?:文件|东西|资料|内容|条目|记录)?$/.test(term)
    || /^(?:我的|所有|全部|回收站|垃圾桶|归档|已归档|每一篇|多少|多少篇|几篇|最近|最新|总数|数量|列表|里面|在哪[里儿]?|在哪里|所有的|最近更新|一共|根|顶层|一级|当前|这|某篇|清单|为空|能看到|能访问|能读取|能查到|能找到|能打开|能搜索|正文|相关|新建|创建)$/.test(term);
  return generic || /^(?:第[一二三四五六七八九十两\d]+[篇项条个]|那篇|这篇|怎么找|能读到|有哪些笔记|[我你]?找不到|(?:所有|全部)的?|能看见|都有些什么|里面有什么|啥|什么东西|目录)$/.test(term)
    || /[，,。?？]/.test(term) || term.length > 100 ? filtered : { ...filtered, q: term };
}

/** For a mutation, only search the source phrase. A new title, appended
 * paragraph or destination folder must never become the selected note. */
export function noteTarget(question: string): Filter {
  const command = commandText(question);
  const trash = /恢复|还原|永久删除|彻底删除|回收站里|垃圾桶里/.test(command);
  const archived = /已归档|取消归档|归档里/.test(command);
  const subject = maskQuoted(question, "「…」").replace(/^(?:请你|请|麻烦|帮我|给我|替我|给|将|把|对|我想|在|向|往|从|更新|修改|编辑|删除|删掉|彻底删除|永久删除|恢复|还原|移动|归档|取消归档|置顶|取消置顶|重命名|追加到|补充到|\s)+/, "")
    .replace(/(?:追加|补充|附加|末尾加|加上|改名|标题改|重命名|改为|改成|修改为|移入|移到|移动到|放进|放到|挪到|到文件夹|的?正文|的?内容|置顶|归档|删除|恢复|还原|加标签)[\s\S]*$/, "")
    .replace(/(?:中|里|的|上|，|,|。|\s)+$/, "");
  const filter = noteFilter(subject);
  if (subject.includes("「…」")) filter.q = quoted(question)[0]?.slice(0, 200);
  // In “根据搜索结果，删除标题完全等于「X」的笔记” the command
  // comes after a preamble. Only a quoted source in that clause qualifies.
  if (!filter.q) {
    const source = afterCommand(question, /(?:删除|删掉|恢复|还原)(?:其中的?|这篇|该)?(?:笔记|文档|页面)?(?:标题(?:完全)?(?:等于|为|是)|名为)?\s*/);
    if (maskQuoted(source, "「…」").startsWith("「…」")) filter.q = quoted(source)[0]?.slice(0, 200);
  }
  if (trash) filter.trash = true;
  if (archived) filter.archived = true;
  return filter;
}

// A destructive selection by literal title must never fall back to the
// closest full-text result, even if the model has seen a valid record ID.
export function namedNoteChange(question: string) {
  const command = commandText(question);
  if (!/删除|删掉|恢复|还原|移入回收站|移入垃圾桶/.test(command) ||
      /正文|内容包含|提到|关键[词字]|批量|分别/.test(command)) return;
  const names = quoted(question);
  if (names.length !== 1 || names[0].length > 200) return;
  const filter = noteTarget(question);
  if (filter.q === names[0]) return { title: names[0], trash: !!filter.trash };
}

// Resolve the destination separately from the page to move. A title may
// itself contain “移到”, so only inspect verbs outside quoted names.
export function moveDestination(question: string) {
  const rest = afterCommand(question, /移动到|移到|移入|挪到|放进|放到|搬到|到(?=文件夹|根目录)|\bto\s+(?=folder|root)/i);
  if (!rest || /^(?:回收站|垃圾桶)/.test(rest)) return;
  const text = maskQuoted(rest, "·");
  if (/^(?:知识库的?)?(?:根目录|顶层|root)\s*[。！.!]?$/i.test(text)) return { root: true } as const;
  const title = quoted(rest)[0] ?? rest.replace(/[。！.!]$/, "")
    .replace(/^(?:知识库的?)?(?:文件夹|目录|页面|笔记)(?:名为|叫做|叫)?\s*/, "")
    .replace(/(?:文件夹|目录|页面|笔记)?(?:里面?|下方?|中|内)?$/, "").trim();
  if (!title || title.length > 200 || (!quoted(rest).length && /[,，。；]|然后|并且|第.{0,3}个|^这[篇个]|^那[篇个]/.test(title))) return;
  return { root: false, title, folder: /文件夹|目录|folder/i.test(text) } as const;
}

export async function readKnowledge(userId: string, id: string, trash = false) {
  return prisma.note.findFirst({
    where: { userId, id, deletedAt: trash ? { not: null } : null },
    select: { ...summary, body: !trash },
  });
}

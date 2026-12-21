"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, BookHeart, ChevronDown, ChevronLeft, History, Laptop, LayoutGrid, Library, MessageCircle, Plus, Search, Settings2, Timer, Trash2, X } from "lucide-react";
import { flushPendingNotes } from "@/components/notes/use-note-autosave";
import { memoryKey, useCatMemory } from "@/hooks/use-cat-memory";
import { recall } from "@/lib/cat-memory";
import { useAiSettings } from "@/hooks/use-ai-settings";
import { api } from "@/lib/fetcher";
import { sendCatRequest } from "@/lib/cat-request";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import { runLabel } from "@/lib/ai-models";
import { libraryQuestion, referencesOpenNote } from "@/lib/assistant-pages";
import { localModelId, type CatContext, type CatConversation, type CatThread, type LibraryQuery } from "@/lib/ai-types";
import { useCompanionStore } from "@/stores/companion";
import { ActionCard } from "./cat-action";
import { CatExamples } from "./cat-examples";
import { RecordList } from "./cat-records";
import styles from "./cat-chat.module.css";

const path = "/api/ai/conversations";
const threadDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const suggestions = ["查看我的知识库", "我现在最适合做什么？", "新建任务「整理读书清单」"];
const localIdeas = ["查看我的知识库", "新建笔记「读书清单」", "我的未完成任务有几项？"];
const ideas = ["我有半小时，怎么安排？", "有点提不起劲，怎么开始？", "帮我想一个今天的反思问题"];

export function CatChat() {
  const pathname = usePathname();
  const router = useRouter();
  const noteId = pathname.match(/^\/notes\/(c[\w]{8,})$/)?.[1];
  const open = useCompanionStore(s => s.chatOpen);
  const setOpen = useCompanionStore(s => s.setChatOpen);
  const { query: settings, userId } = useAiSettings(open);
  const [active, setActive] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [desktopDraft, setDesktopDraft] = useState("");
  const [readProgress, setReadProgress] = useState("");
  const [error, setError] = useState("");
  const bridge = open ? getDesktopBridge() : null;
  const localModel = useQuery({
    queryKey: ["cat-local-model"],
    enabled: !!bridge?.assistantLocalAvailable,
    queryFn: async () => !!await bridge?.assistantLocalAvailable?.(),
    retry: false, refetchOnWindowFocus: false,
  });
  const model = useMutation({
    mutationFn: async (enable: boolean | "local") => {
      const choice = await bridge?.assistantModel?.(enable);
      if (choice?.error) throw new Error(choice.error);
      return choice?.config;
    },
    onError(e) { setError(e.message); },
  });
  const usingLocal = model.data?.model === localModelId;
  const canUseLocal = !!(localModel.data && bridge?.assistantModel && bridge.assistantComplete && !usingLocal);
  function chooseLocal() {
    setError("");
    setHistory(false);
    model.mutate("local");
  }
  const resetModel = model.reset;
  useEffect(() => {
    if (!open) return;
    return () => {
      resetModel();
      void getDesktopBridge()?.assistantModel?.(false).catch(() => {});
    };
  }, [open, userId, resetModel]);
  const preferenceKey = "lifeos-cat-context:" + userId;
  const [personal, setPersonal] = useState(() => {
    try { return localStorage.getItem(preferenceKey) !== "off"; }
    catch { return true; }
  });
  const [panel, setPanel] = useState<"today" | "examples" | null>(null);
  const preview = panel === "today";
  function changeContext(enabled: boolean) {
    setPersonal(enabled);
    setPanel(null);
    try { localStorage.setItem(preferenceKey, enabled ? "on" : "off"); }
    catch { /* Keep the choice for this session if device storage is unavailable. */ }
  }
  const memory = useCatMemory(userId, open && personal);
  const remembered = personal && memory.query.data?.enabled ? memory.query.data.entries : [];
  const selected = draft.trim() ? recall(remembered, draft) : [];
  const today = useQuery({
    queryKey: ["cat", userId, "today"], enabled: open && !!userId && personal && preview,
    queryFn: () => api<CatContext>("/api/ai/context"), staleTime: 0, refetchInterval: 60000,
  });
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const cache = useQueryClient();
  const listKey = ["cat", userId, "list"];
  const detailKey = (id: string | null) => ["cat", userId, "thread", id];
  const list = useQuery({
    queryKey: listKey, enabled: open && !!userId,
    queryFn: () => api<CatThread[]>(path), retry: 1,
  });
  const matching = filter.trim().toLowerCase();
  const threads = list.data?.filter(t => !matching || t.title.toLowerCase().includes(matching));
  const current = useQuery({
    queryKey: detailKey(active), enabled: open && !!userId && !!active,
    queryFn: () => api<CatConversation>(path + "?id=" + active), retry: false,
    refetchInterval: query => query.state.data?.turns.at(-1)?.action?.status === "running" ? 2500 : false,
  });
  const send = useMutation({
    onMutate() { setReadProgress(""); },
    onSettled() { setReadProgress(""); },
    mutationFn: async (request: string | LibraryQuery) => {
      if (personal && noteId) await flushPendingNotes();
      return sendCatRequest({
        id: active ?? undefined, personal, revision: current.data?.revision ?? 0,
        ...(typeof request === "string"
          ? { question: request, noteId: personal && referencesOpenNote.test(request) ? noteId : undefined }
          : { library: request }),
      }, model.data, setReadProgress);
    },
    onSuccess(thread, question) {
      cache.setQueryData(detailKey(thread.id), thread);
      setActive(thread.id);
      if (typeof question === "string") {
        if (personal) void cache.invalidateQueries({ queryKey: memoryKey(userId) });
        setDraft(value => value.trim() === question ? "" : value);
      }
      void cache.invalidateQueries({ queryKey: listKey });
    },
    onError(e) {
      setError(e.message);
      if (active) void current.refetch();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(path + "?id=" + id, { method: "DELETE" }),
    onSuccess(_, id) {
      if (id === active) choose(null);
      cache.removeQueries({ queryKey: detailKey(id) });
      void cache.invalidateQueries({ queryKey: listKey });
    },
    onError(e) { setError(e.message); },
  });
  const decision = useMutation({
    mutationFn: async ({ actionId, decision }: { actionId: string; decision: "confirm" | "cancel" }) => {
      if (noteId && decision === "confirm") await flushPendingNotes();
      return api<CatConversation>("/api/ai/actions", { method: "POST", json: {
        id: active, actionId, decision, revision: current.data?.revision,
      } });
    },
    onSuccess(thread) {
      cache.setQueryData(detailKey(thread.id), thread);
      const action = thread.turns.at(-1)?.action;
      const applied = (action?.steps ?? (action ? [action] : [])).filter(step => step.status === "done");
      if (applied.length) {
        if (noteId && applied.some(step => step.tool === "delete_note" &&
          (step.args.id === noteId || step.deletedNoteIds?.includes(noteId)))) router.replace("/notes/trash");
        void cache.invalidateQueries({ predicate: query => query.queryKey[0] !== "cat" || query.queryKey[2] !== "thread" });
      }
      else void cache.invalidateQueries({ queryKey: listKey });
    },
    onError(e) {
      setError(e.message);
      void current.refetch();
    },
  });
  const busy = send.isPending || remove.isPending || decision.isPending || model.isPending;
  const status = current.data?.turns.at(-1)?.action?.status;
  const waiting = status === "pending" || status === "running";
  const linked = !!model.data || !!settings.data?.configured;
  const full = (current.data?.turns.length ?? 0) >= 50;
  const unavailable = busy || waiting || (!linked && !personal) || !userId || full || (!!active && !current.data);
  const prompts = personal ? (noteId ? [linked ? "总结当前笔记" : "阅读当前笔记", "查看我的知识库", "给当前笔记追加「待补充」"]
    : linked ? suggestions : localIdeas) : ideas;

  useEffect(() => {
    if (!userId) return;
    return getDesktopBridge()?.onAssistantRequest?.(question => {
      setHistory(false);
      setPanel(null);
      setOpen(true);
      if (question) setDesktopDraft(question);
    });
  }, [setOpen, userId]);

  // Preserve a draft already in the editor, a pending confirmation and the
  // user's data-sharing choice. The desktop never submits a chat request.
  useEffect(() => {
    if (!open || !personal || unavailable || draft || !desktopDraft) return;
    setDraft(desktopDraft);
    setDesktopDraft("");
    input.current?.focus();
  }, [desktopDraft, draft, open, personal, unavailable]);

  useEffect(() => {
    if (!open || history || panel) return;
    const frame = requestAnimationFrame(() => {
      const container = scroll.current;
      if (!container) return;
      const last = container.lastElementChild;
      container.scrollTop = last && last.clientHeight > container.clientHeight - 36
        ? container.scrollTop + last.getBoundingClientRect().top - container.getBoundingClientRect().top - 12
        : container.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, history, panel, active, current.data, memory.query.data?.revision, send.isPending, readProgress, error]);

  function choose(id: string | null) {
    setHistory(false);
    setFilter("");
    setPanel(null);
    setActive(id);
    setError("");
    if (!id || id !== active) setDraft("");
  }
  function submit(question: string | LibraryQuery = draft.trim()) {
    if (unavailable || !question || (!personal && typeof question !== "string")) return;
    setError("");
    setPanel(null);
    send.mutate(question);
  }

  function fill(text: string) {
    setDraft(text);
    setPanel(null);
    input.current?.focus();
  }

  return <Dialog.Root open={open} onOpenChange={v => { setOpen(v); setHistory(false); setPanel(null); }}>
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay} />
      <Dialog.Content className={styles.window} data-history={history} aria-describedby={undefined}
        onOpenAutoFocus={e => { e.preventDefault(); if (window.innerWidth > 720) input.current?.focus(); }}>
        <header className={styles.header}>
          <button className={styles.mobile} aria-label={history ? "返回聊天" : "历史对话"}
            onClick={() => setHistory(!history)}>{history ? <ChevronLeft /> : <History />}</button>
          <Dialog.Title className={styles.title}>{history ? "历史对话" : "猫猫问答"}</Dialog.Title>
          {personal && !history && !waiting && !full && <button className={styles.guide} disabled={unavailable}
            aria-expanded={panel === "examples"} aria-label={panel === "examples" ? "返回对话" : "功能示例"}
            onClick={() => setPanel(panel === "examples" ? null : "examples")}>
            {panel === "examples" ? <ChevronLeft /> : <LayoutGrid />}{panel === "examples" ? "返回" : "示例"}
          </button>}
          <button className={styles.timer} aria-label="陪伴计时"
            onClick={() => useCompanionStore.getState().setSheetOpen(true)}><Timer />计时</button>
          <button className={styles.mobile} disabled={busy} aria-label="新建对话" onClick={() => choose(null)}><Plus /></button>
          <Dialog.Close aria-label="关闭问答"><X /></Dialog.Close>
        </header>
        <aside className={styles.side}>
          <button className={styles.create} disabled={busy} onClick={() => choose(null)}><Plus />新建对话</button>
          <strong>历史对话</strong>
          {!!list.data?.length && <label className={styles.threadSearch}>
            <Search />
            <input type="search" autoComplete="off" aria-label="搜索对话标题" placeholder="搜索对话标题"
              value={filter} onChange={e => setFilter(e.target.value)} />
          </label>}
          <div className={styles.list}>
            {list.isError ? <button onClick={() => void list.refetch()}>加载失败，重试</button>
              : list.isPending ? "正在读取…" : !list.data.length ? "还没有对话" : !threads?.length ? "没有匹配的对话" : threads.map(item =>
                <div key={item.id} className={styles.item} data-selected={item.id === active}>
                  <button title={item.title} disabled={busy} onClick={() => choose(item.id)}>
                    <MessageCircle />
                    <span>{item.title}<time dateTime={item.updatedAt}>{threadDate.format(new Date(item.updatedAt))}</time></span>
                  </button>
                  <button disabled={busy} aria-label={"删除对话 " + item.title} onClick={() => {
                    if (window.confirm("删除「" + item.title + "」及其全部消息？已保存的长期记忆会保留。")) remove.mutate(item.id);
                  }}><Trash2 /></button>
                </div>)}
          </div>
          {history && error && <p role="alert">{error}</p>}
          {canUseLocal && <button className={styles.device} disabled={busy} onClick={chooseLocal}
            title="在这台 Mac 上运行 Qwen3 4B，对话和记录仍会同步到 LifeOS">
            <Laptop />用本机模型
          </button>}
          {bridge?.assistantModel && bridge.assistantComplete && <button className={styles.device} disabled={busy}
            aria-pressed={!!model.data} onClick={() => { setError(""); model.mutate(!model.data); }}>
            <MessageCircle />{model.isPending ? "正在连接…" : model.data ? "切回账号连接" : "用桌宠模型"}
          </button>}
          <Link href="/settings#settings-ai" onClick={() => setOpen(false)}><Settings2 />AI 模型设置</Link>
        </aside>
        <div className={styles.chat}>
          {panel === "examples" ? <CatExamples linked={linked} select={fill} /> : preview ? <div className={styles.preview}>
            <div className={styles.memoryPreview}>
              <Link href="/settings#settings-ai" onClick={() => setOpen(false)}>
                <BookHeart />长期记忆{memory.query.data?.enabled === false ? "已暂停" : " · " + remembered.length + " 条"} · 管理
              </Link>
              {memory.query.data?.enabled && <span>{!draft.trim() ? "输入问题后，可以在这里预览相关记忆。" :
                selected.length ? "根据这次问题选出的记忆" : "这次没有匹配到相关记忆。"}</span>}
              {selected.map(entry => <p key={entry.id}>{entry.text}</p>)}
            </div>
            <h3>今日概览</h3>
            {today.data ? <>
              <span>{today.data.time}</span>
              <strong>{today.data.energy}</strong>
              <p>{today.data.progress}</p>
              {today.data.tasks.map(task => <button key={task.id} disabled={unavailable} onClick={() => {
                fill("任务「" + task.title + "」可以从哪一步开始？");
              }}>{task.title}<span>{task.detail}</span></button>)}
              {!!today.data.schedule.length && <h3>接下来的日程</h3>}
              {today.data.schedule.map((slot,i) => <p key={i}>{slot}</p>)}
              <span>发送时刷新概览。按问题查询的记录也会发给当前模型，包括相关笔记、反思或账本内容。</span>
            </> : today.isError ? <button onClick={() => void today.refetch()}>读取失败，重试</button> : "正在读取…"}
          </div> : <div className={styles.scroll} ref={scroll} role="log" aria-label="对话内容">
            {!active && !send.isPending && <div className={styles.welcome}>
              <Image src="/art-packs/desktop-pet/cat-awake.webp" width={84} height={62} alt="" unoptimized />
              <h3>{personal ? "今天想让我帮你做什么？" : "今天想聊点什么？"}</h3>
              {settings.isPending ? <p>正在读取模型设置…</p>
                : settings.isError ? <button onClick={() => void settings.refetch()}>读取失败，点击重试</button>
                : linked || personal ? prompts.map(q => <button key={q} disabled={unavailable} onClick={() => {
                  if (q === "查看我的知识库" || q === "阅读当前笔记") submit(q);
                  else { setDraft(q); input.current?.focus(); }
                }}>{q}</button>)
                : <p>在设置中连接 AI 模型，就可以开始聊天了。</p>}
            </div>}
            {active && !current.data && (current.isError
              ? <button onClick={() => void current.refetch()}>加载失败，点击重试</button> : "正在读取对话…")}
            {current.data?.turns.map((turn, i) => <div key={i} className={styles.turn}>
              <p className={styles.question}>{turn.question}</p>
              <div className={styles.answer}>
                <Image src="/art-packs/desktop-pet/cat-awake.webp" alt="猫猫" width={30} height={23} unoptimized />
                <div>
                  <p>{turn.action && turn.action.status !== "pending" ? "操作记录" : turn.answer}</p>
                  {turn.aiRun && <span className={styles.sources} title={turn.aiRun.model}>{runLabel(turn.aiRun)}</span>}
                  {!!turn.sources?.length && <span className={styles.sources}>参考了 {turn.sources.join(" · ")}</span>}
                  {turn.modelError && <div className={styles.shortcuts}>
                    <Link href="/settings#settings-ai" onClick={() => setOpen(false)}>检查模型连接</Link>
                    {!unavailable && !draft && personal && i === current.data.turns.length - 1 &&
                      <button onClick={() => fill(turn.question)}>重新填入问题</button>}
                    {canUseLocal && !unavailable && !draft && i === current.data.turns.length - 1 &&
                      <button onClick={() => { fill(turn.question); chooseLocal(); }}>改用本机并填入问题</button>}
                  </div>}
                </div>
              </div>
              {!turn.action && <RecordList turn={turn} linked={linked} ask={personal && !unavailable && i === current.data.turns.length - 1 ? submit : undefined} />}
              {turn.remembered?.map(id => {
                const entry = remembered.find(e => e.id === id);
                return entry && <div key={id} className={styles.memoryRow}>
                  <BookHeart /><span>已记住 · {entry.text}</span>
                  <button disabled={busy || memory.change.isPending} onClick={() => {
                    setError("");
                    memory.change.mutate({ action: "remove", id }, { onError: e => setError(e.message) });
                  }}>忘记</button>
                </div>;
              })}
              {turn.memoryFull && <Link href="/settings#settings-ai" onClick={() => setOpen(false)}>记忆已满，前往整理</Link>}
              {turn.action && <ActionCard action={turn.action} busy={busy}
                revise={full || !personal ? undefined : () => {
                  if (!turn.action) return;
                  setError("");
                  decision.mutate({ actionId: turn.action.id, decision: "cancel" }, { onSuccess() {
                    setDraft(turn.revisionPrompt ?? turn.question);
                    requestAnimationFrame(() => input.current?.focus());
                  } });
                }}
                decide={(actionId, choice) => {
                  setError("");
                  decision.mutate({ actionId, decision: choice });
                }} />}
            </div>)}
            {send.isPending && <div className={styles.turn}>
              <p className={styles.question}>{typeof send.variables === "string" ? send.variables : libraryQuestion(send.variables)}</p>
              <p role="status">{readProgress && personal ? readProgress + "，正在整理回答…" :
                typeof send.variables === "string" ? "猫猫正在想…" : "正在搜索知识库…"}</p>
            </div>}
          </div>}
          {desktopDraft && <div className={styles.desktopDraft} role="status">
            <span title={desktopDraft}>桌宠草稿 · {desktopDraft}</span>
            {waiting || full ? <button disabled={busy} onClick={() => choose(null)}>用新对话打开</button>
              : !personal ? <span>请先开启「结合应用数据」</span>
              : draft && <button disabled={unavailable} onClick={() => {
                fill(desktopDraft);
                setDesktopDraft("");
              }}>替换当前草稿</button>}
            <button aria-label="忽略桌宠草稿" onClick={() => setDesktopDraft("")}><X /></button>
          </div>}
          {!waiting && !full && <div className={styles.context}>
            <label><input type="checkbox" checked={personal} disabled={busy}
              onChange={e => changeContext(e.target.checked)} />结合应用数据</label>
            {personal && <div className={styles.shortcuts}>
              <button disabled={unavailable} onClick={() => submit("查看我的知识库")}><Library />知识库</button>
              <button aria-expanded={preview} disabled={busy} onClick={() => setPanel(preview ? null : "today")}>
                {preview ? "返回对话" : "今日概览"}<ChevronDown /></button>
            </div>}
          </div>}
          {model.data && <span role="status" className={styles.deviceInfo}>
            {usingLocal ? "本机模型 · Qwen3 4B" : "桌宠模型 · " + model.data.model}
          </span>}
          {error && <p role="alert">{error}{/模型|密钥|额度|余额/.test(error) && <>
            {canUseLocal && <button disabled={busy} onClick={chooseLocal}>改用本机模型</button>}
            {usingLocal && /授权已结束|重新选择/.test(error) && <button disabled={busy} onClick={chooseLocal}>重新启用本机模型</button>}
            <Link href="/settings#settings-ai" onClick={() => setOpen(false)}>检查模型连接</Link>
          </>}</p>}
          {waiting ? null : full ? <button className={styles.connect} onClick={() => choose(null)}>已聊满 50 轮，开启新对话</button>
            : !linked && !personal && !settings.isPending ? <Link className={styles.connect} href="/settings#settings-ai" onClick={() => setOpen(false)}>
              <Settings2 />前往 AI 模型设置</Link>
            : <form onSubmit={e => { e.preventDefault(); submit(); }}>
              <textarea ref={input} rows={2} value={draft} maxLength={2000} disabled={unavailable}
                aria-label="问猫猫" placeholder={!personal ? "问问猫猫…" : noteId ? (linked ? "总结当前笔记，或给当前笔记追加…" : "阅读当前笔记，或给当前笔记追加…") : "查笔记、建任务、安排日程…"} onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 &&
                    window.matchMedia("(pointer:fine)").matches) {
                    e.preventDefault(); submit();
                  }
                }} />
              <button type="submit" aria-label="发送" disabled={unavailable || !draft.trim()}><ArrowUp /></button>
            </form>}
          <small>{status === "running" ? "正在执行，请勿重复提交。" : waiting ? "仅在确认后执行，关闭对话会保留待确认的操作。"
            : usingLocal ? "Qwen 在本机运行。对话和相关记录仍会同步到 LifeOS。修改前会请你确认。"
            : !personal ? "普通聊天只发送本次问题和最近 8 轮普通对话。查知识库或管理记录请开启「结合应用数据」。"
            : !linked ? <>本地可查笔记、建任务。<Link href="/settings#settings-ai" onClick={() => setOpen(false)}>连接模型</Link>后可分析和规划。</>
            : "修改前会请你确认。模型按需接收概览、近期对话、相关记录" + (memory.query.data?.enabled ? "和记忆。" : "。")}</small>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

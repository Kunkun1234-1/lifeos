"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, BookHeart, ChevronDown, ChevronLeft, History, MessageCircle, Plus, Settings2, Timer, Trash2, X } from "lucide-react";
import { memoryKey, useCatMemory } from "@/hooks/use-cat-memory";
import { recall } from "@/lib/cat-memory";
import { useAiSettings } from "@/hooks/use-ai-settings";
import { api } from "@/lib/fetcher";
import { runLabel } from "@/lib/ai-models";
import type { CatContext, CatConversation, CatThread } from "@/lib/ai-types";
import { useCompanionStore } from "@/stores/companion";
import { ActionCard } from "./cat-action";
import styles from "./cat-chat.module.css";

const path = "/api/ai/conversations";
const suggestions = ["我现在最适合做什么？", "查一下知识库里的读书笔记", "我的储蓄池有多少钱？"];
const ideas = ["我有半小时，怎么安排？", "有点提不起劲，怎么开始？", "帮我想一个今天的反思问题"];

export function CatChat() {
  const open = useCompanionStore(s => s.chatOpen);
  const setOpen = useCompanionStore(s => s.setChatOpen);
  const { query: settings, userId } = useAiSettings(open);
  const [active, setActive] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const preferenceKey = "lifeos-cat-context:" + userId;
  const [personal, setPersonal] = useState(() => {
    try { return localStorage.getItem(preferenceKey) !== "off"; }
    catch { return true; }
  });
  const [preview, setPreview] = useState(false);
  function changeContext(enabled: boolean) {
    setPersonal(enabled);
    setPreview(false);
    try { localStorage.setItem(preferenceKey, enabled ? "on" : "off"); }
    catch { /* Keep the choice for this session if device storage is unavailable. */ }
  }
  const memory = useCatMemory(userId, open && personal && !!settings.data?.configured);
  const remembered = personal && memory.query.data?.enabled ? memory.query.data.entries : [];
  const selected = draft.trim() ? recall(remembered, draft) : [];
  const today = useQuery({
    queryKey: ["cat", userId, "today"], enabled: open && !!userId && personal && !!settings.data?.configured,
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
  const current = useQuery({
    queryKey: detailKey(active), enabled: open && !!userId && !!active,
    queryFn: () => api<CatConversation>(path + "?id=" + active), retry: false,
    refetchInterval: query => query.state.data?.turns.at(-1)?.action?.status === "running" ? 2500 : false,
  });
  const send = useMutation({
    mutationFn: (question: string) => api<CatConversation>(path, { method: "POST", json: {
      id: active ?? undefined, question, personal, revision: current.data?.revision ?? 0,
    } }),
    onSuccess(thread) {
      cache.setQueryData(detailKey(thread.id), thread);
      setActive(thread.id);
      if (personal) void cache.invalidateQueries({ queryKey: memoryKey(userId) });
      setDraft("");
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
    mutationFn: ({ actionId, decision }: { actionId: string; decision: "confirm" | "cancel" }) =>
      api<CatConversation>("/api/ai/actions", { method: "POST", json: {
        id: active, actionId, decision, revision: current.data?.revision,
      } }),
    onSuccess(thread) {
      cache.setQueryData(detailKey(thread.id), thread);
      if (thread.turns.at(-1)?.action?.status === "done") void cache.invalidateQueries();
      else void cache.invalidateQueries({ queryKey: listKey });
    },
    onError(e) {
      setError(e.message);
      void current.refetch();
    },
  });
  const busy = send.isPending || remove.isPending || decision.isPending;
  const status = current.data?.turns.at(-1)?.action?.status;
  const waiting = status === "pending" || status === "running";
  const linked = settings.data?.configured;
  const full = (current.data?.turns.length ?? 0) >= 50;
  const unavailable = busy || waiting || !linked || full || (!!active && !current.data);

  useEffect(() => {
    if (!open || history || preview) return;
    const frame = requestAnimationFrame(() => {
      if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, history, preview, active, current.data, memory.query.data?.revision, send.isPending, error]);

  function choose(id: string | null) {
    setHistory(false);
    setPreview(false);
    setActive(id);
    setError("");
    if (!id || id !== active) setDraft("");
  }
  function submit() {
    if (unavailable || !draft.trim()) return;
    setError("");
    setPreview(false);
    send.mutate(draft.trim());
  }

  return <Dialog.Root open={open} onOpenChange={v => { setOpen(v); setHistory(false); }}>
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay} />
      <Dialog.Content className={styles.window} data-history={history} aria-describedby={undefined}
        onOpenAutoFocus={e => { e.preventDefault(); if (window.innerWidth > 720) input.current?.focus(); }}>
        <header className={styles.header}>
          <button className={styles.mobile} aria-label={history ? "返回聊天" : "历史对话"}
            onClick={() => setHistory(!history)}>{history ? <ChevronLeft /> : <History />}</button>
          <Dialog.Title className={styles.title}>{history ? "历史对话" : "猫猫问答"}</Dialog.Title>
          <button className={styles.timer} aria-label="陪伴计时"
            onClick={() => useCompanionStore.getState().setSheetOpen(true)}><Timer />计时</button>
          <button className={styles.mobile} disabled={busy} aria-label="新建对话" onClick={() => choose(null)}><Plus /></button>
          <Dialog.Close aria-label="关闭问答"><X /></Dialog.Close>
        </header>
        <aside className={styles.side}>
          <button className={styles.create} disabled={busy} onClick={() => choose(null)}><Plus />新建对话</button>
          <strong>历史对话</strong>
          <div className={styles.list}>
            {list.isError ? <button onClick={() => void list.refetch()}>加载失败，重试</button>
              : list.isPending ? "正在读取…" : !list.data.length ? "还没有对话" : list.data.map(item =>
                <div key={item.id} className={styles.item} data-selected={item.id === active}>
                  <button title={item.title} disabled={busy} onClick={() => choose(item.id)}>
                    <MessageCircle /><span>{item.title}</span>
                  </button>
                  <button disabled={busy} aria-label={"删除对话 " + item.title} onClick={() => {
                    if (window.confirm("删除「" + item.title + "」及其全部消息？已保存的长期记忆会保留。")) remove.mutate(item.id);
                  }}><Trash2 /></button>
                </div>)}
          </div>
          {history && error && <p role="alert">{error}</p>}
          <Link href="/settings#settings-ai" onClick={() => setOpen(false)}><Settings2 />AI 模型设置</Link>
        </aside>
        <div className={styles.chat}>
          {preview ? <div className={styles.preview}>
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
                setDraft("「" + task.title + "」可以从哪一步开始？"); setPreview(false); input.current?.focus();
              }}>{task.title}<span>{task.detail}</span></button>)}
              {!!today.data.schedule.length && <h3>接下来的日程</h3>}
              {today.data.schedule.map((slot,i) => <p key={i}>{slot}</p>)}
              <span>发送时刷新概览。按问题查询的记录也会发给当前模型，包括相关笔记、反思或账本内容。</span>
            </> : today.isError ? <button onClick={() => void today.refetch()}>读取失败，重试</button> : "正在读取…"}
          </div> : <div className={styles.scroll} ref={scroll} role="log" aria-label="对话内容">
            {!active && !send.isPending && <div className={styles.welcome}>
              <Image src="/art-packs/desktop-pet/cat-awake.webp" width={84} height={62} alt="" unoptimized />
              <h3>今天想聊点什么？</h3>
              {settings.isPending ? <p>正在读取模型设置…</p>
                : settings.isError ? <button onClick={() => void settings.refetch()}>读取失败，点击重试</button>
                : linked ? (personal ? suggestions : ideas).map(q => <button key={q} onClick={() => { setDraft(q); input.current?.focus(); }}>{q}</button>)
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
                  {turn.sources && <span className={styles.sources}>参考了 {turn.sources.join(" · ")}</span>}
                </div>
              </div>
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
              {turn.action && <ActionCard action={turn.action} busy={busy} decide={(actionId, choice) => {
                setError("");
                decision.mutate({ actionId, decision: choice });
              }} />}
            </div>)}
            {send.isPending && <div className={styles.turn}>
              <p className={styles.question}>{send.variables}</p><p role="status">猫猫正在想…</p>
            </div>}
          </div>}
          {linked && !waiting && !full && <div className={styles.context}>
            <label><input type="checkbox" checked={personal} disabled={busy}
              onChange={e => changeContext(e.target.checked)} />结合应用数据</label>
            {personal && <button aria-expanded={preview} disabled={busy} onClick={() => setPreview(!preview)}>
              {preview ? "返回对话" : "查看今日概览"}<ChevronDown /></button>}
          </div>}
          {error && <p role="alert">{error}</p>}
          {waiting ? null : full ? <button className={styles.connect} onClick={() => choose(null)}>已聊满 50 轮，开启新对话</button>
            : !linked && !settings.isPending ? <Link className={styles.connect} href="/settings#settings-ai" onClick={() => setOpen(false)}>
              <Settings2 />前往 AI 模型设置</Link>
            : <form onSubmit={e => { e.preventDefault(); submit(); }}>
              <textarea ref={input} rows={2} value={draft} maxLength={2000} disabled={unavailable}
                aria-label="问猫猫" placeholder={personal && memory.query.data?.enabled && !active ? "试试说「记住，我喜欢上午写作」" : "问问猫猫…"} onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 &&
                    window.matchMedia("(pointer:fine)").matches) {
                    e.preventDefault(); submit();
                  }
                }} />
              <button type="submit" aria-label="发送" disabled={unavailable || !draft.trim()}><ArrowUp /></button>
            </form>}
          <small>{status === "running" ? "正在执行，请勿重复提交。" : waiting ? "仅在确认后执行，关闭对话会保留待确认的操作。"
            : !linked ? "对话保存在当前账号。"
            : personal ? memory.query.data?.enabled === false ? "记忆已暂停。发送今日概览、近期对话和按需查询的记录。"
              : "记住习惯和偏好。向模型发送相关记忆、今日概览、近期对话和按需查询的记录。"
            : "普通聊天只发送本次问题和最近 8 轮普通对话。"}</small>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

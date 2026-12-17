"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { BookHeart, History, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/fetcher";
import { MEMORY_LENGTH, MEMORY_LIMIT, sameMemory, type Memory } from "@/lib/cat-memory";
import { memoryPath, useCatMemory } from "@/hooks/use-cat-memory";
import styles from "./ai-settings.module.css";

export function MemoryPanel({ userId }: { userId?: string }) {
  const { query, change } = useCatMemory(userId);
  const [draft, setDraft] = useState<(Memory & { revision: number })>();
  const history = useMutation({ mutationFn: () => api<string[]>(memoryPath + "?history=1", { cache: "no-store" }) });
  const state = query.data;
  if (!state) return <section className={styles.memory}>{query.isError
    ? <button onClick={() => void query.refetch()}>记忆读取失败，点击重试</button> : "正在读取记忆…"}</section>;
  const { entries, enabled } = state;
  const busy = change.isPending || history.isPending;
  const candidates = history.data?.filter(text => !entries.some(e => sameMemory(e.text, text)));
  function edit(text = "", id = "") {
    change.reset();
    setDraft({ text, id, revision: query.data!.revision });
  }
  return <section className={styles.memory} aria-label="猫猫长期记忆">
    <header>
      <strong><BookHeart size={18} />长期记忆 <span>{entries.length} / {MEMORY_LIMIT}</span></strong>
      <button role="switch" aria-checked={enabled} aria-label="长期记忆" disabled={busy} onClick={() => {
        history.reset(); setDraft(undefined); change.mutate({ action: "toggle", enabled: !enabled });
      }}>{enabled ? "已开启" : "已暂停"}<i /></button>
    </header>
    <p>{enabled ? "猫猫会记住你在个性化聊天中明确表达的习惯和偏好。新对话会把相关记忆发给当前模型。"
      : "猫猫已暂停自动记录和引用。保存的内容会保留，重新开启后可继续使用。"}</p>
    <p>删除对话会保留记忆，删除记忆也会保留原对话。普通聊天不使用长期记忆。</p>
    {entries.length > 0 && <ul>
      {entries.map(entry => <li key={entry.id}>
        <span>{entry.text}</span>
        <button aria-label={"编辑记忆 " + entry.text} disabled={busy} onClick={() => edit(entry.text, entry.id)}><Pencil size={15} /></button>
        <button aria-label={"删除记忆 " + entry.text} disabled={busy} onClick={() => {
          if (window.confirm("让猫猫忘记「" + entry.text + "」？")) {
            setDraft(undefined); change.mutate({ action: "remove", id: entry.id });
          }
        }}><Trash2 size={15} /></button>
      </li>)}
    </ul>}
    {draft ? <form onSubmit={event => {
      event.preventDefault();
      if (busy || !draft.text.trim() || draft.revision !== state.revision) return;
      change.mutate({ action: "save", id: draft.id || undefined, text: draft.text }, { onSuccess: () => setDraft(undefined) });
    }}>
      <input aria-label="记忆内容" autoFocus maxLength={MEMORY_LENGTH} value={draft.text}
        placeholder="例如，我喜欢上午写作，每次专注 25 分钟" onChange={event => setDraft({ ...draft, text: event.target.value })} />
      <button type="button" disabled={busy} onClick={() => { setDraft(undefined); change.reset(); }}>取消</button>
      <button className={styles.save} disabled={busy || !draft.text.trim() || draft.revision !== state.revision}>保存记忆</button>
    </form> : <div className={styles.actions}>
      <button disabled={busy || entries.length >= MEMORY_LIMIT} onClick={() => edit()}><Plus size={15} />添加记忆</button>
      {enabled && <button disabled={busy} onClick={() => history.data ? history.reset() : history.mutate()}>
        <History size={15} />{history.data ? "收起候选" : history.isPending ? "整理中…" : "从旧对话挑选"}</button>}
      {!!entries.length && <button disabled={busy} onClick={() => {
        if (window.confirm("清空全部长期记忆？原聊天记录将保留，此操作无法撤销。")) {
          history.reset(); change.mutate({ action: "clear" });
        }
      }}>清空记忆</button>}
    </div>}
    {enabled && candidates && !draft && <>
      <p>{candidates.length ? "从最近 20 段对话中找到以下候选。选中并保存后才会加入记忆。" : "最近 20 段对话中没有找到新的习惯或偏好。"}</p>
      <ul>{candidates.map(text => <li key={text}>
        <span>{text}</span><button disabled={busy || entries.length >= MEMORY_LIMIT} aria-label={"选择 " + text} onClick={() => edit(text)}><Plus size={16} /></button>
      </li>)}</ul>
    </>}
    {draft && draft.revision !== state.revision && <p role="alert">记忆已更新，请取消后重新编辑。</p>}
    {(change.error || history.error) && <p role="alert">{(change.error ?? history.error)?.message}</p>}
  </section>;
}

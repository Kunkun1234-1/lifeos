"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plug, Check, ShieldCheck } from "lucide-react";
import { useAiSettings } from "@/hooks/use-ai-settings";
import { api } from "@/lib/fetcher";
import type { AiSettings } from "@/lib/ai-types";
import { MemoryPanel } from "./cat-memory";
import styles from "./ai-settings.module.css";

export function AiSettingsPanel() {
  const { query, key, userId } = useAiSettings();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<{ endpoint: string; model: string; key: string }>();
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const data = query.data;
  if (!data) return <div className={styles.panel}>{query.isError
    ? <button onClick={() => void query.refetch()}>加载失败，点击重试</button>
    : "正在读取 AI 设置…"}</div>;

  const first = data.endpoints[0];
  const server = !!data.serverModel && !data.endpoint && !draft;
  const saved = data.endpoints.find(p => p.url === data.endpoint);
  const form = draft ?? {
    endpoint: server ? "" : (saved ?? first).url,
    model: server || saved ? data.model : first.model, key: "",
  };
  const reuse = data.hasKey && form.endpoint === data.endpoint;
  const canSubmit = !!form.model.trim() && (reuse || !!form.key.trim() || server);

  function edit(values: Partial<typeof form>) {
    setDraft({ ...form, ...values });
    setError("");
    setNotice("");
  }

  async function action(method: "PUT" | "POST" | "PATCH" | "DELETE") {
    if (busy || !data || !userId) return;
    if (method === "DELETE" && !window.confirm(data.serverModel
      ? "移除个人密钥并恢复服务器默认连接？" : "移除个人密钥？已保存的对话会保留。")) return;
    setBusy(method);
    setNotice("");
    setError("");
    try {
      const json = method === "DELETE" ? undefined : method === "PATCH" ? { enabled: !data.enabled }
        : server ? { server: true } : form;
      const result = await api<AiSettings | { ok: true }>("/api/ai/settings", { method, json });
      if ("ok" in result) {
        setNotice(draft ? "连接正常。保存后应用到所有 AI 功能。" : "连接正常。");
      } else {
        setDraft(undefined);
        cache.setQueryData(key, result);
        void cache.invalidateQueries({ queryKey: ["energy"] });
        setNotice(method === "DELETE" ? "已移除个人密钥。" : result.enabled ? "已保存模型设置。" : "AI 已停用，本地精力排序仍可用。");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请稍后重试。");
    } finally {
      setBusy("");
    }
  }

  return <div className={styles.panel}>
    <header><strong><Plug size={18} />模型连接</strong>
      <span data-on={data.configured}>{!data.enabled ? "已停用" : data.configured ? "已配置" : "待配置"}</span>
    </header>
    <p>猫猫问答、任务推荐、精力分析、日程与复盘共用这套设置。</p>
    <fieldset disabled={!!busy}>
      <label>服务商
        <select value={form.endpoint} onChange={event => {
          const endpoint = event.target.value;
          if (!endpoint) { setDraft(undefined); setNotice(""); setError(""); return; }
          edit({ endpoint, key: "", model: endpoint === data.endpoint ? data.model
            : data.endpoints.find(p => p.url === endpoint)?.model ?? "" });
        }}>
          {data.serverModel && !data.endpoint && <option value="">服务器默认</option>}
          {data.endpoints.map(p => <option key={p.url} value={p.url}>{p.label}</option>)}
        </select>
      </label>
      <label>模型名称
        <input autoComplete="off" spellCheck={false} maxLength={128} readOnly={server} placeholder="输入模型 ID"
          value={form.model} onChange={e => edit({ model: e.target.value })} />
      </label>
      {!server && <label className={styles.key}>API 密钥
        <input type="password" autoComplete="new-password" maxLength={1024}
          placeholder={reuse ? "已加密保存，留空沿用" : "粘贴服务商提供的密钥"}
          value={form.key} onChange={e => edit({ key: e.target.value })} />
      </label>}
    </fieldset>
    <p className={styles.privacy}><ShieldCheck size={16} />密钥仅在服务端加密保存。启用后，相关内容会发送给所选服务商，自动分析也可能产生费用。</p>
    <div className={styles.actions}>
      <button disabled={!!busy || !canSubmit} onClick={() => void action("POST")}>{busy === "POST" ? "测试中…" : "测试连接"}</button>
      {!server && <button className={styles.save} disabled={!!busy || !canSubmit} onClick={() => void action("PUT")}>
        <Check size={16} />{busy === "PUT" ? "保存中…" : "保存并启用"}
      </button>}
      {(data.hasKey || data.serverModel) && !draft &&
        <button disabled={!!busy} onClick={() => void action("PATCH")}>{data.enabled ? "停用 AI" : "启用 AI"}</button>}
      {data.endpoint && <button disabled={!!busy} onClick={() => void action("DELETE")}>移除密钥</button>}
    </div>
    {error ? <p role="alert">{error}</p> : notice && <p role="status">{notice}</p>}
    <MemoryPanel userId={userId} />
  </div>;
}

"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plug, Check, ShieldCheck, WandSparkles, Brain, Zap } from "lucide-react";
import { useAiSettings } from "@/hooks/use-ai-settings";
import { api } from "@/lib/fetcher";
import type { AiRun, AiSettings, ThinkingMode } from "@/lib/ai-types";
import { modelChoices, providerFor, runLabel } from "@/lib/ai-models";
import { MemoryPanel } from "./cat-memory";
import styles from "./ai-settings.module.css";

const modes = [
  { id: "auto", name: "自动思考", icon: WandSparkles, hint: "日常问答快速回复，复杂规划、复盘和跨模块分析会深入思考。" },
  { id: "deep", name: "深度思考", icon: Brain, hint: "每次调用模型都深入思考，等待时间更长，也可能增加费用。" },
  { id: "fast", name: "快速回答", icon: Zap, hint: "每次调用模型都优先快速回复，适合日常问答和简单操作。" },
] as const;

export function AiSettingsPanel() {
  const { query, key, userId } = useAiSettings();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<{ endpoint: string; model: string; key: string; thinkingMode: ThinkingMode; custom: boolean }>();
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [tested, setTested] = useState<"ok" | "failed" | "">("");
  const data = query.data;
  if (!data) return <div className={styles.panel}>{query.isError
    ? <button onClick={() => void query.refetch()}>加载失败，点击重试</button>
    : "正在读取 AI 设置…"}</div>;

  const first = data.endpoints[0];
  const useDefault = !!data.serverModel && !data.endpoint;
  const saved = data.endpoints.find(p => p.url === data.endpoint);
  const form = draft ?? {
    endpoint: useDefault ? "" : (saved ?? first).url,
    model: useDefault || saved ? data.model : first.model, key: "",
    thinkingMode: data.thinkingMode ?? "auto", custom: false,
  };
  const server = !form.endpoint;
  const provider = server ? data.serverProvider ?? "other" : providerFor(form.endpoint);
  const choices = modelChoices[provider];
  const current = choices.find(m => m.id === form.model.trim());
  const custom = !server && (form.custom || !current);
  const mode = !current || (!current.thinking && form.thinkingMode === "deep") ? "auto" : form.thinkingMode;
  const reuse = data.hasKey && form.endpoint === data.endpoint;
  const canSubmit = !!form.model.trim() && (reuse || !!form.key.trim() || server);

  function edit(values: Partial<typeof form>) {
    setDraft({ ...form, ...values });
    setTested("");
    setError("");
    setNotice("");
  }

  async function action(method: "PUT" | "POST" | "PATCH" | "DELETE") {
    if (busy || !data || !userId) return;
    if (method === "DELETE" && !window.confirm(data.serverModel
      ? "移除个人密钥并恢复服务器默认连接？" : "移除个人密钥？已保存的对话会保留。")) return;
    setBusy(method);
    setTested("");
    setNotice("");
    setError("");
    try {
      const json = method === "DELETE" ? undefined : method === "PATCH" ? { enabled: !data.enabled }
        : server ? { server: true, thinkingMode: mode }
        : { endpoint: form.endpoint, model: form.model.trim(), key: form.key, thinkingMode: mode };
      const result = await api<AiSettings | { ok: true; aiRun?: AiRun }>("/api/ai/settings", { method, json });
      if ("ok" in result) {
        setTested("ok");
        setNotice("连接与结构化问答正常" + (result.aiRun ? " · " + runLabel(result.aiRun) : "") + (draft ? "。保存后生效。" : "。"));
      } else {
        setDraft(undefined);
        cache.setQueryData(key, result);
        void cache.invalidateQueries({ queryKey: ["energy"] });
        setNotice(method === "DELETE" ? "已移除个人密钥。" : result.enabled ? "已保存模型设置。" : "模型已停用。猫猫仍可查笔记、建任务，精力排序也可继续使用。");
      }
    } catch (e) {
      if (method === "POST") setTested("failed");
      setError(e instanceof Error ? e.message : "操作失败，请稍后重试。");
    } finally {
      setBusy("");
    }
  }

  return <div className={styles.panel}>
    <header><strong><Plug size={18} />模型连接</strong>
      <span data-on={tested === "ok"}>{busy === "POST" ? "测试中" : tested === "failed" ? "测试失败"
        : tested === "ok" ? "测试通过" : draft ? "待保存" : !data.enabled ? "已停用"
        : data.configured ? (server ? "服务器默认 · 未测试" : "个人连接 · 已保存") : "待配置"}</span>
    </header>
    <p>猫猫问答、任务推荐、精力分析、日程与复盘共用这套设置。</p>
    <fieldset disabled={!!busy}>
      <label>服务商
        <select value={form.endpoint} onChange={event => {
          const endpoint = event.target.value;
          if (!endpoint) { setDraft(undefined); setTested(""); setNotice(""); setError(""); return; }
          edit({ endpoint, key: "", custom: false, thinkingMode: mode, model: endpoint === data.endpoint ? data.model
            : data.endpoints.find(p => p.url === endpoint)?.model ?? "" });
        }}>
          {data.serverModel && !data.endpoint && <option value="">服务器默认</option>}
          {data.endpoints.map(p => <option key={p.url} value={p.url}>{p.label}</option>)}
        </select>
      </label>
      <label>模型
        <select disabled={server} value={custom ? "" : form.model} onChange={event => {
          const model = event.target.value;
          edit({ model, custom: !model, thinkingMode: choices.find(m => m.id === model)?.thinking ? mode : "auto" });
        }}>
          {server && !current && <option value={form.model}>{form.model}</option>}
          {choices.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          {!server && <option value="">自定义模型 ID</option>}
        </select>
      </label>
      {custom && <label className={styles.key}>自定义模型 ID
        <input autoComplete="off" spellCheck={false} maxLength={128} placeholder="输入服务商提供的模型 ID"
          value={form.model} onChange={e => edit({ model: e.target.value })} />
      </label>}
      <div className={styles.key}>
        <div className={styles.modeTitle} id="ai-thinking-label">思考模式</div>
        <div className={styles.modes} role="radiogroup" aria-labelledby="ai-thinking-label" aria-describedby="ai-thinking-help">
          {modes.map(({ id, name, icon: Icon }) => <label key={id}>
            <input type="radio" name="thinkingMode" value={id} checked={mode === id}
              disabled={id !== "auto" && (!current || (id === "deep" && !current.thinking))}
              onChange={() => edit({ thinkingMode: id })} />
            <span><Icon size={16} aria-hidden="true" />{name}</span>
          </label>)}
        </div>
        <p id="ai-thinking-help">{!current ? "此模型使用服务商默认推理设置。" : !current.thinking
          ? "该模型仅支持快速回答。需要深度思考时，请切换模型。" : modes.find(m => m.id === mode)?.hint}</p>
        {server && <p>服务器默认模型由管理员指定。切换到个人服务商后可自行选模型。</p>}
      </div>
      {!server && <label className={styles.key}>API 密钥
        <input type="password" autoComplete="new-password" maxLength={1024}
          placeholder={reuse ? "已加密保存，留空沿用" : "粘贴服务商提供的密钥"}
          value={form.key} onChange={e => edit({ key: e.target.value })} />
      </label>}
    </fieldset>
    <p className={styles.privacy}><ShieldCheck size={16} />密钥仅在服务端加密保存。启用后，相关内容会发送给所选服务商，自动分析也可能产生费用。</p>
    <div className={styles.actions}>
      <button disabled={!!busy || !canSubmit} onClick={() => void action("POST")}>{busy === "POST" ? "测试中…" : "测试连接"}</button>
      {(!server || !!draft) && <button className={styles.save} disabled={!!busy || !canSubmit} onClick={() => void action("PUT")}>
        <Check size={16} />{busy === "PUT" ? "保存中…" : "保存并启用"}
      </button>}
      {draft && <button disabled={!!busy} onClick={() => { setDraft(undefined); setTested(""); setNotice(""); setError(""); }}>取消更改</button>}
      {(data.hasKey || data.serverModel) && !draft &&
        <button disabled={!!busy} onClick={() => void action("PATCH")}>{data.enabled ? "停用 AI" : "启用 AI"}</button>}
      {data.endpoint && <button disabled={!!busy} onClick={() => void action("DELETE")}>移除密钥</button>}
    </div>
    {error ? <p role="alert">{error}</p> : notice && <p role="status">{notice}</p>}
    {tested === "failed" && server && <p>仍可在猫猫问答里查笔记、创建任务和安排日程。可在上方选择个人服务商，或在桌面端的猫猫问答里选择「用桌宠模型」。</p>}
    <MemoryPanel userId={userId} />
  </div>;
}

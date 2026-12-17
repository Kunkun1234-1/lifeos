"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ChevronDown } from "lucide-react";
import type { EnergyReport } from "@/lib/energy-insights";
import type { Feedback } from "@lifeos/contracts/energy";
import { overall } from "@lifeos/domain/energy";
import { api } from "@/lib/fetcher";
import { signed } from "./plan";
import { sendFeedback } from "./provider";
import styles from "./energy.module.css";

const dims = ["overall", "mind", "body", "drive"] as const;
const colors = ["var(--accent-strong)", "#456c9b", "#976616", "#a25041"];
const labels = ["综合", "思维", "身体", "动力"];
const names: Record<string, string> = { STR: "健康", INT: "学习", CHA: "关系", WIS: "心智", CRE: "创造", GOLD: "财富" };
type Result = EnergyReport & { summary: string | null; aiEnabled: boolean };

function Chart({ report, day }: { report: Result; day: boolean }) {
  const series = day ? [
    { name: "节律预测", values: report.curve.map(p => overall(p.predicted)), dashed: true, color: "#96691e" },
    { name: "校准后推演", values: report.curve.map(p => p.actual ? overall(p.actual) : null), dashed: false, color: colors[0] },
  ] : dims.map((k, i) => ({ name: labels[i], values: report.daily.map(p => p.avg?.[k] ?? null), dashed: false, color: colors[i] }));
  const x = (i: number) => 34 + i * 630 / Math.max(1, series[0].values.length - 1);
  const y = (n: number) => 166 - n * 1.48;
  return <>
    <div className={styles.head}><strong>{day ? "日内精力轨迹" : "每日均值"}</strong>
      <div>{series.map(s => <span key={s.name} style={{ color: s.color }}>　{s.dashed ? "┄" : "━"} {s.name}</span>)}</div>
    </div>
    <svg viewBox="0 0 692 200" role="img" aria-label={day ? "预测与实际精力曲线" : "三维精力趋势"} className={styles.chart}>
      {[0, 25, 50, 75, 100].map(n => <g key={n}>
        <text x={2} y={y(n)+4}>{n}</text><line x1={34} x2={664} y1={y(n)} y2={y(n)} stroke="var(--border)" />
      </g>)}
      {series.map(s => <g key={s.name} fill={s.color}>
        <path stroke={s.color} strokeWidth={s.dashed ? 2 : 2.6} fill="none" strokeDasharray={s.dashed ? "6 5" : undefined}
          d={s.values.map((v, i, list) => v === null ? "" : (list[i-1] == null ? "M" : "L") + x(i) + "," + y(v)).join(" ")} />
        {!day && s.values.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r={3}><title>{report.daily[i].date} · {s.name} {v}</title></circle>)}
      </g>)}
      {day && report.events.map((e,i) => {
        const [h,m] = e.time.split(":").map(Number);
        return h >= 6 && <circle key={i} cx={x((h-6)*2+m/30)} cy={y(e.value)} r={4.5} fill="var(--accent-strong)" stroke="#fff">
          <title>{e.time} · {e.title} {e.value}</title></circle>;
      })}
      {day ? [6,9,12,15,18,21,24].map(h => <text key={h} x={x((h-6)*2)} y={187} textAnchor="middle">{h}:00</text>) :
        report.daily.map((r,i) => <g key={r.date}>
          {i % Math.ceil(report.daily.length / 8) === 0 && <text x={x(i)} y={187} textAnchor="middle">{r.date.slice(5)}</text>}
          {r.sleep && <circle cx={x(i)} cy={7} r={4} fill={r.sleep === "great" ? "#398f60" : r.sleep === "poor" ? "#c95c3c" : "#c89b2b"}><title>昨晚睡眠 · {r.sleep === "great" ? "很好" : r.sleep === "poor" ? "欠佳" : "一般"}</title></circle>}
        </g>)}
    </svg>
    {day ? <small>圆点为校准与结算记录，实线为记录间的节律推演。{report.events.slice(-3).map(e => e.time + " " + e.title).join(" · ")}</small> :
      <small>顶部圆点为睡眠记录，绿、金、红分别代表很好、一般和欠佳。缺少记录的日期留空。</small>}
  </>;
}

function details(data: Result) {
  const hours = data.heat.flatMap((n,h) => n == null || h < 6 ? [] : [{ n,h }]).sort((a,b) => b.n-a.n);
  const high = hours[0]?.h, low = hours.at(-1)?.h;
  const peak = hours.length > 1 && hours[0].n !== hours.at(-1)?.n
    ? `思维高点在 ${high}:00，低点在 ${low}:00。${high >= 10 && high < 12 ? "与理想早间专注窗口吻合。" : "可将 10–12 点的高耗任务移到个人高点试试。"}`
    : "记录更多时段后，即可比较个人高低点。";
  const sorted = [...data.tasks].sort((a,b) => b.change - a.change);
  const list = (rows: typeof sorted) => rows.filter((t,i) => rows.findIndex(r => r.title === t.title) === i).slice(0,3).map(t => t.title + " " + signed(t.change)).join("、") || "暂无";
  return { peak, gain: list(sorted.filter(t => t.change > 0)), loss: list(sorted.reverse().filter(t => t.change < 0)) };
}

export function EnergyInsights({ kind, date, insert }: { kind: string; date?: string; insert: (summary: string) => void }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const key = ["energy", "report", kind, date];
  const url = "/api/energy/report?kind=" + kind + (date ? "&date=" + date : "");
  const { data, isError } = useQuery({ queryKey: key, queryFn: () => api<Result>(url), enabled: open });
  const summary = useMutation({ mutationFn: () => api<Result>(url, { method: "POST" }), onSuccess: value => qc.setQueryData(key, value) });
  const feedback = useMutation({
    mutationFn: ({ t, f }: { t: Result["tasks"][number]; f: Feedback }) =>
      sendFeedback({ logId: t.logId, taskId: t.id, title: t.title, core: true, redLine: false }, f),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["energy"] }),
  });
  const daily = kind === "daily";
  const info = data && details(data);
  return <section className={styles.report}>
    <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
      <Activity size={18} />个人精力洞察报告<ChevronDown size={16} /></button>
    {open && (!data || !info ? <p>{isError ? "读取报告失败，请重新打开" : "读取中…"}</p> :
      <div className={styles.insights}>
        <div className={styles.head}><small>{data.start} {daily ? "" : " — " + data.day} · {data.count} 条记录</small>
          <button type="button" disabled={!data.count} onClick={() => insert([
            "### 精力回顾 · " + data.day,
            dims.map((k,i) => labels[i] + " " + data.avg[k]).join(" · "),
            info.peak, "充能活动　" + info.gain, "高耗活动　" + info.loss, data.summary,
          ].filter(Boolean).join("\n\n"))}>插入反思正文 ↗</button></div>
        <div className={styles.metrics}>{dims.map((k,i) => <div key={k}>{labels[i]}均值
          <b style={{ color: colors[i] }}>{data.count ? data.avg[k] : "—"}</b>
          {daily && data.yesterday && !!data.count && <small>较昨日 {signed(data.avg[k] - data.yesterday[k])}</small>}</div>)}</div>
        <Chart report={data} day={daily} />
        {daily && data.tasks.filter(t => t.core).map(t => <div key={t.logId} className={styles.controls}>
          <span>{t.title} · 思维 {signed(t.mind)}　身体 {signed(t.body)}　动力 {signed(t.drive)}</span>
          {t.feedback ? <small>{t.feedback === "great" ? "顺手" : t.feedback === "tired" ? "吃力" : "符合预期"}</small> :
            (["great","tired"] as const).map(f => <button key={f} disabled={feedback.isPending} onClick={() => feedback.mutate({ t,f })}>{f === "great" ? "更轻松" : "更耗神"}</button>)}
        </div>)}
        {feedback.isError && <small>反馈未保存，请重新打开报告</small>}
        {!daily && <>
          <strong>近 30 天 · 个人生物钟</strong>
          <div className={styles.heat}>{data.heat.map((n,h) => <div key={h} title={h + ":00 · " + (n ?? "暂无记录")}>
            <i style={{ background: n === null ? "#e9ebe2" : `hsl(${n * 1.4} 38% ${83 - n * 0.38}%)` }} />{h % 3 ? "" : h}</div>)}</div>
          <p>{info.peak}</p>
          <strong>领域能量账单</strong>
          <table><thead><tr><th>领域</th><th>分钟</th><th>每小时净值</th><th>动力</th><th>下月能耗系数</th></tr></thead>
            <tbody>{data.ledger.map(a => <tr key={a.key}><td>{names[a.key] ?? a.name}</td><td>{a.minutes}</td>
              <td>{a.perHour == null ? "—" : signed(a.perHour)}</td><td>{signed(a.drive)}</td><td>×{a.factor.toFixed(2)}</td></tr>)}</tbody></table>
          <small>按预估时长折算，能耗系数根据体感反馈调整，手动画像不参与。</small>
          <p>充能前三　{info.gain}</p><p>高耗前三　{info.loss}</p>
        </>}
        {data.summary ? <p>{data.summary}</p> : <div className={styles.controls}>
          <button disabled={summary.isPending || !data.count || !data.aiEnabled} onClick={() => summary.mutate()}>{summary.isPending ? "正在复盘…" : "AI 精力短评"}</button>
          <small>{!data.aiEnabled ? "AI 未启用" : summary.isError || summary.isSuccess ? "暂未生成，稍后可重试" : "根据本期记录生成"}</small>
        </div>}
      </div>)}
  </section>;
}

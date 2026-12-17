import type { Calibration, Candidate, Energy, EnergyProfile, Feedback } from "@lifeos/contracts/energy";

export const dimensions = ["mind", "body", "drive"] as const;
export const anchors = [20, 40, 60, 80, 95] as const;
export const level = (n: number) => n < 30 ? 1 : n < 50 ? 2 : n < 70 ? 3 : n < 85 ? 4 : 5;
export const overall = (e: Energy) => Math.round((4 * e.mind + 3 * e.body + 3 * e.drive) / 10);
const clamp = (v: number) => Math.min(100, Math.max(0, v));
export const needsRecovery = (e: Energy) => overall(e) < 35 || dimensions.filter(k => e[k] < 30).length >= 2;
export const significant = (a: Energy, b: Energy) =>
  dimensions.some(k => level(a[k]) !== level(b[k]) && Math.abs(a[k] - b[k]) >= 15);

export function calibrate(e: Energy, input: Calibration): Energy {
  const shift = input.sleepQuality === "great" ? 12 : input.sleepQuality === "poor" ? -15 : 0;
  return {
    mind: input.mind ?? clamp(e.mind + shift),
    body: input.body ?? clamp(e.body + shift),
    drive: input.drive ?? clamp(e.drive + shift),
  };
}

type Cost = Pick<EnergyProfile, "mindDelta" | "bodyDelta" | "driveDelta" | "estimatedMinutes">;
export const isCore = (t: Cost) =>
  t.estimatedMinutes > 15 || Math.abs(t.mindDelta) > 10 || Math.abs(t.bodyDelta) > 10;

export function settle(e: Energy, task: Cost, feedback: Feedback = "normal"): Energy {
  const factor = feedback === "great" ? 0.7 : feedback === "tired" ? 1.4 : 1;
  const adjust = (v: number) => v < 0 ? -Math.round(-v * factor) : v;
  return {
    mind: clamp(e.mind + adjust(task.mindDelta)),
    body: clamp(e.body + adjust(task.bodyDelta)),
    drive: clamp(e.drive + task.driveDelta + (feedback === "great" ? 12 : feedback === "tired" ? -12 : 0)),
  };
}

export const presets = {
  light: { energyCategory: "mechanical", estimatedMinutes: 15, mindDelta: -5, bodyDelta: -3, driveDelta: 8 },
  medium: { energyCategory: "execution", estimatedMinutes: 30, mindDelta: -15, bodyDelta: -5, driveDelta: 0 },
  heavy: { energyCategory: "deep_focus", estimatedMinutes: 60, mindDelta: -25, bodyDelta: -5, driveDelta: 5 },
  recharge: { energyCategory: "recovery", estimatedMinutes: 20, mindDelta: 18, bodyDelta: 15, driveDelta: 8 },
  physical: { energyCategory: "physical", estimatedMinutes: 45, mindDelta: 10, bodyDelta: -20, driveDelta: 15 },
  social: { energyCategory: "social", estimatedMinutes: 30, mindDelta: -10, bodyDelta: -5, driveDelta: -5 },
} satisfies Record<string, EnergyProfile>;

export function initialProfile(title: string, area?: string) {
  if (/冥想|午休|小憩|休息/.test(title)) return presets.recharge;
  if (/健身|跑步|游泳|锻炼/.test(title)) return presets.physical;
  if (/整理|取快递|打卡|缴费/.test(title)) return presets.light;
  if (/撰写|架构|编程|设计|学习/.test(title)) return presets.heavy;
  if (area === "STR") return presets.physical;
  if (area === "INT" || area === "CRE") return presets.heavy;
  if (area === "CHA") return presets.social;
  return presets.medium;
}

export function rankEnergy(e: Energy, tasks: Candidate[], now = Date.now()) {
  const recover = needsRecovery(e);
  const peak = e.mind >= 70 && e.drive >= 60;
  const stuck = e.mind >= 65 && e.drive < 45;
  const physical = e.mind < 45 && e.body >= 60;
  const ranked = [];
  for (const t of tasks) {
    if (t.status !== "TODO" && t.status !== "IN_PROGRESS") continue;
    const quick = t.estimatedMinutes <= 25 && t.driveDelta >= 0;
    const heavy = t.mindDelta <= -20 || t.bodyDelta <= -20 || t.estimatedMinutes > 60;
    const strained = e.mind + t.mindDelta < 20 || e.body + t.bodyDelta < 20 || e.drive + t.driveDelta < 15;
    let fit = 65;
    let reason = quick ? "用一个小任务找回节奏" :
      t.energyCategory === "physical" ? "动一动，换个节奏恢复专注" :
      t.energyCategory === "social" ? "留出一段不被打断的时间集中沟通" :
      t.status === "IN_PROGRESS" ? "接着上次的进度，减少切换成本" :
      `预计 ${t.estimatedMinutes} 分钟，按当前状态可以推进`;
    if (t.energyCategory === "recovery") {
      fit = recover || overall(e) < 50 ? 100 : 35;
      reason = "先缓一缓，给下一轮专注留些余力";
    } else if (peak) {
      fit = t.energyCategory === "deep_focus" ? 100 : quick ? 35 : 55;
      if (fit === 100) reason = `趁思路清晰，留出 ${t.estimatedMinutes} 分钟深入专注`;
    } else if (stuck) {
      fit = quick ? 100 : t.estimatedMinutes > 60 ? 10 : 45;
      if (quick) reason = `用 ${t.estimatedMinutes} 分钟完成一小步，找回动力`;
    } else if (physical) {
      fit = ["physical", "mechanical"].includes(t.energyCategory) ? 100 : 30;
      if (fit === 100) reason = "体力有余，换个节奏让大脑休息";
    }
    const priority = t.priority === 1 ? 100 : t.priority === 2 ? 60 : 30;
    const strategic = clamp(priority * 0.7 + (t.strategic ? 20 : 0) + Math.min(t.xpReward / 5, 10));
    const hours = t.dueAt == null ? Infinity : (t.dueAt - now) / 3600000;
    const urgent = t.dueToday || hours <= 0;
    const urgency = urgent ? 100 : 100 * Math.exp(-hours / 48);
    const momentum = quick && !peak ? 100 : t.status === "IN_PROGRESS" ? 80 : clamp(40 + t.driveDelta * 2);
    const penalty = (recover && heavy ? 70 : 0) + (strained && t.energyCategory !== "recovery" ? 25 : 0);
    if (urgent) reason = penalty ? "临近或已过截止时间，先拆出 15 分钟的小步骤" : hours <= 0 ? "已到截止时间，优先处理" : "今天到期，趁现在推进";
    else if (penalty) reason = "当前余力有限，先拆出 15 分钟的小步骤";
    else if (fit === 65 && t.strategic) reason = "推进活跃项目，离里程碑更近一步";
    const score = 0.38 * fit + 0.30 * strategic + 0.22 * urgency + 0.10 * momentum - penalty;
    ranked.push({ id: t.id, reason, score, task: t, penalty });
  }
  return ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

// Linear interpolation between the ideal day's landmarks, in local clock minutes.
const landmarks = [
  [240, 60, 65, 55], [360, 68, 72, 65], [570, 90, 82, 83], [720, 82, 74, 75],
  [780, 58, 60, 53], [870, 79, 74, 76], [990, 75, 70, 70], [1200, 59, 58, 60],
  [1440, 30, 39, 35], [1680, 26, 30, 30],
];
export function baseline(minute: number, sleep?: string | null, offsets?: Record<number, Energy>): Energy {
  const time = minute < 240 ? minute + 1440 : minute;
  const i = Math.max(1, landmarks.findIndex(row => row[0] >= time));
  const a = landmarks[i - 1], b = landmarks[i];
  const fraction = (time - a[0]) / (b[0] - a[0]);
  const shift = sleep === "great" ? 12 : sleep === "poor" ? -15 : 0;
  const decay = sleep === "great" ? 0.85 : sleep === "poor" ? 1.25 : 1;
  const adjustment = offsets?.[Math.floor(minute / 60)];
  function value(k: keyof Energy, index: number) {
    const raw = a[index] + (b[index] - a[index]) * fraction;
    const loss = time > 870 ? Math.max(0, landmarks[5][index] - raw) : 0;
    return clamp(Math.round(raw + shift + loss * (1 - decay) + (adjustment?.[k] ?? 0)));
  }
  return { mind: value("mind", 1), body: value("body", 2), drive: value("drive", 3) };
}

export function project(anchor: Energy, from: Energy, to: Energy): Energy {
  return {
    mind: clamp(anchor.mind + to.mind - from.mind),
    body: clamp(anchor.body + to.body - from.body),
    drive: clamp(anchor.drive + to.drive - from.drive),
  };
}

export function adjustCost<T extends Cost>(task: T, factor = 1): T {
  const scale = (n: number) => n < 0 ? Math.max(-40, Math.round(n * factor)) : n;
  return { ...task, mindDelta: scale(task.mindDelta), bodyDelta: scale(task.bodyDelta) };
}

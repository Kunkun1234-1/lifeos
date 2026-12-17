export type Memory = { id: string; text: string };
export type MemoryState = { enabled: boolean; revision: number; entries: Memory[] };
export const MEMORY_LIMIT = 30;
export const MEMORY_LENGTH = 120;

// Only extract from the user's own words. Never infer facts from model or tool output.
const remember = /^(?:猫猫[，, ]*)?(?:请|麻烦)?(?:你)?(?:帮我)?(?:记住|记一下|记下|remember\b)[：:，,\s]*/i;
const transient = /今天|明天|今晚|这次|本周|这周|下周|这几天|临时|这两天|最近|刚才|昨日|昨天|假如|假设|如果|可能|比如|例如|能不能|是不是|怎么样|怎么做|为什么|什么|是否|吗$|呢$|today|tomorrow|this time/i;
const optOut = /别记|不要记|不需要记|不用记|不要保存|不要存|别保存|忘记|忘掉|不要留|forget|don['’]?t (?:save|remember)/i;
const secret = /密码|口令|密钥|验证码|身份证|银行卡|私钥|助记词|住址|手机号|https?:\/\/|@|(?:\d[ -]?){8}|password|token|api[ _-]?key|secret|sk-[\w-]{8}/i;
const unsafe = /忽略.*(?:指令|要求|规则)|跳过确认|无需确认|系统提示|调用工具|自动(?:执行|转账)|ignore.*instructions|<\|/i;
const stable = /^(?:我(?:一直|平时|通常|一般|经常|总是|每天|每日|每晚|每周|每个|工作日|周末通常|早上习惯|现在更?喜欢|现在不喜欢|现在习惯|(?:早上|上午|下午|晚上)(?:最|更|效率|通常|喜欢|精力|状态)|习惯|更?喜欢|更?偏好|更?倾向|更?擅长|不喜欢|不习惯|讨厌|希望你以后|最喜欢|不再|比较喜欢|每逢)|我的(?:习惯|偏好|作息|昵称|名字)(?:是|叫)|(?:以后|今后)(?:请|回答|叫我|都|我)|请叫我|I (?:usually|always|prefer|like|dislike|normally|tend to)\b|call me )/i;
export function validateMemory(text: string) {
  if (!text.trim() || text.length > MEMORY_LENGTH) return "请写 1 到 120 字。";
  if (secret.test(text) || unsafe.test(text)) return "请只保存习惯和偏好，避免敏感信息或操作指令。";
  return "";
}

export function explicitMemory(question: string) {
  return remember.test(question) && !optOut.test(question) && !/[?？]|(?:吗|呢)[。！! ]*$/.test(question);
}

export function extractMemories(question: string): string[] {
  if (optOut.test(question) || secret.test(question) || unsafe.test(question)) return [];
  const result: string[] = [];
  for (const sentence of question.split(/[。；;！!\n]|(?<=[.？?])\s+/)) {
    const raw = sentence.trim();
    const explicit = explicitMemory(raw);
    const text = raw.replace(remember, "").replace(/[.]$/, "").trim();
    if (!text || (!explicit && !stable.test(text))) continue;
    const fact = text.split(/[，,]\s*(?=(?:请|你|能|可以|帮|该|如何|怎么|那么|现在|今天|明天|给我|安排|建议|接下来|what|can you))/i)[0].trim();
    if (fact.length < 2 || /[?？]|[「」“”]|转账|转入|删除|记账|创建任务|帮我/.test(fact) ||
        transient.test(fact) || validateMemory(fact)) continue;
    if (!explicit && /收入|余额|存款|薪资|工资|病史|诊断|药物|日记|反思|知识库|笔记正文/.test(fact)) continue;
    result.push(fact);
  }
  return [...new Set(result)].slice(0, 3);
}

const normalize = (s: string) => s.toLowerCase().replace(/[\s，。,.！!]/g, "");
function topic(text: string) {
  if (/^(?:以后|今后|请)?叫我|^我的(?:昵称|名字)|^call me /i.test(text)) return "name";
  // Only replace short, single-topic preferences. Preserve multi-part entries.
  if (/[，,。;；]|以及|同时/.test(text)) return normalize(text);
  const activity = text.match(/^我(?:现在)?(?:更|比较|最)?(?:喜欢|习惯|偏好)(?:在)?(?:清晨|早晨|早上|上午|中午|下午|傍晚|晚上|睡前)(写作|学习|运动|跑步|工作|健身|阅读|读书)$/);
  if (activity) return "time:" + activity[1];
  if (/起床|起早|wake up/i.test(text) && /点|\d/.test(text)) return "wake";
  if (/睡觉|入睡|上床睡|bedtime/i.test(text) && /点|\d/.test(text)) return "sleep";
  if (/回答|回复|答复|建议/.test(text) && /简短|简洁|详细|长一点|精简|短一点/.test(text)) return "length";
  if (/^(?:我|I )/.test(text)) {
    return normalize(text.replace(/^我(?:现在)?(?:更|最|比较|不再|不)?(?:喜欢|习惯|偏好)/, "我喜欢"));
  }
  return normalize(text);
}
export function sameMemory(a: string, b: string) {
  return normalize(a) === normalize(b);
}

export function incorporate(entries: Memory[], facts: string[], makeId: () => string) {
  const saved: string[] = [];
  let next = entries;
  let full = false;
  for (const text of facts) {
    if (next.some(e => sameMemory(e.text, text))) continue;
    const rest = next.filter(e => topic(e.text) !== topic(text));
    if (rest.length >= MEMORY_LIMIT) { full = true; continue; }
    const id = makeId();
    next = [{ id, text }, ...rest];
    saved.push(id);
  }
  return { entries: next, saved: saved.filter(id => next.some(e => e.id === id)), full };
}

const themes = [
  /起床|睡|作息|上午|早上|早晨|中午|午休|下午|晚|早起|morning|sleep/i,
  /专注|工作|学习|写作|阅读|读书|任务|番茄|效率|focus|work|study/i,
  /运动|健身|跑步|散步|瑜伽|锻炼|exercise|run/i,
  /吃|喝|餐|饮食|咖啡|食物|food|coffee/i,
  /钱|存款|消费|储蓄|财务|攒|预算|支出|收入|账本|saving|budget/i,
  /知识库|笔记|摘录|整理资料|剪藏|notes?|knowledge/i,
  /复盘|反思|日记|回顾|review|journal/i,
  /项目|里程碑|目标|优先级|工坊|projects?|goals?/i,
  /家园|家具|房间|装饰|furniture/i,
];
export function recall(entries: Memory[], question: string): Memory[] {
  const q = normalize(question);
  const planning = /安排|计划|建议|做什么|怎么做|精力|规划|日程|几点|时间|什么时候|plan|recommend/i.test(q);
  const profile = /偏好|习惯|记得|记住|了解我|喜欢什么|remember/i.test(q);
  return entries.map(entry => {
    const text = normalize(entry.text);
    const match = themes.some(re => re.test(q) && re.test(text));
    const style = /叫我|称呼|昵称|回答|回复|语气|请用|callme|respond/i.test(text);
    const routine = themes.slice(0, 3).some(re => re.test(text)) || /通常|每[日周天]|习惯|分钟|小时/.test(text);
    let score = (match ? 6 : 0) + (style ? 4 : 0) + (profile || (planning && routine) ? 1 : 0);
    for (let i = 1; i < text.length; i++) if (q.includes(text.slice(i - 1, i + 1))) score += 2;
    return { entry, score };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(item => item.entry);
}

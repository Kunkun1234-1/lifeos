import type { CatTurn } from "@/lib/ai-types";
import { WALLET_POOL_TYPES, monthKey, type WalletPoolKey } from "@/lib/finance";
import { prisma } from "@/lib/prisma";

const names = { savings: "储蓄池", living: "生活费池", flexible: "自由池" } as const;
const aliases = {
  savings: /储蓄池|存款池|储蓄|存款|积蓄|存钱罐|savings?/gi,
  living: /生活费池|生活池|生活费|living/gi,
  flexible: /自由池|自由资金|流动资金|flexible/gi,
};

const normalize = (question: string) => question.normalize("NFKC").replace(/[\s，,、。.!?》>]/g, "");
const retry = /^(?:那)?(?:请|你|帮我|你帮我)?(?:再|继续|重新)?(?:查一下|查下|查查|查一次|查吧|查到了吗|看一下|看看|现在呢|刷新余额|现在还有多少(?:钱)?)$/;
const walletCheck = /^(?:你)?(?:能不能|可以|不能|能|可以帮我|能帮我)?(?:查询|查一下|查看|查|看一下|看)(?:我的)?钱包(?:余额)?(?:吗|么|吧)?$/;

export function balancePools(question: string, history: readonly CatTurn[] = []): WalletPoolKey[] {
  const q = normalize(question);
  if (!retry.test(q) && !walletCheck.test(q)) return directPools(q);

  // Old conversations may have only a question and an ungrounded answer.
  // Follow consecutive requests only, never the assistant's own claims.
  let wallet = walletCheck.test(q);
  for (const turn of history.slice(-6).reverse()) {
    if (!turn.personal || turn.action) break;
    if (turn.balancePools?.length) return turn.balancePools;
    const prior = normalize(turn.question);
    if (walletCheck.test(prior)) wallet = true;
    else if (!retry.test(prior)) {
      const pools = directPools(prior);
      if (pools.length) return pools;
      break;
    }
  }
  return wallet ? [...WALLET_POOL_TYPES] : [];
}

// Leave transactions, time ranges, advice and compound requests to the model.
function directPools(q: string): WalletPoolKey[] {
  let rest = q;
  const selected = WALLET_POOL_TYPES.filter(key => {
    const before = rest;
    rest = rest.replace(aliases[key], "");
    return rest !== before;
  });
  if (!selected.length && !/钱包|资金池|各个池|总资产|余额|我(?:现在|目前)?(?:还|一共|总共)?(?:有|剩|存了)多少钱|wallet/.test(q)) return [];
  const other = rest
    .replace(/猫猫|你好|请问|请|帮我|给我|看看|看下|查一下|查查|查询|查看|查下|显示|告诉我|我想知道|我想看/g, "")
    .replace(/各个池|资金池|钱包|总资产|总额|总余额|余额|金额|目前|当前|现在|里面|里|还有|还剩|剩余|剩下|剩|一共|总共|合计|分别/g, "")
    .replace(/存了|多少钱|多少元|多少|[那我的各有是和与跟及呢呀啊了]/g, "")
    .replace(/what's|whatis|howmuch|isin|my|wallet|balance/gi, "");
  if (other) return [];
  return selected.length ? selected : [...WALLET_POOL_TYPES];
}

type Balance = { type: WalletPoolKey; balanceCents: number; currencyCode: string };
export const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("zh-CN", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);

// Refunds credit the original pool. They do not debit a second pool like
// internal transfers do. Give read-only analysis a single explicit direction.
export function describeTransaction(row: Record<string, unknown>) {
  const { id, type, amountCents, currencyCode, occurredAt, counterparty, sourcePoolType, targetPoolType, necessity, refunded } = row;
  const pool = (key: unknown) => typeof key === "string" && Object.hasOwn(names, key) ? names[key as WalletPoolKey] : "未注明的资金池";
  const kind = type === "expense" ? "支出" : type === "refund" ? "退款" : type === "transfer" ? "内部转账" : type === "income" ? "收入" : type;
  const flow = type === "transfer" ? pool(sourcePoolType) + " → " + pool(targetPoolType) + "（不计收支）" :
    type === "refund" ? "退款原路退回" + pool(targetPoolType) + "（没有转出池）" :
    type === "expense" ? "从" + pool(sourcePoolType) + "扣出" :
    type === "income" ? "收入" : undefined;
  const amount = typeof amountCents === "number" && typeof currencyCode === "string" && /^[A-Z]{3}$/.test(currencyCode) ?
    money(amountCents, currencyCode) : undefined;
  return { id, occurredAt, 流水类别: kind, 资金方向: flow, 金额: amount, 币种: currencyCode, 对方: counterparty,
    原支出已退款: type === "expense" ? refunded : undefined,
    必要性: necessity === "essential" ? "必要" : necessity === "optional" ? "非必要" : undefined };
}

export function describeBalances(requested: WalletPoolKey[], pools: Balance[]) {
  const rows = requested.map(type => pools.find(pool => pool.type === type));
  if (rows.some(row => !row)) return "钱包缺少对应资金池的记录，请到资产页核对。";
  const amounts = rows.filter((row): row is Balance => !!row);
  const lines = amounts.map(p => names[p.type] + "当前余额为 " + money(p.balanceCents, p.currencyCode) + "。");
  if (amounts.length > 1 && new Set(amounts.map(p => p.currencyCode)).size === 1) {
    const total = amounts.reduce((sum, p) => sum + p.balanceCents, 0);
    lines.unshift((amounts.length === WALLET_POOL_TYPES.length ? "钱包总余额为 " : "所查资金池合计 ") + money(total, amounts[0].currencyCode) + "。");
  }
  return lines.join("\n");
}

export async function balanceReply(userId: string, question: string, history: readonly CatTurn[]): Promise<CatTurn | null> {
  const requested = balancePools(question, history);
  if (!requested.length) return null;
  const turn = { question, personal: true, balancePools: requested };
  try {
    // Mirror monthly carry-over without creating a wallet, fetching transactions
    // or sending a balance to the model.
    const [plan, pools] = await prisma.$transaction([
      prisma.walletMonthlyPlan.findFirst({
        where: { userId, month: { lte: monthKey() } }, orderBy: { month: "desc" }, select: { initialized: true },
      }),
      prisma.walletPool.findMany({
        where: { userId, type: { in: requested } }, select: { type: true, balanceCents: true, currencyCode: true },
      }),
    ]);
    if (!plan?.initialized) return { ...turn, sources: ["钱包设置"], answer: "你的钱包还没有初始化。请先到资产页设置初始余额，再来查金额。" };
    return { ...turn, sources: ["钱包余额"], answer: describeBalances(requested, pools) };
  } catch {
    return { ...turn, answer: "这次读取钱包失败，请稍后重试，或到资产页核对余额。" };
  }
}

import { afterCommand, maskQuoted, quoted } from "./phrases";

type Fields = Record<string, unknown>;
export type WalletPlan = { livingTargetCents: number; savingsRateBps: number; carryLivingTarget: boolean };

// Parse the decimal string directly. Model arguments use cents and basis
// points, while users typically say yuan and percent. A quoted shop name
// or memo never supplies the amount of a transaction.
function hundredths(decimal: string) {
  const [whole, fraction = ""] = decimal.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function unique(text: string, pattern: RegExp) {
  const matches = [...text.matchAll(pattern)];
  if (matches.length !== 1) return undefined;
  return hundredths(matches[0][1]);
}

function literal(question: string, field: RegExp) {
  const value = afterCommand(question, field);
  return /^(?:「|“|"|《|『|\[\[)/.test(value) ? quoted(value)[0] : undefined;
}

export function checkRefund(question: string, id: string, expenses: ReadonlyMap<string, { amountCents: number; counterparty?: string }>) {
  const expense = expenses.get(id);
  if (!expense) throw new Error("请先找到仍可退款的原支出。");
  const text = maskQuoted(question).normalize("NFKC");
  const amount = unique(text, /(?<![\d.,])(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g);
  if (/部分退款|退一部分|只退/.test(text) || (amount !== undefined && amount !== expense.amountCents)) {
    throw new Error("目前仅能按原支出金额全额退款，请核对原支出并追问用户。");
  }
  const terms = quoted(question);
  if (terms.length === 1 && !/备注|附言/.test(text) && !expense.counterparty?.includes(terms[0])) {
    throw new Error("原支出的交易对象与用户描述不符。请核对后再提交。");
  }
}

export function walletDraft(tool: string, args: Fields, question: string, plan?: WalletPlan): Fields {
  if (!["initialize_wallet", "update_wallet_settings", "create_asset_transaction"].includes(tool)) return args;
  const text = maskQuoted(question).normalize("NFKC").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  const input = { ...args };
  if (tool === "create_asset_transaction") {
    const party = literal(question, /(?:交易对象|交易对方|商家|收款方|付款方)(?:为|是|叫|写)?\s*[:：]?\s*/);
    const note = literal(question, /(?:备注|附言|摘要)(?:写为|写上|写|是|为|填)?\s*[:：]?\s*/);
    if (party) input.counterparty = party;
    if (note) input.note = note;
    else if (party && !/备注|附言|摘要/.test(text)) delete input.note;
    const cents = unique(text, /(?<![\d.,+\-])(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)(?!钱?\d)/g);
    if (cents !== undefined && !/美元|日元|港元|欧元|加元|澳元|新元|韩元|台币|美金|换算/.test(text) &&
        (!input.currencyCode || input.currencyCode === "CNY") && !/合计|总共|每人|平摊|折扣|打折|一共|加起来|每笔/.test(text)) {
      input.amountCents = cents;
    }
    return input;
  }
  const rate = unique(text, /(?:储蓄|存款|存钱)(?:率|比例|占比)?\s*(?:调整|修改|更改|调|设|改)?(?:为|到|成|是|:)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%/g);
  const target = unique(text, /(?:生活费|生活池|生活费池)(?:目标|预算)\s*(?:调整|修改|更改|调|设|改)?(?:为|到|成|是|:)?\s*([0-9]{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g);
  if (rate !== undefined) input.savingsRateBps = rate;
  if (target !== undefined) input.livingTargetCents = target;
  if (tool === "update_wallet_settings") {
    if (!plan) throw new Error("请先查询当前钱包设置。");
    if (!/储蓄|存款|存钱|savings/i.test(text)) input.savingsRateBps = plan.savingsRateBps;
    if (!/生活费|生活池|生活目标|living/i.test(text)) input.livingTargetCents = plan.livingTargetCents;
  } else {
    const balances = [
      ["livingBalanceCents", /(?:生活费池|生活池|生活费)(?:初始)?余额\s*(?:为|是|:)?\s*(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g],
      ["savingsBalanceCents", /(?:储蓄池|存款池|储蓄)(?:初始)?余额\s*(?:为|是|:)?\s*(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g],
      ["flexibleBalanceCents", /(?:自由池|自由资金)(?:初始)?余额\s*(?:为|是|:)?\s*(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g],
    ] as const;
    for (const [field, pattern] of balances) {
      const value = unique(text, pattern);
      if (value !== undefined) input[field] = value;
    }
  }
  if (!/沿用|结转|延续|继承|下月|下个月|carry/i.test(text)) input.carryLivingTarget = plan?.carryLivingTarget ?? true;
  return input;
}

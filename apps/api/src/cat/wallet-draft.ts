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

// The ledger PATCH route replaces the whole row. Carry over values from
// the scoped original; the model may see only a summary of this record.
export function transactionDraft(tool: string, args: Fields, question: string, original: Fields): Fields {
  if (tool === "refund_asset_transaction") return args;
  const text = maskQuoted(question).normalize("NFKC");
  const change = /(?:(?:修改|调整|更改|改|更新|设)(?:为|成|到|至)|(?:新金额|金额)(?:为|是|:))\s*/;
  const before = text.split(change)[0];
  const previousAmount = unique(before, /(?<![\d.,])(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g);
  if (previousAmount !== undefined && original.currencyCode === "CNY" && previousAmount !== original.amountCents) {
    throw new Error("原金额与用户描述不符，请重新核对流水。");
  }
  const names = quoted(question);
  if (names.length === 1 && !/备注|附言|摘要|交易对象|商家/.test(text) &&
      !String(original.counterparty ?? "").includes(names[0])) {
    throw new Error("交易对象与用户描述不符，请重新核对流水。");
  }
  if (tool === "delete_asset_transaction") return args;
  if (original.type === "refund" || original.refund) throw new Error("退款及已退款的流水不能修改。");
  const changed = text.split(change);
  const cents = changed.length === 2 && original.currencyCode === "CNY"
    ? unique(changed[1], /(?<![\d.,])(\d{1,8}(?:\.\d{1,2})?)\s*(?:元|块)/g) : undefined;
  const amountOnly = cents !== undefined && !/同时|并且|另外|再把|并将|备注|附言|摘要|币种|日期|时间|美元|港元|日元|欧元|汇率|换算/.test(text);
  const input: Fields = { id: args.id };
  for (const key of ["type", "currencyCode", "amountCents", "occurredAt", "note", "counterparty",
    "sourcePoolType", "targetPoolType", "necessity"]) {
    if (original[key] != null) input[key] = original[key];
  }
  if (amountOnly) input.amountCents = cents;
  else Object.assign(input, args);
  if (amountOnly && input.type === "income" && args.allocations) input.allocations = args.allocations;
  if (input.type === "income" && !input.allocations && original.type === "income" && Array.isArray(original.allocations)) {
    const shares: Record<string, number> = { livingCents: 0, savingsCents: 0, flexibleCents: 0 };
    for (const row of original.allocations) {
      const field = row?.pool?.type + "Cents";
      if (Object.hasOwn(shares, field) && typeof row?.amountCents === "number") shares[field] += row.amountCents;
    }
    if (Object.values(shares).reduce((n, v) => n + v, 0) === input.amountCents) input.allocations = shares;
    else throw new Error("调整收入金额时需要核对三池分配，请向用户确认分配后传入 allocations。");
  }
  return input;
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

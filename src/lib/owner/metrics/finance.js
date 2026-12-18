// Finance for the owner. No formula here is new: every figure is a call to the function the admin
// panel / close book uses (src/lib/finance/reports/*, financeMetrics, accountRollup, ...). This file
// only picks the inputs (IST day keys, as the admin dashboard sends them) and shapes the answers.
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import Transactions from "@/models/Transactions";
import { getAccountRollup } from "@/lib/accountRollup";
import { buildBalanceMatch } from "@/lib/accountBalances";
import { isOverdueBucket } from "@/lib/ageing";
import { RENT_PURPOSES, EMPLOYEE_PURPOSES, OTHER_PURPOSES } from "@/constants/payableGroups";
import { istDayBucket, todayISTKey } from "@/lib/dates";
import { ENTITY, ENTITY_DATE_FIELD, mergeBranchFilter } from "@/lib/entities";
import { escapeRegex } from "@/lib/escapeRegex";
import { getBranchProfitability, getFinanceTrend } from "@/lib/financeMetrics";
import { getInterCompanyDue, interCompanyLine } from "@/lib/interCompany";
import { accountsSync } from "@/lib/masterData";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { buildReceivableGroupedStages } from "@/lib/receivableAggregation";
import { getCashFlow } from "@/lib/finance/reports/cashFlow";
import { getAccountsCloseStatus } from "@/lib/finance/reports/closeStatus";
import { assetsOverview, liabilitiesOverview } from "@/lib/finance/reports/closeBookOverview";
import { getExpenseByHead } from "@/lib/finance/reports/expenseByHead";
import { getPayablesSummary } from "@/lib/finance/reports/payablesSummary";
import { getPnl } from "@/lib/finance/reports/pnl";
import { getReceivablesSummary } from "@/lib/finance/reports/receivablesSummary";
import { NO_BRANCH, branchMatch } from "@/lib/owner/filters";
import { formatBucket, percentOf } from "@/lib/owner/format";
import { memo } from "@/lib/owner/memo";
import { kpisFor as salesKpis } from "@/lib/owner/metrics/sales";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { addDays, bucketOf, bucketsOf, previousPeriod } from "@/lib/owner/periods";

const money = (n) => Math.round((n || 0) * 100) / 100;
export const LOAN_ACCOUNTS = ["Bajaj Loan", "Fibe Loan"];
const GROUPS = { rent: RENT_PURPOSES, employees: EMPLOYEE_PURPOSES, other: OTHER_PURPOSES };
// The ledger overviews read "as of" a day up to its first instant, so "now" is tomorrow's date (today's entries included).
const asOfNow = () => addDays(todayISTKey(), 1);

// The finance libs take one branch name, or "" for all.
export function finBranch(branch) {
  if (!branch || branch === "All") return "";
  if (branch === "MAIN" || branch === "COLLAB" || branch === NO_BRANCH) throw new OwnerParamError("Finance figures are for one branch or all branches. Pick a branch.");
  return branch;
}
// Finance library calls shared by the cards of one request (KPIs, attention, payables): computed once (memo.js).
const shared = (ctx, name, fn) => (args) => memo(ctx, `${name}:${JSON.stringify(args)}`, () => fn(args));
const summaryArgs = (branch, entity, extra = {}) => ({ purpose: "", payeeKind: "", payeeRefId: "", payeeLabel: "", expenseSubType: "", payerKind: "", payerRefId: "", payerLabel: "", ageing: "", branch, entity, ...extra });

// ── Summary ──
async function periodFigures({ from, to, branch }, ctx) {
  const b = finBranch(branch);
  const [sales, cash, pnl] = await Promise.all([
    memo(ctx, `salesKpis:${from}:${to}:${branch || "All"}`, () => salesKpis({ from, to, branch: branch || "All" }, ctx)),
    shared(ctx, "cashFlow", getCashFlow)({ from, to, branch: b, selectedAccounts: accountsSync(), entity: ctx.entity }),
    shared(ctx, "pnl", getPnl)({ from, to, branch: b, selectedAccounts: [], entity: ctx.entity }),
  ]);
  // The headline profit is the books P&L (getPnl, as Close Book). Note: getPnl reads "to" as the
  // start of that day, so payables / receivables raised on the last day (all of them, for a single
  // day) aren't in it; the same as Close Book (Fixes 01 report).
  const moneyIn = sales.cashCollected;
  return {
    revenue: sales.revenue, cashCollected: sales.cashCollected, throughFinance: sales.throughFinance,
    income: money(pnl.income), expenses: money(pnl.expense), profit: money(pnl.profit), margin: percentOf(pnl.profit, pnl.income),
    cash: { moneyIn, moneyOut: money(cash.payments), cashProfit: money(moneyIn - cash.payments) },
  };
}
async function balances({ branch }, ctx) {
  const b = finBranch(branch);
  const [cash, rec, pay] = await Promise.all([
    shared(ctx, "accountRollup", getAccountRollup)({ filter: "cash", branch: b, entity: ctx.entity }),
    shared(ctx, "receivablesSummary", getReceivablesSummary)(summaryArgs(b, ctx.entity, { ageing: "1" })),
    shared(ctx, "payablesSummary", getPayablesSummary)(summaryArgs(b, ctx.entity, { ageing: "1" })),
  ]);
  return {
    cashBank: money(cash.reduce((s, r) => s + r.closing, 0)),
    receivablesPending: money(rec.overall.totalPending),
    payablesPending: money(pay.overall.totalPending),
    receivablesAgeing: rec.byBucket, payablesAgeing: pay.byBucket,
  };
}
export async function financeKpis(p, ctx, { withPrevious = true } = {}) {
  const prev = previousPeriod(p);
  const [now, before, bal] = await Promise.all([periodFigures(p, ctx), withPrevious ? periodFigures({ ...p, ...prev }, ctx) : null, balances(p, ctx)]);
  const { receivablesAgeing, payablesAgeing, ...rest } = bal;
  return { ...now, ...rest, ...(before && { previous: before, previousPeriod: prev }) };
}

// ── Cash & bank ──
export async function cashBank({ branch }, ctx) {
  const b = finBranch(branch);
  const [cash, loans, closed, due] = await Promise.all([
    shared(ctx, "accountRollup", getAccountRollup)({ filter: "cash", branch: b, entity: ctx.entity }),
    ctx.entity === ENTITY.LADOLCE ? [] : shared(ctx, "accountRollup", getAccountRollup)({ filter: "loans", branch: b, entity: ctx.entity }),
    getAccountsCloseStatus(accountsSync(), ctx.entity, b),
    getInterCompanyDue({ to: new Date().toISOString(), branch: b }),
  ]);
  const row = (type) => (r) => {
    const st = closed.get(r.key);
    return { account: r.key, type, balance: r.closing, lastClosed: st?.lastClosedPeriod?.to || null, closeLabel: st?.label || "Never closed", otherBooks: !!r.otherBooks, misrouted: !!r.misrouted };
  };
  const rows = [...cash.map(row("cash")), ...loans.map(row("loan"))];
  return {
    rows,
    cashTotal: money(cash.reduce((s, r) => s + r.closing, 0)),
    loanTotal: money(loans.reduce((s, r) => s + r.closing, 0)),
    interCompany: interCompanyLine(ctx.entity, due),
  };
}

// ── Expenses (money paid out, as in the cash-flow "Payments") ──
const EXPENSE_GROUPS = {
  head: { $ifNull: ["$expense", "Uncategorised"] },
  subType: { $ifNull: ["$expenseType", "Unspecified"] },
  branch: { $ifNull: ["$branch", "No branch"] },
  vendor: { $ifNull: ["$expenseGiver.name", "Not recorded"] },
  method: { $ifNull: ["$method", "Not recorded"] },
  account: { $ifNull: ["$furtherMode", "No account"] },
  day: istDayBucket("$date"),
  month: { $substrBytes: [istDayBucket("$date"), 0, 7] },
};
export function paymentsMatch({ from, to, branch, head, subType, method, account, vendor, q }, entity) {
  const match = { ...buildBalanceMatch({ accounts: accountsSync(), from, to, branch: finBranch(branch), entity }), costType: "Expenses" };
  const and = [match];
  if (head) and.push({ expense: head === "Uncategorised" ? null : head });
  if (subType) and.push({ expenseType: subType === "Unspecified" ? null : subType });
  if (method) and.push({ method });
  if (account) and.push({ furtherMode: account });
  if (vendor) and.push({ "expenseGiver.name": vendor === "Not recorded" ? null : vendor });
  const text = String(q || "").trim().slice(0, 60);
  if (text) {
    const rx = { $regex: escapeRegex(text), $options: "i" };
    and.push({ $or: [{ "expenseGiver.name": rx }, { remarks: rx }, { expense: rx }, { expenseType: rx }] });
  }
  return and.length > 1 ? { $and: and } : match;
}
export async function expenseGroups({ groupBy = "head", limit, ...p }, ctx) {
  const rows = await Transactions.aggregate([
    { $match: paymentsMatch(p, ctx.entity) },
    { $group: { _id: EXPENSE_GROUPS[groupBy], amount: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  const total = money(rows.reduce((s, r) => s + r.amount, 0));
  if (groupBy === "day" || groupBy === "month") {
    const by = new Map(rows.map((r) => [r._id, r]));
    const keys = groupBy === "day" ? bucketsOf(p, "day") : [...new Set(bucketsOf(p, "day").map((d) => bucketOf(d, "month")))];
    return { rows: keys.map((k) => ({ key: k, label: formatBucket(k, groupBy), amount: money(by.get(k)?.amount), count: by.get(k)?.count || 0 })), total };
  }
  const sorted = rows.map((r) => ({ key: String(r._id), label: String(r._id), amount: money(r.amount), count: r.count })).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  return { rows: limit ? sorted.slice(0, limit) : sorted, total, groups: sorted.length };
}
const EXPENSE_FIELDS = "date expense expenseType expenseGiver.name branch amount method furtherMode createdBy.name remarks payableId";
export const expenseRow = (t) => ({
  id: String(t._id), date: t.date, head: t.expense || "", subType: t.expenseType || "", payee: t.expenseGiver?.name || "", branch: t.branch || "",
  amount: money(t.amount), method: t.method || "", account: t.furtherMode || "", enteredBy: t.createdBy?.name || "", remarks: t.remarks || "", againstPayable: !!t.payableId,
});
export const EXPENSE_LIST_FIELDS = EXPENSE_FIELDS;

// ── Money to receive / to pay ──
export async function receivables({ branch, purpose }, ctx) {
  const b = finBranch(branch);
  const tx = Transactions.collection.name;
  const [summary, ageing, parties] = await Promise.all([
    shared(ctx, "receivablesSummary", getReceivablesSummary)(summaryArgs(b, ctx.entity, { purpose: purpose || "" })),
    shared(ctx, "receivablesSummary", getReceivablesSummary)(summaryArgs(b, ctx.entity, { ageing: "1" })),
    Receivable.aggregate([...buildReceivableGroupedStages(tx, { groupBy: "party", branch: b, entity: ctx.entity }), { $match: { closing: { $gt: 0.005 } } }, { $sort: { closing: -1 } }, { $limit: 50 }]),
  ]);
  return {
    overall: summary.overall, byPurpose: summary.byPurpose,
    ageing: ageing.byBucket, older90: money(ageing.byBucket.find((r) => r._id === "90+")?.totalPending),
    parties: parties.map((r) => ({ party: r.label, pending: money(r.closing), raised: money(r.movement), received: money(r.settled), count: r.count })),
  };
}

export async function payables({ branch, group, dueWithinDays = 7 }, ctx) {
  const b = finBranch(branch);
  const tx = Transactions.collection.name;
  const purposes = GROUPS[group];
  const open = (extra) => Payable.aggregate([
    { $match: mergeBranchFilter(ctx.entity, { isCancelled: false, ...branchMatch(branch, "branch"), ...(purposes && { purpose: { $in: purposes } }) }, "branch", ENTITY_DATE_FIELD.Payable) },
    ...buildPayableAggregationStages(tx),
    { $match: { pending: { $gt: 0.005 }, ...extra } },
    { $sort: { dueDate: 1, pending: -1 } },
    { $limit: 50 },
    { $project: { payee: 1, purpose: 1, expenseCategory: 1, expenseSubType: 1, dueDate: 1, totalAmount: 1, paid: 1, pending: 1, daysOverdue: 1, ageingBucket: 1, branch: 1 } },
  ]);
  const soon = new Date(Date.now() + dueWithinDays * 86_400_000);
  const [overview, ageing, overdue, dueSoon] = await Promise.all([
    shared(ctx, "liabilities", liabilitiesOverview)({ branch: b, to: asOfNow(), entity: ctx.entity }),
    shared(ctx, "payablesSummary", getPayablesSummary)(summaryArgs(b, ctx.entity, { ageing: "1" })),
    open({ status: "Overdue" }),
    open({ dueDate: { $gte: new Date(), $lte: soon } }),
  ]);
  const doc = (r) => ({ id: String(r._id), payee: r.payee?.label || "", purpose: r.purpose, head: r.expenseSubType || r.expenseCategory || "", branch: r.branch || "", dueDate: r.dueDate || null, raised: money(r.totalAmount), paid: money(Math.min(r.paid, r.totalAmount)), pending: money(r.pending), daysOverdue: r.daysOverdue ?? null });
  return {
    groups: overview.sections.filter((s) => ["rent", "employees", "other"].includes(s.key)).map(({ key, label, amount, count }) => ({ key, label, amount, count })),
    total: overview.payablesTotal,
    ageing: ageing.byBucket,
    overdueAmount: money(ageing.byBucket.filter((r) => isOverdueBucket(r._id)).reduce((s, r) => s + r.totalPending, 0)),
    overdue: overdue.map(doc), dueSoon: dueSoon.map(doc), dueWithinDays,
  };
}

export async function advancesLoans({ branch }, ctx) {
  const b = finBranch(branch);
  const [assets, liabilities] = await Promise.all([shared(ctx, "assets", assetsOverview)({ branch: b, to: asOfNow(), entity: ctx.entity }), shared(ctx, "liabilities", liabilitiesOverview)({ branch: b, to: asOfNow(), entity: ctx.entity })]);
  const pick = (sections, key) => { const s = sections.find((x) => x.key === key); return s ? { amount: s.amount, count: s.count } : null; };
  return { advances: pick(assets.sections, "advances"), loanAccounts: pick(assets.sections, "loan-accounts"), borrowings: pick(liabilities.sections, "borrowings"), suspense: pick(liabilities.sections, "suspense") };
}

// ── Trend ──
export async function trend({ from, to, branch, bucket = "day" }, ctx) {
  const { daily } = await getFinanceTrend({ from, to, branch: finBranch(branch), entity: ctx.entity });
  const by = new Map();
  for (const d of daily) {
    const k = bucketOf(d.date, bucket);
    const t = by.get(k) || { receipts: 0, payments: 0 };
    t.receipts += d.receipts; t.payments += d.payments;
    by.set(k, t);
  }
  return { rows: bucketsOf({ from, to }, bucket).map((k) => { const t = by.get(k) || { receipts: 0, payments: 0 }; return { key: k, label: formatBucket(k, bucket), receipts: money(t.receipts), payments: money(t.payments), net: money(t.receipts - t.payments) }; }) };
}

// ── Needs attention ──
export async function attention({ branch }, ctx) {
  const [pay, rec, adv, cb] = await Promise.all([
    shared(ctx, "payablesSummary", getPayablesSummary)(summaryArgs(finBranch(branch), ctx.entity, { ageing: "1" })),
    shared(ctx, "receivablesSummary", getReceivablesSummary)(summaryArgs(finBranch(branch), ctx.entity, { ageing: "1" })),
    advancesLoans({ branch }, ctx),
    cashBank({ branch }, ctx),
  ]);
  const overdue = pay.byBucket.filter((r) => isOverdueBucket(r._id));
  const old = rec.byBucket.find((r) => r._id === "90+");
  const twoMonthsAgo = new Date(); twoMonthsAgo.setUTCMonth(twoMonthsAgo.getUTCMonth() - 2);
  const unclosed = cb.rows.filter((r) => Math.abs(r.balance) > 0.005 && (!r.lastClosed || new Date(r.lastClosed) < twoMonthsAgo));
  return {
    items: [
      { key: "overduePayables", label: "Overdue payables", tab: "pay", count: overdue.reduce((s, r) => s + r.count, 0), amount: money(overdue.reduce((s, r) => s + r.totalPending, 0)) },
      { key: "oldReceivables", label: "Money to receive, over 90 days old", tab: "receive", count: old?.count || 0, amount: money(old?.totalPending) },
      { key: "suspense", label: "Suspense entries not resolved", tab: "advances", count: adv.suspense?.count || 0, amount: adv.suspense?.amount || 0 },
      { key: "unclosed", label: "Accounts not closed in the last 2 months", tab: "cash", count: unclosed.length, amount: null, accounts: unclosed.map((r) => r.account) },
    ].filter((i) => i.count > 0),
  };
}

// ── Registry ──
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const NEEDS_COMBINED = { note: "Switch books to Combined to compare." };

export const FINANCE_METRICS = [
  {
    id: "finance.kpis", department: "finance", title: "Finance summary",
    description: "For the period, from the books (the Close Book P&L): income, expenses, profit (books) and margin %; this is THE profit. Also money earned (sales) and a cash-in-hand view: cash.moneyIn (cash collected, without Bajaj/Fibe), cash.moneyOut (payments made), cash.cashProfit = in − out. Now: cash & bank total (without Bajaj/Fibe), money to receive (receivables pending), money we owe (payables pending). With the previous period.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]), ai: true,
    run: (p, ctx) => financeKpis(p, ctx),
  },
  {
    id: "finance.pnl", department: "finance", title: "Profit & loss",
    description: "Close-book P&L for the period: income (direct revenue + receivables raised), expense (direct expenses + payables raised), profit; expense split by head.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, ["from", "to"]), ai: true,
    run: async ({ from, to, branch }, ctx) => {
      const b = finBranch(branch);
      const [pnl, heads] = await Promise.all([shared(ctx, "pnl", getPnl)({ from, to, branch: b, selectedAccounts: [], entity: ctx.entity }), getExpenseByHead({ from, to, branch: b, selectedAccounts: [], limit: 50, entity: ctx.entity })]);
      return { income: pnl.income, expense: pnl.expense, profit: pnl.profit, margin: percentOf(pnl.profit, pnl.income), heads: heads.rows.map(({ key, label, direct, payable, movement, count }) => ({ key, label, direct, payable, amount: movement, count })), headCount: heads.headCount };
    },
  },
  {
    id: "finance.cashBank", department: "finance", title: "Cash and bank balances",
    description: "Balance now of every account (Cash Book, banks, Paytm, Pine Labs...) and the loan accounts Bajaj / Fibe (money held by the loan company), with the last closed period of each, and the inter-company line.",
    params: schema({ ...BRANCH_PROP }), ai: true,
    run: (p, ctx) => cashBank(p, ctx),
  },
  {
    id: "finance.expenses", department: "finance", title: "Money spent, split by",
    description: "Payments made in the period (the cash-flow 'payments'), split by head, subType, branch, vendor (payee), method, account, day or month.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, groupBy: { type: "string", enum: Object.keys(EXPENSE_GROUPS) }, head: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 400 } }, ["from", "to"]), ai: true, maxRows: 400,
    run: (p, ctx) => expenseGroups(p, ctx),
  },
  {
    id: "finance.expenseList", department: "finance", title: "Payments made",
    description: "Payments made in the period, one row each: date, head, sub-type, payee, branch, amount, method, account, entered by.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, head: { type: "string" }, subType: { type: "string" }, method: { type: "string" }, account: { type: "string" }, vendor: { type: "string" }, q: { type: "string" }, ...LIST_PROPS, sort: { type: "string", enum: ["date", "amount"] } }, ["from", "to"]), ai: true, maxRows: 50,
    run: async ({ page = 1, pageSize = 25, sort = "date", dir = "desc", ...p }, ctx) => {
      const match = paymentsMatch(p, ctx.entity);
      const [rows, total, [sum]] = await Promise.all([
        Transactions.find(match).select(EXPENSE_FIELDS).sort({ [sort === "amount" ? "amount" : "date"]: dir === "asc" ? 1 : -1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
        Transactions.countDocuments(match),
        Transactions.aggregate([{ $match: match }, { $group: { _id: null, amount: { $sum: "$amount" } } }]),
      ]);
      return { rows: rows.map(expenseRow), total, amount: money(sum?.amount) };
    },
  },
  {
    id: "finance.receivables", department: "finance", title: "Money to receive",
    description: "Open receivables (amounts patients, collab clinics or others still owe us): totals, by purpose, by age, top 50 parties.",
    params: schema({ ...BRANCH_PROP, purpose: { type: "string" } }), ai: true,
    run: (p, ctx) => receivables(p, ctx),
  },
  {
    id: "finance.payables", department: "finance", title: "Money to pay",
    description: "Open payables (what we owe): by group (rent & utilities, employees, other), by age, overdue list, and what falls due in the next N days (default 7).",
    params: schema({ ...BRANCH_PROP, group: { type: "string", enum: ["rent", "employees", "other", "all"] }, dueWithinDays: { type: "integer", minimum: 1, maximum: 90 } }), ai: true,
    run: (p, ctx) => payables(p, ctx),
  },
  {
    id: "finance.branchProfit", department: "finance", title: "Profit by branch",
    description: "Money in, money out and the difference per branch for the period (settled transactions).",
    params: schema({ ...PERIOD_PROPS }, ["from", "to"]), ai: true,
    run: ({ from, to }, ctx) => getBranchProfitability({ from, to, entity: ctx.entity }),
  },
  {
    id: "finance.trend", department: "finance", title: "Money in and out over time",
    description: "Receipts vs payments per day, week or month, with the difference.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, bucket: { type: "string", enum: ["day", "week", "month"] } }, ["from", "to"]), ai: true, maxRows: 400,
    run: (p, ctx) => trend(p, ctx),
  },
  {
    id: "finance.booksCompare", department: "finance", title: "Ryan Medihub vs La Dolce",
    description: "The finance summary for Ryan Medihub and La Dolce side by side, and the inter-company due. Only with the Combined books.",
    params: schema({ ...PERIOD_PROPS }, ["from", "to"]), ai: true,
    run: async (p, ctx) => {
      if (ctx.entity !== ENTITY.ALL) return NEEDS_COMBINED;
      const [ryan, ladolce, due] = await Promise.all([
        financeKpis({ ...p, branch: "All" }, { ...ctx, entity: ENTITY.RYAN }, { withPrevious: false }),
        financeKpis({ ...p, branch: "All" }, { ...ctx, entity: ENTITY.LADOLCE }, { withPrevious: false }),
        getInterCompanyDue({ to: new Date().toISOString() }),
      ]);
      return { RYAN: ryan, LADOLCE: ladolce, interCompanyDue: due };
    },
  },
  {
    id: "finance.advancesLoans", department: "finance", title: "Advances, borrowings, suspense",
    description: "Now: advances given and still open, loan accounts (Bajaj/Fibe), borrowings open, suspense entries not resolved (amounts and counts).",
    params: schema({ ...BRANCH_PROP }), ai: true,
    run: (p, ctx) => advancesLoans(p, ctx),
  },
  {
    id: "finance.attention", department: "finance", title: "Finance needing attention",
    description: "Overdue payables, receivables older than 90 days, unresolved suspense entries, accounts with a balance not closed in the last 2 months.",
    params: schema({ ...BRANCH_PROP }), ai: true,
    run: (p, ctx) => attention(p, ctx),
  },
];

// Finance department pages (v2 part 10): overview, every transaction, close book, accounts and
// ledgers, audit, the two books. No formula is new: figures come from src/lib/finance/reports/*,
// accountRollup, cashFlowAggregation and metrics/finance.js; this file picks inputs and shapes rows.
import AccountPeriod, { isOpeningSeed, periodEntityMatch } from "@/models/AccountPeriod";
import Advance from "@/models/Advance";
import DeleteLog from "@/models/DeleteLog";
import Patient from "@/models/Patient";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import Stock from "@/models/Stock";
import Transactions from "@/models/Transactions";
import Vendor from "@/models/Vendor";
import { accountReadableBy, getAccountRollup } from "@/lib/accountRollup";
import { buildCashFlowGroupedStages } from "@/lib/cashFlowAggregation";
import { toISTDateKey, todayISTKey } from "@/lib/dates";
import { ENTITY, entityOfRow, mergeBranchFilter } from "@/lib/entities";
import { escapeRegex } from "@/lib/escapeRegex";
import { getBranchProfitability } from "@/lib/financeMetrics";
import { listInterCompanyRows } from "@/lib/interCompany";
import { accountsForEntitySync, accountsSync } from "@/lib/masterData";
import { checkPeriodLock, loadClosedPeriodSnapshot } from "@/lib/periodLock";
import { getBalanceSheet } from "@/lib/finance/reports/balanceSheet";
import { getCashFlow } from "@/lib/finance/reports/cashFlow";
import { assetsOverview, liabilitiesOverview } from "@/lib/finance/reports/closeBookOverview";
import { getExpenseByHead } from "@/lib/finance/reports/expenseByHead";
import { computeLedger } from "@/lib/finance/reports/ledger";
import { getPnl } from "@/lib/finance/reports/pnl";
import { computeReconciliation } from "@/lib/finance/reports/reconciliation";
import { percentOf } from "@/lib/owner/format";
import { branchMatch, withBooks } from "@/lib/owner/matches";
import { closeStatusFromPeriods, getAccountCloseStatus } from "@/lib/finance/reports/closeStatus";
import { FINANCE_METRICS, LOAN_ACCOUNTS, attention, cashBank, expenseGroups, financeKpis, finBranch, payables, trend } from "@/lib/owner/metrics/finance";
import { objectId } from "@/lib/owner/metrics/marketing";
import { BRANCH_PROP, LIST_PROPS, OwnerParamError, PERIOD_PROPS } from "@/lib/owner/params";
import { addDays, autoGroup, bucketsOf, dateMatch } from "@/lib/owner/periods";

// entity: date-field — Payable / Receivable are read here only by id (the documents an entry links to); the entry itself passed inBooks.
const money = (n) => Math.round((n || 0) * 100) / 100;
export const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const NEED = ["from", "to"];
const notFound = (what) => new OwnerParamError(`${what} not found in these books`, 404);
export const inBooks = (entity, doc) => entity === ENTITY.ALL || entityOfRow(doc) === entity;
export const textMatch = (q, fields) => {
  const t = String(q || "").trim().slice(0, 60);
  if (!t) return null;
  const rx = { $regex: escapeRegex(t), $options: "i" };
  return { $or: fields.map((f) => ({ [f]: rx })) };
};
export const BACK_DATED_DAYS = 3; // the finance.backDated alert's default lagDays
const lateBy = { $dateDiff: { startDate: "$date", endDate: "$createdAt", unit: "day", timezone: "Asia/Kolkata" } };

// ── Overview ──
// part (the page loads in two calls; Fixes 02, 5.7): "critical" = the summary figures only,
// "secondary" = everything else, none = all of it.
async function overview({ part, ...p }, ctx) {
  const bucket = autoGroup(p);
  if (part === "critical") return { kpis: await financeKpis(p, ctx) };
  const [kpis, t, att, branches, pay, heads] = await Promise.all([
    part === "secondary" ? undefined : financeKpis(p, ctx), trend({ ...p, bucket }, ctx), attention(p, ctx),
    getBranchProfitability({ from: p.from, to: p.to, entity: ctx.entity }),
    payables({ branch: p.branch, dueWithinDays: 7 }, ctx),
    expenseGroups({ ...p, groupBy: "head", limit: 6 }, ctx),
  ]);
  const ranked = [...branches.rows].sort((a, b) => b.profit - a.profit);
  return {
    kpis, bucket, trend: t.rows, attention: att.items,
    branches: { top: ranked.slice(0, 3), bottom: ranked.length > 3 ? ranked.slice(-3).reverse() : [] },
    dueSoon: pay.dueSoon.slice(0, 8), dueSoonCount: pay.dueSoon.length,
    heads: heads.rows, headsTotal: heads.total,
  };
}

// ── Every transaction ──
export const TXN_FLAGS = {
  settlement: { label: "Settlement", match: { isSettlement: true } },
  pendingApproval: { label: "Pending approval", match: { approvalStatus: "PENDING" } },
  rejected: { label: "Rejected", match: { approvalStatus: "REJECTED" } },
  reversed: { label: "Reversed / reversal", match: { $or: [{ isReversed: true }, { reversalOf: { $ne: null } }] } },
  backDated: { label: "Back-dated" },
  hasPayable: { label: "Pays a payable", match: { payableId: { $ne: null } } },
  hasReceivable: { label: "Against a receivable", match: { $or: [{ receivableId: { $ne: null } }, { "receivableAllocations.0": { $exists: true } }] } },
  externalParty: { label: "External party", match: { "externalParty.direction": { $ne: null } } },
};
const TXN_PARAMS = {
  ...PERIOD_PROPS, ...BRANCH_PROP,
  dateField: { type: "string", enum: ["date", "createdAt"], description: "Filter on the entry date (default) or when it was entered" },
  category: { type: "string", enum: ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"] },
  costType: { type: "string", enum: ["Revenue", "Expenses"] },
  head: { type: "string", description: "Expense head (expense)" }, subType: { type: "string", description: "Expense type" },
  procedure: { type: "string" }, method: { type: "string" }, account: { type: "string", description: 'Account (furtherMode); "none" = no account' },
  enteredBy: { type: "string" }, flag: { type: "string", enum: Object.keys(TXN_FLAGS) },
  backDated: { type: "integer", minimum: 1, maximum: 365, description: "With flag backDated: more than this many days (default 3)" },
  minAmount: { type: "number" }, maxAmount: { type: "number" }, q: { type: "string" },
};
export function transactionsMatch(p, entity) {
  const field = p.dateField === "createdAt" ? "createdAt" : "date";
  const and = [{ [field]: dateMatch(p), ...branchMatch(p.branch, "branch") }];
  if (p.category) and.push({ transactionCategory: p.category });
  if (p.costType) and.push({ costType: p.costType });
  if (p.head) and.push({ expense: p.head === "Uncategorised" ? null : p.head });
  if (p.subType) and.push({ expenseType: p.subType === "Unspecified" ? null : p.subType });
  if (p.procedure) and.push({ procedure: p.procedure });
  if (p.method) and.push({ method: p.method });
  if (p.account) and.push(p.account === "none" ? { furtherMode: { $in: [null, ""] } } : { furtherMode: p.account });
  if (p.enteredBy) and.push({ "createdBy.name": p.enteredBy });
  if (p.flag === "backDated") and.push({ $expr: { $gt: [lateBy, p.backDated || BACK_DATED_DAYS] } });
  else if (p.flag) and.push(TXN_FLAGS[p.flag].match);
  if (p.minAmount !== undefined || p.maxAmount !== undefined) and.push({ amount: { ...(p.minAmount !== undefined && { $gte: p.minAmount }), ...(p.maxAmount !== undefined && { $lte: p.maxAmount }) } });
  const text = textMatch(p.q, ["patientName", "patientPhone", "expenseGiver.name", "remarks", "paymentId", "expense", "expenseType"]);
  if (text) and.push(text);
  return withBooks(entity, { $and: and }, "branch", "Transactions");
}
const TXN_FIELDS = "date createdAt transactionCategory costType procedure expense expenseType patient patientName expenseGiver.name branch amount discount method furtherMode isSettlement approvalStatus isReversed reversalOf payableId receivableId receivableAllocations.receivableId externalParty.direction externalParty.name createdBy.name remarks";
const flagsOf = (t) => [
  t.isSettlement && "Settlement", t.approvalStatus === "PENDING" && "Pending approval", t.approvalStatus === "REJECTED" && "Rejected",
  t.isReversed && "Reversed", t.reversalOf && "Reversal", t.externalParty?.direction && "External party",
].filter(Boolean);
export const txnRow = (t, names = new Map()) => ({
  id: String(t._id), date: t.date, createdAt: t.createdAt, category: t.transactionCategory || "", costType: t.costType,
  head: t.costType === "Revenue" ? t.procedure || "" : t.expense || "", subType: t.costType === "Revenue" ? "" : t.expenseType || "",
  party: t.patientName || names.get(String(t.patient)) || t.expenseGiver?.name || t.externalParty?.name || "", patientId: t.patient ? String(t.patient) : null,
  branch: t.branch || "", amount: money(t.amount), signed: money(t.costType === "Revenue" ? t.amount : -t.amount), discount: money(t.discount),
  method: t.method || "", account: t.furtherMode || "", flags: flagsOf(t).join(", "),
  payableId: t.payableId ? String(t.payableId) : null, receivableId: t.receivableId ? String(t.receivableId) : t.receivableAllocations?.[0]?.receivableId ? String(t.receivableAllocations[0].receivableId) : null,
  enteredBy: t.createdBy?.name || "", remarks: t.remarks || "",
});
// Patient names for rows that only carry the patient id.
export async function patientNames(rows) {
  const ids = [...new Set(rows.filter((t) => t.patient && !t.patientName).map((t) => String(t.patient)))];
  if (!ids.length) return new Map();
  return new Map((await Patient.find({ _id: { $in: ids } }).select("personal.name").lean()).map((p) => [String(p._id), p.personal?.name || ""]));
}
async function transactions({ page = 1, pageSize = 25, sort = "date", dir = "desc", ...p }, ctx) {
  const match = transactionsMatch(p, ctx.entity);
  const base = withBooks(ctx.entity, { [p.dateField === "createdAt" ? "createdAt" : "date"]: dateMatch(p), ...branchMatch(p.branch, "branch") }, "branch", "Transactions");
  const [docs, [agg], [opts]] = await Promise.all([
    Transactions.find(match).select(TXN_FIELDS).sort({ [sort]: dir === "asc" ? 1 : -1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Transactions.aggregate([{ $match: match }, { $group: { _id: null, count: { $sum: 1 }, moneyIn: { $sum: { $cond: [{ $eq: ["$costType", "Revenue"] }, "$amount", 0] } }, moneyOut: { $sum: { $cond: [{ $eq: ["$costType", "Expenses"] }, "$amount", 0] } } } }]),
    // Filter choices: what the period holds, before the other filters.
    Transactions.aggregate([{ $match: base }, { $facet: {
      heads: [{ $match: { costType: "Expenses" } }, { $group: { _id: "$expense" } }],
      methods: [{ $group: { _id: "$method" } }], accounts: [{ $group: { _id: "$furtherMode" } }], enteredBy: [{ $group: { _id: "$createdBy.name" } }],
    } }]),
  ]);
  const names = await patientNames(docs);
  const list = (rows) => (rows || []).map((r) => r._id).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b)));
  return {
    rows: docs.map((t) => txnRow(t, names)), total: agg?.count || 0,
    totals: { moneyIn: money(agg?.moneyIn), moneyOut: money(agg?.moneyOut), net: money((agg?.moneyIn || 0) - (agg?.moneyOut || 0)) },
    options: { heads: list(opts?.heads), methods: list(opts?.methods), accounts: list(opts?.accounts), enteredBy: list(opts?.enteredBy) },
  };
}

async function transactionDetail({ id }, ctx) {
  const t = await Transactions.findById(objectId(id, "id")).lean();
  if (!t || !inBooks(ctx.entity, t)) throw notFound("Entry");
  const allocIds = (t.receivableAllocations || []).map((a) => a.receivableId);
  const recIds = [t.receivableId, t.collabRef?.receivableId, t.externalParty?.linkedReceivableId, ...allocIds].filter(Boolean);
  const payIds = [t.payableId, t.collabRef?.payableId, t.externalParty?.linkedPayableId].filter(Boolean);
  const vendorId = t.expenseGiver?.vendorId || t.vendor;
  const [patient, pays, recs, advances, vendor, stock, reversalOf, reversedBy, lock] = await Promise.all([
    t.patient ? Patient.findById(t.patient).select("personal.name personal.phone branch").lean() : null,
    payIds.length ? Payable.find({ _id: { $in: payIds } }).select("payee.label purpose expenseCategory expenseSubType totalAmount branch isCancelled").lean() : [],
    recIds.length ? Receivable.find({ _id: { $in: recIds } }).select("payer.label purpose revenueCategory totalAmount branch isCancelled").lean() : [],
    t.advanceSettlementIds?.length ? Advance.find({ _id: { $in: t.advanceSettlementIds } }).select("party.label amount direction date").lean() : [],
    vendorId ? Vendor.findById(vendorId).select("name").lean() : null,
    t.medicineId || t.stock ? Stock.findById(t.medicineId || t.stock).select("name").lean() : null,
    t.reversalOf ? Transactions.findById(t.reversalOf).select("date amount costType").lean() : null,
    Transactions.findOne({ reversalOf: t._id }).select("date amount costType").lean(),
    checkPeriodLock(t),
  ]);
  const doc = (d, kind) => ({ id: String(d._id), kind, label: d.payee?.label || d.payer?.label || "", purpose: d.purpose, head: d.expenseSubType || d.expenseCategory || d.revenueCategory || "", amount: money(d.totalAmount), cancelled: !!d.isCancelled });
  const allocated = new Map((t.receivableAllocations || []).map((a) => [String(a.receivableId), money(a.amount)]));
  const ref = (r) => r && { id: String(r._id), date: r.date, amount: money(r.amount) };
  return {
    id: String(t._id), row: txnRow(t, new Map(patient ? [[String(t.patient), patient.personal?.name]] : [])),
    basic: { date: t.date, createdAt: t.createdAt, category: t.transactionCategory || "", costType: t.costType, procedure: t.procedure || "", paymentType: t.paymentType || "", head: t.expense || "", subType: t.expenseType || "", branch: t.branch, paymentId: t.paymentId || "", batchId: t.batchId || "", quantity: t.quantity ?? null, perSessionCost: t.perSessionCost ?? null, perUnitCost: t.perUnitCost ?? null, remarks: t.remarks || "" },
    money: { amount: money(t.amount), discount: money(t.discount) },
    method: { method: t.method || "", receiptMode: t.receiptMode || "", account: t.furtherMode || "", loanAccount: LOAN_ACCOUNTS.includes(t.furtherMode) },
    party: {
      patient: patient ? { id: String(patient._id), name: patient.personal?.name || "", phone: patient.personal?.phone || "" } : null,
      patientName: t.patientName || "", patientPhone: t.patientPhone || "",
      payee: t.expenseGiver?.name ? { name: t.expenseGiver.name, kind: t.expenseGiver.type || "" } : null,
      commissionReceiver: t.commissionReceiver?.name ? { name: t.commissionReceiver.name, kind: t.commissionReceiver.type || "" } : null,
      vendor: vendor ? { id: String(vendor._id), name: vendor.name || "" } : null,
      stock: stock ? { id: String(stock._id), name: stock.name || "" } : null,
    },
    tax: t.taxDetails && (t.taxDetails.gstAmount || t.taxDetails.tdsApplied || t.taxDetails.baseAmount) ? t.taxDetails : null,
    external: t.externalParty?.direction ? { direction: t.externalParty.direction, name: t.externalParty.name || "", method: t.externalParty.method || "", kind: t.externalParty.partyKind || "" } : null,
    collab: t.collabRef?.caseId || t.collabSplit?.ourShare || t.collabSplit?.clinicShare ? { split: t.collabSplit || null, caseId: t.collabRef?.caseId ? String(t.collabRef.caseId) : null, settlementId: t.collabRef?.settlementId ? String(t.collabRef.settlementId) : null, crystallisation: !!t.collabRef?.crystallisation } : null,
    settlement: {
      isSettlement: !!t.isSettlement,
      payables: pays.map((d) => doc(d, "payable")),
      receivables: recs.map((d) => ({ ...doc(d, "receivable"), allocated: allocated.get(String(d._id)) ?? null })),
      advances: advances.map((a) => ({ id: String(a._id), party: a.party?.label || "", amount: money(a.amount), direction: a.direction, date: a.date })),
    },
    approval: { status: t.approvalStatus || "APPROVED", by: t.approvalActionBy?.name || "", at: t.approvalActionBy?.date || null },
    reversal: { isReversed: !!t.isReversed, reason: t.reversalReason || "", of: ref(reversalOf), by: ref(reversedBy) },
    enteredBy: { name: t.createdBy?.name || "", email: t.createdBy?.email || "", branch: t.createdBy?.branch || "", at: t.createdBy?.date || t.createdAt },
    editors: (t.editors || []).map((e) => ({ name: e.name || "", branch: e.branch || "", at: e.date, fields: (e.updatedFields || []).map((f) => ({ name: f.name, from: f.previousValue ?? "", to: f.newValue ?? "" })) })).reverse(),
    documents: (t.receipts || []).map((r) => ({ url: r.url, name: r.fileName || "Receipt", type: r.fileType || "", by: r.uploadedBy?.name || "", at: r.uploadedAt })),
    lockReason: lock,
  };
}

// ── Close book ──
const OWNER_SECTION = {
  "cash-book": "/owner/finance/accounts", receivables: "/owner/finance/receivables", advances: "/owner/finance/loans?tab=advances", "loan-accounts": "/owner/finance/loans",
  rent: "/owner/finance/payables?group=rent", employees: "/owner/finance/payables?group=employees", other: "/owner/finance/payables?group=other",
  suspense: "/owner/finance/suspense", borrowings: "/owner/finance/loans?tab=borrowings",
};
const sections = (list) => list.map(({ key, label, amount, count }) => ({ key, label, amount, count, href: OWNER_SECTION[key] }));
async function closeBookOverview({ from, to, branch }, ctx) {
  const b = finBranch(branch), entity = ctx.entity, asOf = addDays(to, 1);
  const [pnl, cash, sheet, assets, liabilities] = await Promise.all([
    getPnl({ from, to, branch: b, selectedAccounts: [], entity }),
    getCashFlow({ from, to, branch: b, selectedAccounts: accountsSync(), entity }),
    getBalanceSheet({ from, to, branch: b, entity }),
    assetsOverview({ branch: b, to: asOf, entity }),
    liabilitiesOverview({ branch: b, to: asOf, entity }),
  ]);
  return {
    pnl: { income: pnl.income, expense: pnl.expense, profit: pnl.profit, margin: percentOf(pnl.profit, pnl.income) },
    cash: { receipts: cash.receipts, payments: cash.payments, balanceLeft: cash.balanceLeft },
    sheet: { ...sheet.grandTotal, unattributed: sheet.unattributed, interCompany: sheet.interCompany },
    assets: { total: assets.total, sections: sections(assets.sections), unattributed: assets.unattributed },
    liabilities: { total: liabilities.total, payablesTotal: liabilities.payablesTotal, sections: sections(liabilities.sections) },
  };
}
async function pnlHead({ from, to, branch, head }, ctx) {
  const r = await getExpenseByHead({ from, to, branch: finBranch(branch), selectedAccounts: [], limit: 200, entity: ctx.entity, head });
  return { head, rows: r.rows.map(({ key, label, direct, payable, movement, count }) => ({ key, label, direct, payable, amount: movement, count })), total: r.grandTotal };
}
async function balanceSheet({ from, to, branch }, ctx) {
  const s = await getBalanceSheet({ from, to, branch: finBranch(branch), entity: ctx.entity });
  return { rows: s.accounts.map((a) => ({ ...a, loan: LOAN_ACCOUNTS.includes(a.account) })), grandTotal: s.grandTotal, unattributed: s.unattributed, interCompany: s.interCompany };
}
async function cashFlow(p, ctx) {
  const bucket = autoGroup(p);
  const [c, t] = await Promise.all([getCashFlow({ ...p, branch: finBranch(p.branch), selectedAccounts: accountsSync(), entity: ctx.entity }), trend({ ...p, bucket }, ctx)]);
  return { receipts: c.receipts, payments: c.payments, balanceLeft: c.balanceLeft, bucket, trend: t.rows };
}

// Per account: last closed period (not an opening-balance seed), who closed it, the opening it
// used, reopen history, the opening balance entered. "behind": not closed up to last month's end.
export const lastMonthEnd = (today = todayISTKey()) => addDays(`${today.slice(0, 7)}-01`, -1);
export function periodRows(accounts, periods, today = todayISTKey(), branch = null) {
  const due = lastMonthEnd(today);
  return accounts.map((account) => {
    const mine = periods.filter((x) => x.account === account).sort((a, b) => new Date(b.periodEnd) - new Date(a.periodEnd));
    const closes = mine.filter((x) => !isOpeningSeed(x) && !x.branch); // closes are account-level (branch: null)
    const last = closes.find((x) => x.isClosed);
    const seed = mine.findLast((x) => isOpeningSeed(x) && (!branch || x.branch === branch)); // seeds are per branch
    const reopens = closes.flatMap((x) => (x.log || []).filter((l) => l.action === "Reopened").map((l) => ({ period: `${toISTDateKey(x.periodStart)} – ${toISTDateKey(x.periodEnd)}`, by: l.performedBy?.name || "", at: l.performedAt, reason: l.reason || "" })));
    return {
      account, loan: LOAN_ACCOUNTS.includes(account),
      lastClosed: last ? { from: last.periodStart, to: last.periodEnd, by: last.closedBy?.name || "", at: last.closedAt || null, opening: money(last.openingBalance), closing: money(last.closingBalance) } : null,
      opening: seed ? { amount: money(seed.openingBalance), asOf: seed.periodEnd } : null,
      reopens, behind: !last || toISTDateKey(last.periodEnd) < due, closeLabel: closeStatusFromPeriods(mine, branch).label,
    };
  });
}
async function periodStatus({ branch }, ctx) {
  const b = finBranch(branch);
  const accounts = ctx.entity === ENTITY.ALL ? accountsSync() : accountsForEntitySync(ctx.entity);
  const periods = await AccountPeriod.find({ account: { $in: accounts }, ...periodEntityMatch(ctx.entity) }).lean();
  return { rows: periodRows(accounts, periods, todayISTKey(), b), dueBy: lastMonthEnd() };
}
async function reconciliation({ from, to, branch }, ctx) {
  const b = finBranch(branch);
  // The admin card: same branch filter as resolveBranchFilter(session, branch, "branch", { finance: true }).
  const branchFilter = mergeBranchFilter(ctx.entity, b ? { branch: b } : {});
  const sum = (rows) => money(rows.reduce((s, r) => s + (r.movement || 0), 0));
  const [r, rec, pay] = await Promise.all([
    computeReconciliation({ entity: ctx.entity, branchFilter, from, to, branch: b || null }),
    Transactions.aggregate(buildCashFlowGroupedStages({ level: 1, costType: "Revenue", branchFilter, from, to })),
    Transactions.aggregate(buildCashFlowGroupedStages({ level: 1, costType: "Expenses", branchFilter, from, to })),
  ]);
  const { success, ...rest } = r;
  return { ...rest, receipts: sum(rec), payments: sum(pay) };
}

// ── Accounts ──
async function accountsList({ from, to, branch }, ctx) {
  const [now, period] = await Promise.all([cashBank({ branch }, ctx), getAccountRollup({ from, to, branch: finBranch(branch), entity: ctx.entity })]);
  const byKey = new Map(period.map((r) => [r.key, r]));
  const rows = now.rows.map((r) => {
    const m = byKey.get(r.account);
    return { ...r, opening: m?.opening ?? 0, moneyIn: m?.movement ?? 0, moneyOut: m?.settled ?? 0, closingAtTo: m?.closing ?? 0, entries: m?.count ?? 0 };
  });
  return { rows, cashTotal: now.cashTotal, loanTotal: now.loanTotal, interCompany: now.interCompany };
}
export async function readableAccount(account, entity) {
  if (!accountsSync().includes(account) || !(await accountReadableBy(account, entity))) throw notFound("Account");
}
async function accountLedger({ account, from, to, category, method, branch, page = 1, pageSize = 50 }, ctx) {
  await readableAccount(account, ctx.entity);
  const [l, last] = await Promise.all([
    computeLedger({ accounts: [account], from, to, transactionCategory: category || "", method: method || "", branch: finBranch(branch), page, limit: pageSize, entity: ctx.entity }),
    getAccountCloseStatus(account, ctx.entity, finBranch(branch)),
  ]);
  const { rows, pagination, elapsedMs, success, ...rest } = l;
  return { ...rest, account, loan: LOAN_ACCOUNTS.includes(account), lastClosed: last.lastClosedPeriod?.to || null, closeLabel: last.label, total: pagination.total, rows: rows.map((r) => ({ ...r, id: `${r._id}:${r.account}` })) };
}
// Closing balance at the end of each day, carried over days with no entry. rows: { _id: day,
// runningBalance } (computeLedger byDay).
export function dailyBalances(opening, rows, days) {
  const end = new Map(rows.map((r) => [r._id, r.runningBalance]));
  let bal = opening;
  return days.map((d) => { if (end.has(d)) bal = end.get(d); return { key: d, balance: money(bal) }; });
}
async function accountSeries({ account, from, to, branch }, ctx) {
  await readableAccount(account, ctx.entity);
  const l = await computeLedger({ accounts: [account], from, to, transactionCategory: "", method: "", branch: finBranch(branch), page: 1, limit: 1, entity: ctx.entity }, { byDay: true });
  return { opening: l.openingBalance, closing: l.closingBalance, rows: dailyBalances(l.openingBalance, l.rows, bucketsOf({ from, to }, "day")) };
}

// ── Audit ──
const AUDIT_ACTIONS = ["deleted", "edited", "backDated", "closedPeriod"];
export function auditBase({ action, from, to, user, type, branch }, entity) {
  const range = dateMatch({ from, to });
  const who = (field) => (user ? { [field]: { $regex: escapeRegex(user), $options: "i" } } : {});
  if (action === "deleted") return mergeBranchFilter(entity, { deletedAt: range, ...(type && { entityType: type }), ...branchMatch(branch, "branch"), ...who("deletedBy.name") }, "branch", "deletedAt");
  const tx = (extra) => withBooks(entity, { ...branchMatch(branch, "branch"), ...extra }, "branch", "Transactions");
  if (action === "edited") return tx({ editors: { $elemMatch: { date: range, ...(user && { name: { $regex: escapeRegex(user), $options: "i" } }) } } });
  if (action === "backDated") return tx({ createdAt: range, $expr: { $gt: [lateBy, BACK_DATED_DAYS] }, ...who("createdBy.name") });
  return tx({ createdAt: range, ...who("createdBy.name") });
}
async function audit({ page = 1, pageSize = 50, ...p }, ctx) {
  const action = p.action || "deleted";
  const skip = (page - 1) * pageSize;
  if (action === "deleted") {
    const match = auditBase({ ...p, action }, ctx.entity);
    const [rows, total, types] = await Promise.all([DeleteLog.find(match).sort({ deletedAt: -1 }).skip(skip).limit(pageSize).lean(), DeleteLog.countDocuments(match), DeleteLog.distinct("entityType")]);
    return { action, total, types, rows: rows.map((d) => ({ id: String(d._id), at: d.deletedAt, type: d.entityType, recordId: d.entityId, name: d.entityName || "", branch: d.branch || "", by: d.deletedBy?.name || "", amount: d.entityDetails?.amount ?? null, snapshot: d.entityDetails || null })) };
  }
  if (action === "edited") {
    const range = dateMatch(p);
    const [res] = await Transactions.aggregate([
      { $match: auditBase({ ...p, action }, ctx.entity) },
      { $unwind: "$editors" },
      { $match: { "editors.date": range, ...(p.user && { "editors.name": { $regex: escapeRegex(p.user), $options: "i" } }) } },
      { $facet: { rows: [{ $sort: { "editors.date": -1, _id: 1 } }, { $skip: skip }, { $limit: pageSize }, { $project: { editors: 1, date: 1, costType: 1, transactionCategory: 1, expense: 1, procedure: 1, patientName: 1, "expenseGiver.name": 1, amount: 1, branch: 1 } }], total: [{ $count: "n" }] } },
    ]);
    return { action, total: res?.total?.[0]?.n || 0, rows: (res?.rows || []).map((t) => ({
      id: `${t._id}:${new Date(t.editors.date).getTime()}`, transactionId: String(t._id), at: t.editors.date, by: t.editors.name || "", branch: t.branch || "", date: t.date,
      what: [t.transactionCategory || t.costType, t.procedure || t.expense, t.patientName || t.expenseGiver?.name].filter(Boolean).join(" · "), amount: money(t.amount),
      fields: (t.editors.updatedFields || []).map((f) => ({ name: f.name, from: f.previousValue ?? "", to: f.newValue ?? "" })),
    })) };
  }
  let match = auditBase({ ...p, action }, ctx.entity);
  if (action === "closedPeriod") {
    // Entries entered after their account's period was closed, dated inside it.
    const closed = await loadClosedPeriodSnapshot(ctx.entity);
    if (!closed.length) return { action, total: 0, rows: [], closedPeriods: 0 };
    match = { $and: [match, { $or: closed.map((c) => ({ furtherMode: c.account, date: { $gte: c.periodStart, $lte: c.periodEnd }, createdAt: { $gt: c.closedAt || c.updatedAt } })) }] };
  }
  const [docs, total] = await Promise.all([Transactions.find(match).select(`${TXN_FIELDS} editors.name`).sort({ createdAt: -1 }).skip(skip).limit(pageSize).lean(), Transactions.countDocuments(match)]);
  const names = await patientNames(docs);
  return { action, total, rows: docs.map((t) => ({ ...txnRow(t, names), daysLate: Math.round((new Date(toISTDateKey(t.createdAt)) - new Date(toISTDateKey(t.date))) / 86_400_000) })) };
}

// ── Ryan vs La Dolce ──
async function books(p, ctx) {
  if (ctx.entity !== ENTITY.ALL) return { note: "Switch books to Combined to compare." };
  const compare = FINANCE_METRICS.find((m) => m.id === "finance.booksCompare");
  const heads = (entity) => getExpenseByHead({ from: p.from, to: p.to, branch: "", selectedAccounts: [], limit: 200, entity });
  const [both, ryan, ladolce, due] = await Promise.all([compare.run(p, ctx), heads(ENTITY.RYAN), heads(ENTITY.LADOLCE), listInterCompanyRows({ to: new Date().toISOString(), limit: 50 })]);
  const keys = [...new Set([...ryan.rows, ...ladolce.rows].map((r) => r.key))];
  const amt = (rows, k) => rows.find((r) => r.key === k)?.movement || 0;
  return {
    ...both,
    heads: keys.map((k) => ({ key: k, ryan: amt(ryan.rows, k), ladolce: amt(ladolce.rows, k) })).sort((a, b) => b.ryan + b.ladolce - (a.ryan + a.ladolce)),
    interCompanyRows: due.rows.map((t) => ({ id: String(t._id), date: t.date, branch: t.branch, account: t.furtherMode, amount: money(t.amount), costType: t.costType, party: t.patientName || t.expenseGiver?.name || "", category: t.transactionCategory || t.expense || "" })),
    interCompanyCount: due.count,
  };
}

const ID = { id: { type: "string", description: "Record id" } };
const ACCOUNT = { account: { type: "string", description: "Account name, e.g. Cash Book" } };
export const FINANCE_DEPT_METRICS = [
  {
    id: "finance.overview", department: "finance", title: "Finance overview",
    description: "Everything on the finance overview page in one answer: finance summary (income, expenses, profit from the books, margin, cash-in-hand view, cash & bank, owed to us, we owe), money in / out per day or week, what needs attention, best and worst branches by profit, payables due in 7 days, biggest expense heads.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, part: { type: "string", enum: ["critical", "secondary"], description: "Leave out: the page uses it to load in two parts" } }, NEED), ai: true,
    run: (p, ctx) => overview(p, ctx),
  },
  {
    id: "finance.transactions", department: "finance", title: "Every finance entry",
    description: "Every transaction in the books, all categories and approval states, newest first: date, entered at, category, head / sub-type, patient or payee, branch, amount, discount, method, account, flags, linked payable / receivable, entered by, remarks. Filters: dateField (date or createdAt), category, costType, head, subType, procedure, method, account, branch, enteredBy, flag (settlement, pendingApproval, rejected, reversed, backDated, hasPayable, hasReceivable, externalParty), amount range, q. Totals: money in, out, net.",
    params: schema({ ...TXN_PARAMS, ...LIST_PROPS, sort: { type: "string", enum: ["date", "createdAt", "amount"] } }, NEED), ai: true, maxRows: 200,
    run: (p, ctx) => transactions(p, ctx),
  },
  {
    id: "finance.transactionDetail", department: "finance", title: "One finance entry",
    description: "One transaction by id: every field (basic, money, method / account, patient or payee, GST / TDS, external party, collab split), linked payables / receivables / advances, approval, reversal pair, who entered and edited it (with old → new values), documents, period lock.",
    params: schema(ID, ["id"]), ai: true,
    run: (p, ctx) => transactionDetail(p, ctx),
  },
  {
    id: "finance.closeBookOverview", department: "finance", title: "Close book overview",
    description: "Close book for the period: P&L (income, expense, profit, margin), cash flow (receipts, payments), balance sheet totals (opening, in, out, closing of all accounts), assets (cash & bank, receivables, advances, loan accounts) and liabilities (payables by group, suspense, borrowings) as of the end of the period.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, NEED), ai: true,
    run: (p, ctx) => closeBookOverview(p, ctx),
  },
  {
    id: "finance.pnlHead", department: "finance", title: "P&L: one expense head by sub-type",
    description: "The P&L expense of one head split by sub-type: direct payments and payables raised.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, head: { type: "string" } }, [...NEED, "head"]), ai: true, maxRows: 200,
    run: (p, ctx) => pnlHead(p, ctx),
  },
  {
    id: "finance.balanceSheet", department: "finance", title: "Balance sheet",
    description: "Per account for the period: opening, money in, money out, closing, entries, transfers; totals; entries with no account; inter-company line.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, NEED), ai: true,
    run: (p, ctx) => balanceSheet(p, ctx),
  },
  {
    id: "finance.cashFlow", department: "finance", title: "Cash flow",
    description: "Receipts and payments through all accounts in the period and the balance left, with receipts / payments per day, week or month.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, NEED), ai: true, maxRows: 400,
    run: (p, ctx) => cashFlow(p, ctx),
  },
  {
    id: "finance.periodStatus", department: "finance", title: "Period close status",
    description: "Per account: last closed period, closed by and when, the opening balance it used, reopen history, the opening balance entered; behind = not closed up to the end of last month. closeLabel says it in words (an opening balance set on a date is not a close).",
    params: schema({ ...BRANCH_PROP }), ai: true,
    run: (p, ctx) => periodStatus(p, ctx),
  },
  {
    id: "finance.reconciliation", department: "finance", title: "Cash reconciliation",
    description: "As the admin receipts / payments card: opening and closing of the cash accounts, receipts and payments, transfers, suspense, borrowing, advance and Bajaj / Fibe movements; opening + receipts − payments ± the rest should equal closing.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, NEED), ai: true,
    run: (p, ctx) => reconciliation(p, ctx),
  },
  {
    id: "finance.accountsList", department: "finance", title: "Accounts",
    description: "Every account (cash, banks, Bajaj / Fibe loan accounts with the finance company): balance now, opening / in / out / closing in the period, entries, last closed period (closeLabel in words; an opening balance set on a date is not a close).",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP }, NEED), ai: true,
    run: (p, ctx) => accountsList(p, ctx),
  },
  {
    id: "finance.accountLedger", department: "finance", title: "Account ledger",
    description: "One account's ledger for the period, as the admin close book: opening balance, every entry (transactions, transfers, suspense, borrowings, advances) with money in / out and running balance, closing balance. Filters: category, method, branch.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...ACCOUNT, category: { type: "string", enum: ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"] }, method: { type: "string" }, ...LIST_PROPS }, [...NEED, "account"]), ai: true, maxRows: 200,
    run: (p, ctx) => accountLedger(p, ctx),
  },
  {
    id: "finance.accountSeries", department: "finance", title: "Account balance per day",
    description: "One account's closing balance at the end of each day of the period.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, ...ACCOUNT }, [...NEED, "account"]), ai: true, maxRows: 400,
    run: (p, ctx) => accountSeries(p, ctx),
  },
  {
    id: "finance.audit", department: "finance", title: "Finance audit",
    description: "action deleted: deleted records (DeleteLog, with the snapshot); edited: edits to entries (who, when, old → new); backDated: entries dated more than 3 days before they were entered; closedPeriod: entries entered into a closed period. Filters: period (when it happened), user, type (deleted), branch.",
    params: schema({ ...PERIOD_PROPS, ...BRANCH_PROP, action: { type: "string", enum: AUDIT_ACTIONS }, user: { type: "string" }, type: { type: "string" }, ...LIST_PROPS }, NEED), ai: true, maxRows: 200,
    run: (p, ctx) => audit(p, ctx),
  },
  {
    id: "finance.books", department: "finance", title: "Ryan Medihub vs La Dolce, in detail",
    description: "The finance summary of both books side by side, P&L expense heads of each, and the inter-company entries (Mumbai money on Ryan's Bajaj / Fibe). Only with the Combined books.",
    params: schema({ ...PERIOD_PROPS }, NEED), ai: true, maxRows: 200,
    run: (p, ctx) => books(p, ctx),
  },
];

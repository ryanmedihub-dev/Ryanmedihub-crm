// Shared by phase3-baseline.mjs and verify-separation.mjs: load the finance libs from a source
// tree (ours, or a git worktree of an older commit) and measure the headline figures for one
// entity (RYAN | LADOLCE | ALL) over one date range. Read-only.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function loadLibs(root) {
  const lib = (p) => import(pathToFileURL(path.join(root, "src", p)).href);
  // Older commits keep this file under lib/owner/.
  const finance = fs.existsSync(path.join(root, "src/lib/financeMetrics.js")) ? "lib/financeMetrics.js" : "lib/owner/metrics/finance.js";
  const [tx, pay, rec, adv, bor, rollup, payAgg, recAgg, cf, fin, md] = await Promise.all([
    lib("models/Transactions.js"), lib("models/Payable.js"), lib("models/Receivable.js"),
    lib("models/Advance.js"), lib("models/Borrowing.js"),
    lib("lib/accountRollup.js"), lib("lib/payableAggregation.js"), lib("lib/receivableAggregation.js"),
    lib("lib/cashFlowAggregation.js"), lib(finance), lib("lib/masterData/index.js"),
  ]);
  if (md.warmup) await md.warmup();
  return {
    Transactions: tx.default, Payable: pay.default, Receivable: rec.default, Advance: adv.default, Borrowing: bor.default,
    ...rollup, ...payAgg, ...recAgg, ...cf, ...fin,
  };
}

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (rows, k) => r2(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0));

// `entity` is ignored by pre-phase libs (no such option) → they return ALL.
export async function measure(L, { from, to }, entity, { mergeBranchFilter, extended = false }) {
  const out = {};
  const dateMatch = { $gte: new Date(from), $lte: new Date(to) };
  const rev = await L.Transactions.aggregate([
    { $match: mergeBranchFilter(entity, { costType: "Revenue", approvalStatus: { $nin: ["PENDING", "REJECTED"] }, date: dateMatch }) },
    { $group: { _id: "$transactionCategory", total: { $sum: "$amount" } } },
  ]);
  for (const r of rev) out[`revenue.${r._id || "none"}`] = r2(r.total);
  const prof = await L.getBranchProfitability({ from, to, entity });
  out["profitability.revenue"] = prof.totals.revenue;
  out["profitability.expense"] = prof.totals.expense;
  const exp = await L.getExpenseSummary({ from, to, entity, top: 50 });
  out["expenses.total"] = exp.totalExpense;
  if (extended) for (const h of exp.top) out[`expenses.head.${h.category}/${h.subType}`] = r2(h.total);

  const pay = await L.Payable.aggregate(L.buildPayableGroupedStages(L.Transactions.collection.name, { level: 1, from, to, entity }));
  for (const k of ["opening", "movement", "settled", "closing"]) out[`payables.${k}`] = sum(pay, k);
  const rec = await L.Receivable.aggregate(L.buildReceivableGroupedStages(L.Transactions.collection.name, { level: 1, from, to, entity }));
  for (const k of ["opening", "movement", "settled", "closing"]) out[`receivables.${k}`] = sum(rec, k);

  for (const costType of ["Revenue", "Expenses"]) {
    const cfRows = await L.Transactions.aggregate(L.buildCashFlowGroupedStages({ level: 1, costType, from, to, entity }));
    out[`cashflow.${costType}.movement`] = sum(cfRows, "movement");
    out[`cashflow.${costType}.opening`] = sum(cfRows, "opening");
  }
  for (const a of await L.getAccountRollup({ from, to, entity })) {
    for (const k of ["opening", "movement", "settled", "closing"]) out[`account.${a.key}.${k}`] = a[k];
  }

  if (extended) {
    for (const [name, Model] of [["advances", L.Advance], ["borrowings", L.Borrowing]]) {
      const rows = await Model.aggregate([
        { $match: mergeBranchFilter(entity, { isCancelled: { $ne: true }, date: dateMatch }) },
        { $group: { _id: "$direction", total: { $sum: "$amount" } } },
      ]);
      for (const r of rows) out[`${name}.${r._id}`] = r2(r.total);
    }
  }
  return out;
}

export function diffFigures(label, a, b, fail) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (Math.abs((a[k] || 0) - (b[k] || 0)) > 0.011) fail(`${k}: ${label} ${a[k] || 0} vs ${b[k] || 0}`);
  }
}
export const sumFigures = (x, y) =>
  Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((k) => [k, r2((x[k] || 0) + (y[k] || 0))]));

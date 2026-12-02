// Phase 3 (La Dolce entity separation) — read baseline. READ-ONLY.
//
// For 3 ranges × the main aggregation libs it asserts RYAN + LADOLCE = ALL, and that ALL equals
// what the libs returned BEFORE this phase.
//
//   Live compare (rigorous on a live DB — old and new code run seconds apart in one process):
//     git worktree add --detach <dir> <phase-2 commit>   (+ junction <dir>/node_modules → ./node_modules)
//     node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase3-baseline.mjs --compare <dir>
//   Snapshot mode (stores ALL to phase3-baseline.snapshot.json / compares against it later):
//     ... phase3-baseline.mjs --snapshot      then      ... phase3-baseline.mjs
//   Staff keep entering data, so snapshot mode drifts by whatever was entered in between.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OURS = path.resolve(HERE, "../..");
const SNAP = path.join(HERE, "phase3-baseline.snapshot.json");
const args = process.argv.slice(2);
const snapshotMode = args.includes("--snapshot");
const compareRoot = args.includes("--compare") ? path.resolve(args[args.indexOf("--compare") + 1]) : null;

await mongoose.connect(process.env.MONGODB_URI);

async function loadLibs(root) {
  const lib = (p) => import(pathToFileURL(path.join(root, "src", p)).href);
  const [{ default: Transactions }, { default: Payable }, { default: Receivable }, rollup, pay, rec, cf, fin, md] = await Promise.all([
    lib("models/Transactions.js"), lib("models/Payable.js"), lib("models/Receivable.js"),
    lib("lib/accountRollup.js"), lib("lib/payableAggregation.js"), lib("lib/receivableAggregation.js"),
    lib("lib/cashFlowAggregation.js"), lib("lib/owner/metrics/finance.js"), lib("lib/masterData/index.js"),
  ]);
  if (md.warmup) await md.warmup();
  return { Transactions, Payable, Receivable, ...rollup, ...pay, ...rec, ...cf, ...fin };
}

const { mergeBranchFilter } = await import(pathToFileURL(path.join(OURS, "src/lib/entities.js")).href);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (rows, k) => r2(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0));

function ranges() {
  const now = new Date();
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const iso = (d) => d.toISOString();
  return {
    thisMonth: { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(now) },
    lastMonth: { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 1) - 1)) },
    last12Months: { from: iso(new Date(Date.UTC(y - 1, m, now.getUTCDate()))), to: iso(now) },
  };
}

// `entity` is ignored by pre-phase libs (they have no such option) → they return ALL.
async function measure(L, { from, to }, entity) {
  const out = {};
  const rev = await L.Transactions.aggregate([
    { $match: mergeBranchFilter(entity, { costType: "Revenue", approvalStatus: { $nin: ["PENDING", "REJECTED"] }, date: { $gte: new Date(from), $lte: new Date(to) } }) },
    { $group: { _id: "$transactionCategory", total: { $sum: "$amount" } } },
  ]);
  for (const r of rev) out[`revenue.${r._id || "none"}`] = r2(r.total);
  const prof = await L.getBranchProfitability({ from, to, entity });
  out["profitability.revenue"] = prof.totals.revenue;
  out["profitability.expense"] = prof.totals.expense;
  out["expenses.total"] = (await L.getExpenseSummary({ from, to, entity })).totalExpense;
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
  return out;
}

let failures = 0;
const fail = (msg) => { failures++; console.log("  ✗", msg); };
const diff = (label, a, b) => {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (Math.abs((a[k] || 0) - (b[k] || 0)) > 0.011) fail(`${k}: ${label} ${a[k] || 0} vs ${b[k] || 0}`);
  }
};

const NEW = await loadLibs(OURS);
const OLD = compareRoot ? await loadLibs(compareRoot) : null;
const snap = !snapshotMode && !compareRoot ? JSON.parse(fs.readFileSync(SNAP, "utf8")) : null;
const rs = snap ? snap.ranges : ranges();
const result = { takenAt: new Date().toISOString(), ranges: rs, all: {} };

for (const [name, range] of Object.entries(rs)) {
  console.log(`\n${name}  ${range.from.slice(0, 10)} → ${range.to.slice(0, 10)}`);
  const all = await measure(NEW, range, "ALL");
  result.all[name] = all;
  if (snapshotMode) { console.log(`  captured ${Object.keys(all).length} figures`); continue; }

  // ALL now vs before this phase
  if (OLD) {
    let before = await measure(OLD, range, "ALL");
    let now = await measure(NEW, range, "ALL");
    if (JSON.stringify(before) !== JSON.stringify(now)) { // one retry in case an entry landed in between
      before = await measure(OLD, range, "ALL");
      now = await measure(NEW, range, "ALL");
    }
    diff("ALL(new) vs ALL(pre-phase)", now, before);
  } else {
    diff("ALL vs snapshot", all, snap.all[name] || {});
  }

  // RYAN + LADOLCE = ALL
  const [ryan, ld, all2] = [await measure(NEW, range, "RYAN"), await measure(NEW, range, "LADOLCE"), await measure(NEW, range, "ALL")];
  const summed = Object.fromEntries([...new Set([...Object.keys(ryan), ...Object.keys(ld)])].map((k) => [k, r2((ryan[k] || 0) + (ld[k] || 0))]));
  diff("RYAN+LADOLCE vs ALL", summed, all2);
  console.log(`  checked ${Object.keys(all).length} figures; LADOLCE revenue ${ld["profitability.revenue"]}, RYAN revenue ${ryan["profitability.revenue"]}`);
}

if (snapshotMode) {
  fs.writeFileSync(SNAP, JSON.stringify(result, null, 1));
  console.log("\nsnapshot written:", SNAP);
} else {
  console.log(failures ? `\n${failures} mismatches` : "\nphase3-baseline: RYAN + LADOLCE = ALL, and ALL = pre-phase, for every figure");
}
await mongoose.disconnect();
process.exit(failures ? 1 : 0);

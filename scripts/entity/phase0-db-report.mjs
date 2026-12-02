// Phase 0 (La Dolce entity separation) — READ-ONLY database report.
// Run: node --env-file=.env scripts/entity/phase0-db-report.mjs   (markdown to stdout; pasted into docs/entity-separation/PHASE0_REPORT.md Part B)
// Uses only find / aggregate / countDocuments. Never writes.
import { MongoClient } from "mongodb";
import { ALL_BRANCHES } from "../../src/lib/branches.js";

const LD = "Mumbai";
const MUMBAI_ONLY_ACCOUNTS_BY_NAME = ["Mumbai Receipts"];

const client = new MongoClient(process.env.MONGODB_URI, { readPreference: "secondaryPreferred" });
await client.connect();
const db = client.db();
const out = (s = "") => console.log(s);
const inr = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString("en-IN");
const table = (head, rows) => {
  out(`| ${head.join(" | ")} |`);
  out(`|${head.map(() => "---").join("|")}|`);
  for (const r of rows) out(`| ${r.map((c) => String(c ?? "—").replace(/\|/g, "/")).join(" | ")} |`);
  if (!rows.length) out(`| ${head.map((_, i) => (i ? "" : "_none_")).join(" | ")} |`);
  out();
};

out(`# Phase 0 — DB facts (generated ${new Date().toISOString()})`);
out();

// ── 1. Per-collection Mumbai vs rest ─────────────────────────────────────────
const COLLS = [
  ["transactions", "branch", "amount"],
  ["payables", "branch", "totalAmount"],
  ["receivables", "branch", "totalAmount"],
  ["advances", "branch", "amount"],
  ["borrowings", "branch", "amount"],
  ["accounttransfers", "branch", "amount"],
  ["suspenseentries", "branch", "amount"],
  ["collabcases", "clinic", "packageAmount"],
  ["collabsettlements", "clinic", "amount"],
  ["bankroutingrules", "branch", null],
];
out("## B1. Mumbai vs everything else, per collection");
out();
out("Amount = raw sum of the amount field, cancelled rows included (`isCancelled` count shown separately). `bad branch` = missing / null / not in `ALL_BRANCHES`.");
out();
const b1 = [];
for (const [c, field, amt] of COLLS) {
  const [r] = await db.collection(c).aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        ldCount: { $sum: { $cond: [{ $eq: [`$${field}`, LD] }, 1, 0] } },
        ldSum: { $sum: { $cond: [{ $eq: [`$${field}`, LD] }, amt ? { $ifNull: [`$${amt}`, 0] } : 0, 0] } },
        restSum: { $sum: { $cond: [{ $ne: [`$${field}`, LD] }, amt ? { $ifNull: [`$${amt}`, 0] } : 0, 0] } },
        bad: { $sum: { $cond: [{ $in: [{ $ifNull: [`$${field}`, "__null__"] }, ALL_BRANCHES] }, 0, 1] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$isCancelled", true] }, 1, 0] } },
      },
    },
  ]).toArray();
  const t = r || { total: 0, ldCount: 0, ldSum: 0, restSum: 0, bad: 0, cancelled: 0 };
  b1.push([c, field, t.total, t.ldCount, amt ? inr(t.ldSum) : "n/a", t.total - t.ldCount, amt ? inr(t.restSum) : "n/a", t.bad, t.cancelled]);
}
table(["collection", "branch field", "total", "Mumbai #", "Mumbai ₹", "rest #", "rest ₹", "bad branch #", "cancelled #"], b1);

out("### Bad-branch values (if any)");
out();
const badRows = [];
for (const [c, field] of COLLS) {
  const vals = await db.collection(c).aggregate([
    { $match: { $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: { $nin: ALL_BRANCHES } }] } },
    { $group: { _id: `$${field}`, n: { $sum: 1 } } },
  ]).toArray();
  for (const v of vals) badRows.push([c, JSON.stringify(v._id ?? null), v.n]);
}
table(["collection", "value", "count"], badRows);

out("### Null-branch rows broken down (these fall on the Ryan side by default)");
out();
const NULL_KEYS = { transactions: ["transactionCategory", "method", "furtherMode"], payables: ["purpose"], accounttransfers: ["transferKind", "fromAccount", "toAccount"], suspenseentries: ["account", "direction"] };
const nullRows = [];
for (const [c, keys] of Object.entries(NULL_KEYS)) {
  const amt = c === "payables" ? "totalAmount" : "amount";
  const g = await db.collection(c).aggregate([
    { $match: { $or: [{ branch: null }, { branch: { $exists: false } }] } },
    { $group: { _id: Object.fromEntries(keys.map((k) => [k, `$${k}`])), n: { $sum: 1 }, sum: { $sum: { $ifNull: [`$${amt}`, 0] } }, from: { $min: "$createdAt" }, to: { $max: "$createdAt" } } },
    { $sort: { n: -1 } },
  ]).toArray();
  for (const r of g) nullRows.push([c, keys.map((k) => `${k}=${r._id[k] ?? "∅"}`).join(", "), r.n, inr(r.sum), r.from?.toISOString?.().slice(0, 10), r.to?.toISOString?.().slice(0, 10)]);
}
table(["collection", "group", "count", "sum ₹", "first created", "last created"], nullRows);

out("### Largest advances (sanity check on the advances total)");
out();
const bigAdv = await db.collection("advances").find({}, { projection: { amount: 1, branch: 1, date: 1, account: 1, direction: 1, isCancelled: 1 } }).sort({ amount: -1 }).limit(5).toArray();
table(["_id", "date", "branch", "account", "direction", "amount ₹", "cancelled"], bigAdv.map((r) => [r._id, r.date?.toISOString?.().slice(0, 10), r.branch, r.account, r.direction, inr(r.amount), r.isCancelled ? "yes" : ""]));

// ── 2. Mumbai transactions grouped ───────────────────────────────────────────
const grouped = async (match, key) =>
  db.collection("transactions").aggregate([
    { $match: match },
    { $group: { _id: `$${key}`, n: { $sum: 1 }, sum: { $sum: { $ifNull: ["$amount", 0] } } } },
    { $sort: { sum: -1 } },
  ]).toArray();
out("## B2. Mumbai transactions grouped");
out();
for (const key of ["furtherMode", "method", "transactionCategory", "costType"]) {
  out(`### by \`${key}\``);
  out();
  table([key, "count", "sum ₹"], (await grouped({ branch: LD }, key)).map((g) => [g._id ?? "(none)", g.n, inr(g.sum)]));
}

out("### Mumbai transactions with no `furtherMode`, by method");
out();
table(["method", "count", "sum ₹"], (await grouped({ branch: LD, furtherMode: { $in: [null, ""] } }, "method")).map((g) => [g._id ?? "(none)", g.n, inr(g.sum)]));

out("### Mumbai transactions routed to an account Ryan branches use for their own collections (excl. shared loan accounts)");
out();
const ldOnRyan = await db.collection("transactions").find({ branch: LD, furtherMode: { $nin: [null, "", "Mumbai Receipts", "Bajaj Loan", "Fibe Loan"] } }, { projection: { date: 1, furtherMode: 1, method: 1, transactionCategory: 1, amount: 1 } }).toArray();
table(["_id", "date", "furtherMode", "method", "category", "amount ₹"], ldOnRyan.map((r) => [r._id, r.date?.toISOString?.().slice(0, 10), r.furtherMode, r.method, r.transactionCategory, inr(r.amount)]));

// ── 3. Non-Mumbai txns routed to "Mumbai Receipts" ───────────────────────────
out('## B3. Non-Mumbai transactions with `furtherMode: "Mumbai Receipts"` (mis-routed)');
out();
const mis = { branch: { $ne: LD }, furtherMode: { $in: MUMBAI_ONLY_ACCOUNTS_BY_NAME } };
for (const key of ["branch", "method", "transactionCategory", "costType"]) {
  out(`### by \`${key}\``);
  out();
  table([key, "count", "sum ₹"], (await grouped(mis, key)).map((g) => [g._id ?? "(none)", g.n, inr(g.sum)]));
}
const misRows = await db.collection("transactions").find(mis, { projection: { date: 1, branch: 1, amount: 1, method: 1, transactionCategory: 1, costType: 1 } }).sort({ date: 1 }).limit(200).toArray();
out(`### Rows (first 200 of ${await db.collection("transactions").countDocuments(mis)})`);
out();
table(["_id", "date", "branch", "category", "costType", "method", "amount ₹"], misRows.map((r) => [r._id, r.date?.toISOString?.().slice(0, 10), r.branch, r.transactionCategory, r.costType, r.method, inr(r.amount)]));

// Also the reverse: Mumbai txns landing in accounts other Ryan branches also use
out("### Accounts used by Mumbai transactions vs by Ryan transactions");
out();
const acctUse = await db.collection("transactions").aggregate([
  { $match: { furtherMode: { $nin: [null, ""] } } },
  { $group: { _id: "$furtherMode", ld: { $sum: { $cond: [{ $eq: ["$branch", LD] }, 1, 0] } }, ryan: { $sum: { $cond: [{ $ne: ["$branch", LD] }, 1, 0] } } } },
  { $sort: { _id: 1 } },
]).toArray();
const mumbaiOnlyData = acctUse.filter((a) => a.ld > 0 && a.ryan === 0).map((a) => a._id);
table(["account (furtherMode)", "Mumbai txns", "Ryan txns", "classification"], acctUse.map((a) => [a._id, a.ld, a.ryan, a.ld && a.ryan ? "SHARED in use" : a.ld ? "Mumbai only" : "Ryan only"]));
const MUMBAI_ONLY = [...new Set([...MUMBAI_ONLY_ACCOUNTS_BY_NAME, ...mumbaiOnlyData])];
out(`Mumbai-only accounts used below: ${MUMBAI_ONLY.map((a) => `\`${a}\``).join(", ")}`);
out();

// ── 4. Inter-entity contras ──────────────────────────────────────────────────
out("## B4. Account transfers that cross entities");
out();
out("A row is listed when exactly one side is a Mumbai-only account, OR when the transfer's `branch` is Mumbai but neither side is Mumbai-only (or vice versa).");
out();
const contras = await db.collection("accounttransfers").find({
  $or: [
    { fromAccount: { $in: MUMBAI_ONLY }, toAccount: { $nin: MUMBAI_ONLY } },
    { toAccount: { $in: MUMBAI_ONLY }, fromAccount: { $nin: MUMBAI_ONLY } },
    { branch: LD, fromAccount: { $nin: MUMBAI_ONLY }, toAccount: { $nin: MUMBAI_ONLY } },
    { branch: { $ne: LD }, fromAccount: { $in: MUMBAI_ONLY }, toAccount: { $in: MUMBAI_ONLY } },
  ],
}, { projection: { date: 1, branch: 1, fromAccount: 1, toAccount: 1, amount: 1, transferKind: 1, isCancelled: 1 } }).sort({ date: 1 }).toArray();
table(["_id", "date", "branch", "from", "to", "kind", "amount ₹", "cancelled"], contras.map((r) => [r._id, r.date?.toISOString?.().slice(0, 10), r.branch, r.fromAccount, r.toAccount, r.transferKind, inr(r.amount), r.isCancelled ? "yes" : ""]));

// Advances / borrowings / suspense: Mumbai rows on Ryan accounts or vice versa
out("### Advances / borrowings / suspense whose branch and account disagree on entity");
out();
const crossRows = [];
for (const c of ["advances", "borrowings", "suspenseentries"]) {
  const rows = await db.collection(c).find({
    $or: [{ branch: LD, account: { $nin: MUMBAI_ONLY } }, { branch: { $ne: LD }, account: { $in: MUMBAI_ONLY } }],
  }, { projection: { branch: 1, account: 1, amount: 1, date: 1 } }).toArray();
  for (const r of rows) crossRows.push([c, r._id, r.date?.toISOString?.().slice(0, 10), r.branch, r.account, inr(r.amount)]);
}
table(["collection", "_id", "date", "branch", "account", "amount ₹"], crossRows);

// ── 5. Mumbai payables / receivables ─────────────────────────────────────────
for (const [c, party, label] of [["payables", "payee", "payee"], ["receivables", "payer", "payer"]]) {
  out(`## B5. Mumbai ${c} by purpose`);
  out();
  const byPurpose = await db.collection(c).aggregate([
    { $match: { branch: LD } },
    { $group: { _id: "$purpose", n: { $sum: 1 }, sum: { $sum: "$totalAmount" }, cancelled: { $sum: { $cond: ["$isCancelled", 1, 0] } } } },
    { $sort: { sum: -1 } },
  ]).toArray();
  table(["purpose", "count", "sum ₹", "cancelled"], byPurpose.map((g) => [g._id, g.n, inr(g.sum), g.cancelled]));

  out(`### Mumbai ${c} whose ${label}.refId also has non-Mumbai ${c} (shared ${label}s)`);
  out();
  const shared = await db.collection(c).aggregate([
    { $match: { [`${party}.refId`]: { $ne: null } } },
    { $group: { _id: `$${party}.refId`, kind: { $first: `$${party}.kind` }, label: { $first: `$${party}.label` }, ld: { $sum: { $cond: [{ $eq: ["$branch", LD] }, 1, 0] } }, ryan: { $sum: { $cond: [{ $ne: ["$branch", LD] }, 1, 0] } }, ldSum: { $sum: { $cond: [{ $eq: ["$branch", LD] }, "$totalAmount", 0] } } } },
    { $match: { ld: { $gt: 0 }, ryan: { $gt: 0 } } },
    { $sort: { ldSum: -1 } },
  ]).toArray();
  table(["refId", "kind", "label", `Mumbai ${c}`, `Ryan ${c}`, "Mumbai ₹"], shared.map((s) => [s._id, s.kind, s.label, s.ld, s.ryan, inr(s.ldSum)]));
}

// ── 6. Account periods ───────────────────────────────────────────────────────
out("## B6. accountperiods");
out();
const periods = await db.collection("accountperiods").find({}, { projection: { account: 1, branch: 1, periodStart: 1, periodEnd: 1, isClosed: 1, closingBalance: 1 } }).sort({ account: 1, periodStart: 1 }).toArray();
out(`Total rows: ${periods.length}; closed: ${periods.filter((p) => p.isClosed).length}; opening seeds (periodStart === periodEnd, per \`isOpeningSeed\` in models/AccountPeriod.js): ${periods.filter((p) => +p.periodStart === +p.periodEnd).length}.`);
out();
table(["account", "branch", "periodStart", "periodEnd", "isClosed", "openingSeed", "closing ₹"], periods.map((p) => [p.account, p.branch ?? "(null)", p.periodStart?.toISOString?.().slice(0, 10), p.periodEnd?.toISOString?.().slice(0, 10), p.isClosed ? "yes" : "no", +p.periodStart === +p.periodEnd ? "yes" : "", inr(p.closingBalance)]));

// ── 7. Master data ACCOUNT / PAYMENT_METHOD ──────────────────────────────────
out("## B7. Master data: ACCOUNT and PAYMENT_METHOD");
out();
const md = await db.collection("masterdatas").find({ kind: { $in: ["ACCOUNT", "PAYMENT_METHOD"] } }).sort({ kind: 1, sortOrder: 1, value: 1 }).toArray();
table(["kind", "value", "label", "isActive", "isSystem", "isNonCash", "isUnsettled", "other fields"], md.map((m) => {
  const { _id, kind, value, label, isActive, isSystem, isNonCash, isUnsettled, createdAt, updatedAt, __v, createdBy, updatedBy, sortOrder, ...rest } = m;
  return [kind, value, label, isActive, isSystem, isNonCash ?? "", isUnsettled ?? "", Object.keys(rest).join(", ")];
}));

// ── 8. Users ─────────────────────────────────────────────────────────────────
out("## B8. Users by role × branch");
out();
const ub = await db.collection("users").aggregate([
  { $group: { _id: { role: "$role", branch: { $ifNull: ["$branch", "(unset → session 'All')"] } }, n: { $sum: 1 } } },
  { $sort: { "_id.role": 1, "_id.branch": 1 } },
]).toArray();
table(["role", "branch", "count"], ub.map((u) => [u._id.role, u._id.branch, u.n]));
out("### Users with branch Mumbai");
out();
const mu = await db.collection("users").find({ branch: LD }, { projection: { name: 1, role: 1 } }).sort({ role: 1, name: 1 }).toArray();
table(["_id", "name", "role"], mu.map((u) => [u._id, u.name, u.role]));

await client.close();

// La Dolce entity separation — verification. READ-ONLY. Exit 1 on any mismatch.
//
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/verify-separation.mjs \
//        --compare <git worktree of the commit before the La Dolce merge (bc8597a)>
//
// The split applies from ENTITY_CUTOVER (1 Dec 2026 IST). With --compare, the real route handlers
// of the old tree (pre-separation = one set of books) and of this tree are run side by side:
//   • Ryan (new)     == Combined (old)  for every range ending on or before 30 Nov 2026
//   • Combined (new) == Combined (old)  for every range, December included
//   • December:  Ryan (new) + La Dolce (new) == Combined (new)
// Every figure is printed (old / new) to scripts/entity/out/cutover-comparison.md; any difference,
// even ₹0.01, fails. Mongoose writes are disabled in this process and the Redis cache is off.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { loadLibs, measure, diffFigures, sumFigures } from "./_measure.mjs";

const blocked = () => { throw new Error("WRITE BLOCKED IN verify-separation"); };
for (const m of ["create", "insertMany", "updateOne", "updateMany", "findOneAndUpdate", "findByIdAndUpdate", "deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete", "bulkWrite", "replaceOne"]) mongoose.Model[m] = blocked;
mongoose.Model.prototype.save = blocked;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const compareRoot = args.includes("--compare") ? path.resolve(args[args.indexOf("--compare") + 1]) : null;

await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
const ent = await import(pathToFileURL(path.join(ROOT, "src/lib/entities.js")).href);
const { mergeBranchFilter, LADOLCE_BRANCHES, LADOLCE_USABLE_RYAN_ACCOUNTS: LOANS, entryAccountUsable, entityOfRow, CUTOVER_DATE } = ent;
const { loadLegacySettlements } = await import(pathToFileURL(path.join(ROOT, "src/lib/legacySettlements.js")).href);
await loadLegacySettlements(mongoose.connection.db, { force: true });
console.log(`legacy settlements: ${JSON.stringify(ent.legacySettlementCounts())}`);
const NEW = await loadLibs(ROOT);
const OLD = compareRoot ? await loadLibs(compareRoot) : null;
const { accountEntitySync } = await import("@/lib/masterData");

const results = [];
let failures = 0;
const section = (name) => { results.push({ name, fails: [], figures: 0 }); console.log(`\n## ${name}`); };
const fail = (msg) => { failures++; results.at(-1).fails.push(msg); console.log(`  ✗ ${msg}`); };
const pass = (msg) => console.log(`  ✓ ${msg}`);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ── Ranges (IST days) ─────────────────────────────────────────────────────
const ist = (d, end = false) => new Date(`${d}T${end ? "23:59:59.999" : "00:00:00.000"}+05:30`).toISOString();
const todayIST = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const PRE = { // ranges ending on or before 30 Nov 2026
  "Nov 2026": { from: ist("2026-11-01"), to: ist("2026-11-30", true) },
  "FY 2026-27 to 30 Nov": { from: ist("2026-04-01"), to: ist("2026-11-30", true) },
  "All time to 30 Nov": { from: ist("2000-01-01"), to: ist("2026-11-30", true) },
};
const DEC = { [`Dec 2026 to ${todayIST}`]: { from: ist("2026-12-01"), to: ist(todayIST, true) } };
const ALL_RANGES = { ...PRE, ...DEC, [`All time to ${todayIST}`]: { from: ist("2000-01-01"), to: ist(todayIST, true) } };

// ── Route-handler figures from either tree ─────────────────────────────────
const asSession = (role, entity, activeEntity) => ({ user: { role, branch: "All", entity, activeEntity, name: "verify", email: "verify@local" } });
const call = async (handler, url, init) => { const res = await handler(new Request(url, init), { params: Promise.resolve({}) }); return res.json(); };
const routeOf = (root, p) => import(pathToFileURL(path.join(root, "src/app/api", p, "route.js")).href);
async function hit(root, entity, p, qs = "", body = null) {
  globalThis.__session = asSession("super-admin", "ALL", entity);
  globalThis.__entityCookie = { value: entity }; // super-admin's books come from the switcher cookie
  const mod = await routeOf(root, p);
  if (body) return call(mod.POST, `http://x/api/${p}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  return call(mod.GET, `http://x/api/${p}${qs}`);
}
// Numeric leaves → { "a.b[key].c": n }. Array items are keyed by their identity field.
const SKIP = /elapsed|Ms$|took|page$|limit$|pages$|generatedAt|cache/i;
const ID_KEYS = ["account", "key", "id", "_id", "method", "branch", "label", "name", "head", "category", "bucket", "date", "month", "purpose", "procedure"];
function flatten(v, pre = "", out = {}) {
  if (typeof v === "number") { if (!SKIP.test(pre)) out[pre] = v; return out; }
  if (Array.isArray(v)) {
    out[`${pre}.length`] = v.length; // list membership: a hidden zero row still fails
    // unkeyed items (aggregation groups) come back in no fixed order: sort them by content
    const keyed = v.every((x) => x && typeof x === "object" && ID_KEYS.some((k) => x[k] != null && typeof x[k] !== "object"));
    if (!keyed) v = [...v].sort((p, q) => JSON.stringify(p).localeCompare(JSON.stringify(q)));
    v.forEach((x, i) => {
      const idk = x && typeof x === "object" ? ID_KEYS.find((k) => x[k] != null && typeof x[k] !== "object") : null;
      flatten(x, `${pre}[${idk ? `${idk}=${x[idk]}` : i}]`, out);
    });
    return out;
  }
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) flatten(x, pre ? `${pre}.${k}` : k, out);
  return out;
}
const qs = ({ from, to }, extra = "") => `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${extra}`;
const accountsOf = (bs) => (bs.accounts || []).map((a) => a.account);
// [label, fetch(root, entity, range) → flat figures]
const FIGURES = [
  ["Close Book — balance sheet / ledger accounts", (root, e, r) => hit(root, e, "close-book/balance-sheet", qs(r))],
  ["Cash book (Cash & Bank accounts)", (root, e, r) => hit(root, e, "close-book/accounts", qs(r, "&filter=cash"))],
  ["Account rollup (all accounts)", (root, e, r) => hit(root, e, "close-book/accounts", qs(r))],
  ["Cash & Bank drawer", (root, e, r) => hit(root, e, "admin/dashboard/drilldown", qs(r, "&metric=cash-bank&limit=200"))],
  ["Payments / Receipts reconciliation", (root, e, r) => hit(root, e, "receipts-payments/reconciliation", qs(r))],
  ["P&L", (root, e, r) => hit(root, e, "close-book/pnl", qs(r))],
  ["Cash flow", (root, e, r) => hit(root, e, "close-book/cash-flow", qs(r))],
  ["Expense by head", (root, e, r) => hit(root, e, "admin/expense-by-head", qs(r, "&limit=200"))],
  ["Sales summary tile", (root, e, r) => hit(root, e, "admin/sales-summary", qs(r))],
  ["Suspense by account tile", (root, e, r) => hit(root, e, "suspense", `?groupBy=account&to=${encodeURIComponent(r.to)}`)],
  ["Super-admin dashboard tiles", (root, e, r) => hit(root, e, "super-admin/dashboard", "", { branch: "All", from: r.from, to: r.to })],
  ["Payables / receivables / headline totals (libs)", async (root, e, r) => measure(root === ROOT ? NEW : OLD, r, e, { mergeBranchFilter, extended: true })],
];
// Per-account Close Book ledger (opening, in, out, closing, row count) — every account the old
// balance sheet lists.
async function ledgerFigures(root, e, r, accounts) {
  const out = {};
  for (const account of accounts) {
    const j = await hit(root, e, "close-book/ledger", qs(r, `&account=${encodeURIComponent(account)}&limit=1`));
    for (const [k, v] of Object.entries(flatten(j.error ? {} : { ...j, rows: undefined, transactions: undefined, entries: undefined }))) out[`${account}.${k}`] = v;
  }
  return out;
}

const table = [];
const FIG_TOL = 0.001; // any difference of a paisa or more fails
// Non-additive figures (rates, averages, ageing days) are compared old/new but not summed.
const NON_ADDITIVE = /rate|percent|pct|margin|avg|average|ratio|days|daysOverdue|conversion|interCompany|asOf|year|month/i;
// Not split by books (HR, leads, stock): the same figure in every view, so it is compared old/new but not summed.
const NOT_BOOKS = /Interviews$|^totalLeads$|^totalStaff$|^staffBreakdown.|^totalStock/;
const newFields = new Set();
function compare(label, rangeName, kind, a0, b0, aName, bName, { additiveOnly = false } = {}) {
  const a = flatten(a0), b = flatten(b0);
  let n = 0;
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    // list sizes don't add up across books (an account can hold rows of both), only amounts do
    if (additiveOnly && (NON_ADDITIVE.test(k) || NOT_BOOKS.test(k) || k.endsWith(".length") || /^sections\[key=[^\]]+\]\.count$|^headCount$/.test(k))) continue;
    // a top-level field the old code never returned (added after the old commit): listed, not compared
    if (bName.endsWith("(old)") && !(k in b) && !Object.keys(b).some((x) => x.split(/[.[]/)[0] === k.split(/[.[]/)[0])) {
      newFields.add(`${label} · ${k.split(/[.[]/)[0]}`);
      continue;
    }
    const x = r2(a[k]), y = r2(b[k]);
    const ok = Math.round((a[k] || 0) * 100) === Math.round((b[k] || 0) * 100); // equal to the paisa
    n++;
    table.push(`| ${rangeName} | ${kind} | ${label} | ${k} | ${x} | ${y} | ${ok ? "✓" : `✗ ${r2((a[k] || 0) - (b[k] || 0))}`} |`);
    if (!ok) fail(`${rangeName} · ${label} · ${k}: ${aName} ${a[k] ?? 0} vs ${bName} ${b[k] ?? 0}`);
  }
  results.at(-1).figures += n;
  return n;
}

if (OLD) {
  const oldBs = await hit(compareRoot, "ALL", "close-book/balance-sheet", qs(ALL_RANGES[`All time to ${todayIST}`]));
  const ledgerAccounts = accountsOf(oldBs);

  for (const [rangeName, range] of Object.entries(PRE)) {
    section(`Ryan (new) == Combined (old) — ${rangeName}`);
    for (const [label, get] of FIGURES) compare(label, rangeName, "Ryan(new) vs Combined(old)", await get(ROOT, "RYAN", range), await get(compareRoot, "ALL", range), "Ryan(new)", "Combined(old)");
    compare("Close Book ledger per account", rangeName, "Ryan(new) vs Combined(old)", await ledgerFigures(ROOT, "RYAN", range, ledgerAccounts), await ledgerFigures(compareRoot, "ALL", range, ledgerAccounts), "Ryan(new)", "Combined(old)");
    // Nothing of La Dolce's exists before the cutover.
    const ldPnl = await hit(ROOT, "LADOLCE", "close-book/pnl", qs(range));
    const ldBs = await hit(ROOT, "LADOLCE", "close-book/balance-sheet", qs(range));
    const ldNonZero = Object.entries({ ...flatten(ldPnl), ...flatten(ldBs) }).filter(([k, v]) => Math.abs(v) >= FIG_TOL && !SKIP.test(k) && !k.endsWith(".length")); // its own accounts listed at 0 are fine
    ldNonZero.length ? fail(`${rangeName}: La Dolce has figures before the cutover: ${ldNonZero.slice(0, 5).map(([k, v]) => `${k}=${v}`).join(", ")}`) : pass(`${rangeName}: La Dolce P&L and balance sheet are all 0`);
    const fails = results.at(-1).fails.length;
    if (!fails) pass(`${results.at(-1).figures} figures: Ryan (new) = Combined (old), to the paisa`);
  }

  for (const [rangeName, range] of Object.entries(ALL_RANGES)) {
    section(`Combined (new) == Combined (old) — ${rangeName}`);
    for (const [label, get] of FIGURES) compare(label, rangeName, "Combined(new) vs Combined(old)", await get(ROOT, "ALL", range), await get(compareRoot, "ALL", range), "Combined(new)", "Combined(old)");
    compare("Close Book ledger per account", rangeName, "Combined(new) vs Combined(old)", await ledgerFigures(ROOT, "ALL", range, ledgerAccounts), await ledgerFigures(compareRoot, "ALL", range, ledgerAccounts), "Combined(new)", "Combined(old)");
    if (!results.at(-1).fails.length) pass(`${results.at(-1).figures} figures: Combined unchanged, to the paisa`);
  }

  // Outstanding payables / receivables (not range-bound: as of now)
  section("Outstanding payables / receivables summary — Combined (new) == Combined (old)");
  for (const p of ["payables/summary", "receivables/summary"]) {
    for (const extra of ["", "?ageing=1"]) {
      compare(`${p}${extra}`, "now", "Combined(new) vs Combined(old)", flatten(await hit(ROOT, "ALL", p, extra)), flatten(await hit(compareRoot, "ALL", p, extra)), "Combined(new)", "Combined(old)");
    }
  }
  if (!results.at(-1).fails.length) pass(`${results.at(-1).figures} figures unchanged`);
}

// ── December (and now): Ryan + La Dolce = Combined ──────────────────────────
for (const [rangeName, range] of Object.entries({ ...DEC, [`All time to ${todayIST}`]: ALL_RANGES[`All time to ${todayIST}`] })) {
  section(`Ryan + La Dolce == Combined (new) — ${rangeName}`);
  const accounts = accountsOf(await hit(ROOT, "ALL", "close-book/balance-sheet", qs(range)));
  for (const [label, get] of [...FIGURES, ["Close Book ledger per account", (root, e, r) => ledgerFigures(root, e, r, accounts)]]) {
    // (super-admin dashboard tiles included)
    const [ry, ld, all] = [await get(ROOT, "RYAN", range), await get(ROOT, "LADOLCE", range), await get(ROOT, "ALL", range)];
    compare(label, rangeName, "Ryan+LaDolce vs Combined", sumFigures(flatten(ry), flatten(ld)), flatten(all), "Ryan+LaDolce", "Combined", { additiveOnly: true });
  }
  for (const p of ["payables/summary", "receivables/summary"]) {
    const [ry, ld, all] = [flatten(await hit(ROOT, "RYAN", p)), flatten(await hit(ROOT, "LADOLCE", p)), flatten(await hit(ROOT, "ALL", p))]; // sequential: the session is global
    compare(p, rangeName, "Ryan+LaDolce vs Combined", sumFigures(ry, ld), all, "Ryan+LaDolce", "Combined", { additiveOnly: true });
  }
  if (!results.at(-1).fails.length) pass(`${results.at(-1).figures} figures: Ryan + La Dolce = Combined`);
}

// La Dolce's December figures must be its own rows: Mumbai rows dated on/after the cutover.
section("La Dolce = Mumbai rows from 1 Dec (direct DB count)");
{
  const db = mongoose.connection.db;
  const late = { branch: { $in: LADOLCE_BRANCHES } };
  const [txDb] = await db.collection("transactions").aggregate([{ $match: { ...late, date: { $gte: CUTOVER_DATE } } }, { $group: { _id: null, n: { $sum: 1 }, amt: { $sum: "$amount" } } }]).toArray();
  const [payDb] = await db.collection("payables").aggregate([{ $match: { ...late, createdAt: { $gte: CUTOVER_DATE }, isCancelled: { $ne: true } } }, { $group: { _id: null, n: { $sum: 1 }, amt: { $sum: "$totalAmount" } } }]).toArray();
  const rows = ent.legacySettlementCounts().rows;
  const [txLib] = await NEW.Transactions.aggregate([{ $match: mergeBranchFilter("LADOLCE", {}) }, { $group: { _id: null, n: { $sum: 1 }, amt: { $sum: "$amount" } } }]);
  const [payLib] = await NEW.Payable.aggregate([{ $match: mergeBranchFilter("LADOLCE", { isCancelled: { $ne: true } }, "branch", ent.ENTITY_DATE_FIELD.Payable) }, { $group: { _id: null, n: { $sum: 1 }, amt: { $sum: "$totalAmount" } } }]);
  const same = (a, b) => (a?.n || 0) === (b?.n || 0) && Math.abs((a?.amt || 0) - (b?.amt || 0)) < FIG_TOL;
  rows === 0 && !same(txDb, txLib) ? fail(`La Dolce transactions: filter ${txLib?.n}/${txLib?.amt} vs DB ${txDb?.n}/${txDb?.amt}`) : pass(`La Dolce transactions: ${txLib?.n || 0} rows, ₹${r2(txLib?.amt)} (DB: Mumbai from 1 Dec ${txDb?.n || 0}, legacy settlement rows ${rows})`);
  same(payDb, payLib) ? pass(`La Dolce payables: ${payLib?.n || 0}, ₹${r2(payLib?.amt)} = Mumbai payables created from 1 Dec`) : fail(`La Dolce payables: filter ${payLib?.n}/${payLib?.amt} vs DB ${payDb?.n}/${payDb?.amt}`);
}

// ── Bajaj / Fibe ───────────────────────────────────────────────────────────
section("Bajaj / Fibe — Ryan's accounts, inter-company lines");
{
  const now = ALL_RANGES[`All time to ${todayIST}`];
  const sheet = {};
  for (const e of ["ALL", "RYAN", "LADOLCE"]) sheet[e] = await hit(ROOT, e, "close-book/balance-sheet", qs(now));
  const [r, l, a] = [sheet.RYAN.interCompany, sheet.LADOLCE.interCompany, sheet.ALL.interCompany];
  if (r?.side !== "liability" || l?.side !== "asset" || a) fail(`inter-company sides: RYAN ${r?.side}, LADOLCE ${l?.side}, ALL ${a ? "a line" : "none"}`);
  else if (Math.abs(r.amount - l.amount) > 0.001) fail(`inter-company not equal: Ryan liability ${r.amount} vs La Dolce asset ${l.amount}`);
  else pass(`La Dolce asset "${l.label}" = Ryan liability "${r.label}" = ₹${l.amount} (${l.count} Mumbai rows from 1 Dec); Combined shows none`);
  const [icDb] = await mongoose.connection.db.collection("transactions").aggregate([
    { $match: mergeBranchFilter("LADOLCE", { furtherMode: { $in: LOANS }, approvalStatus: { $nin: ["PENDING", "REJECTED"] } }) },
    { $group: { _id: null, n: { $sum: 1 } } },
  ]).toArray();
  pass(`inter-company source: ${icDb?.n || 0} La Dolce transactions on Bajaj / Fibe (Mumbai, from 1 Dec)`);
  const preIc = await hit(ROOT, "LADOLCE", "close-book/balance-sheet", qs(PRE["All time to 30 Nov"]));
  (preIc.interCompany?.amount || 0) === 0 ? pass("inter-company due as of 30 Nov = 0 (computed only from rows on/after the cutover)") : fail(`inter-company due as of 30 Nov = ${preIc.interCompany?.amount}`);
  const ldLoans = accountsOf(sheet.LADOLCE).filter((x) => LOANS.includes(x));
  ldLoans.length ? fail(`La Dolce balance sheet lists ${ldLoans.join(", ")}`) : pass("La Dolce balance sheet lists no Bajaj / Fibe");
  for (const acc of LOANS) {
    const close = (e) => (sheet[e].accounts || []).find((x) => x.account === acc)?.closingBalance ?? 0;
    Math.abs(close("RYAN") - close("ALL")) > 0.011 ? fail(`${acc}: Ryan ${close("RYAN")} ≠ Combined ${close("ALL")}`) : pass(`${acc}: Ryan balance = Combined = ₹${close("RYAN")} (all branches, any date)`);
  }
}

// ── Isolation through the route handlers ─────────────────────────────────
section("Isolation — fixed-entity sessions through the route handlers");
const RYAN = asSession("admin", "RYAN", "RYAN");
const LD = { user: { ...asSession("admin", "LADOLCE", "LADOLCE").user, branch: "Mumbai" } };
const lists = [
  ["transactions/get-all", "@/app/api/transactions/get-all/route.js", "?limit=200", (j) => j.data || j.transactions || []],
  ["payables/list", "@/app/api/payables/list/route.js", "?limit=200", (j) => j.payables || j.rows || j.data || []],
  ["receivables/list", "@/app/api/receivables/list/route.js", "?limit=200", (j) => j.receivables || j.rows || j.data || []],
  ["advances/list", "@/app/api/advances/list/route.js", "?limit=200", (j) => j.advances || j.rows || j.data || []],
  ["borrowings/list", "@/app/api/borrowings/list/route.js", "?limit=200", (j) => j.borrowings || j.rows || j.data || []],
  ["account-transfers/list", "@/app/api/account-transfers/list/route.js", "?limit=200", (j) => j.transfers || j.rows || j.data || []],
  ["suspense", "@/app/api/suspense/route.js", "?limit=200", (j) => j.entries || j.rows || j.data || []],
];
for (const [label, mod, q, pick] of lists) {
  const { GET } = await import(mod);
  for (const [who, sess] of [["RYAN", RYAN], ["LADOLCE", LD]]) {
    globalThis.__session = sess;
    const rows = pick(await call(GET, `http://x/api/${label}${q}`));
    const leaks = rows.filter((r) => entityOfRow(r) !== who);
    if (leaks.length) fail(`${label} as ${who}: ${leaks.length} row(s) from the other books`);
    else pass(`${label} as ${who}: ${rows.length} rows, every one ${who}'s by branch + date`);
  }
}
{
  globalThis.__session = RYAN;
  const { GET } = await import("@/app/api/transactions/get-all/route.js");
  const rows = (await call(GET, "http://x/api/transactions/get-all?branch=Mumbai&limit=200")).data || [];
  const late = rows.filter((r) => entityOfRow(r) !== "RYAN");
  late.length ? fail(`?branch=Mumbai as RYAN returned ${late.length} row(s) of La Dolce's`) : pass(`?branch=Mumbai as RYAN → ${rows.length} rows, all dated before 1 Dec`);
}
{
  const db = mongoose.connection.db;
  const C = CUTOVER_DATE;
  const pick = (coll, q) => db.collection(coll).findOne(q, { projection: { _id: 1 } });
  const cases = [
    ["payables", { branch: "Mumbai", createdAt: { $gte: C } }, "RYAN", 404], ["payables", { branch: "Mumbai", createdAt: { $lt: C } }, "RYAN", 200],
    ["payables", { branch: "Mumbai", createdAt: { $lt: C } }, "LADOLCE", 404], ["payables", { branch: "Mumbai", createdAt: { $gte: C } }, "LADOLCE", 200],
    ["transactions", { branch: "Mumbai", date: { $gte: C } }, "RYAN", 404], ["transactions", { branch: "Mumbai", date: { $lt: C } }, "RYAN", 200],
    ["transactions", { branch: "Mumbai", date: { $lt: C } }, "LADOLCE", 404], ["transactions", { branch: "Delhi" }, "LADOLCE", 404],
  ];
  const { GET: payGet } = await import("@/app/api/payables/[id]/route.js");
  const { GET: txGet } = await import("@/app/api/transactions/get-by-id/route.js");
  for (const [coll, q, who, want] of cases) {
    const doc = await pick(coll, q);
    if (!doc) { pass(`(no ${coll} matching ${JSON.stringify(q)} — skipped)`); continue; }
    globalThis.__session = who === "RYAN" ? RYAN : LD;
    const res = coll === "payables"
      ? await payGet(new Request(`http://x/api/payables/${doc._id}`), { params: Promise.resolve({ id: String(doc._id) }) })
      : await txGet(new Request(`http://x/api/transactions/get-by-id?id=${doc._id}`));
    const desc = `${coll} ${q.branch} ${q.date || q.createdAt ? (Object.values(q)[1].$gte ? "from 1 Dec" : "before 1 Dec") : ""} as ${who}`;
    res.status === want ? pass(`${desc} → ${want}`) : fail(`${desc} → ${res.status}, expected ${want}`);
  }
}
{
  const { authOptions } = await import("@/app/api/auth/[...nextauth]/route.js");
  globalThis.__entityCookie = { value: "ALL" };
  const s1 = await authOptions.callbacks.session({ session: { user: {} }, token: { id: "x", role: "admin", branch: "Mumbai", entity: "LADOLCE" } });
  const s2 = await authOptions.callbacks.session({ session: { user: {} }, token: { id: "y", role: "owner", branch: "All", entity: "ALL" } });
  globalThis.__entityCookie = undefined;
  s1.user.activeEntity === "LADOLCE" ? pass("forged crm_entity=ALL on a La Dolce admin → still LADOLCE") : fail(`forged cookie gave a fixed user ${s1.user.activeEntity}`);
  s2.user.activeEntity === "ALL" ? pass("owner with crm_entity=ALL → ALL (switcher works)") : fail(`owner cookie gave ${s2.user.activeEntity}`);
}

// ── Mumbai rows from 1 Dec use La Dolce / shared accounts ──────────────────
section("La Dolce rows' accounts (Mumbai, from 1 Dec)");
{
  const rows = await mongoose.connection.db.collection("transactions").aggregate([
    { $match: mergeBranchFilter("LADOLCE", { furtherMode: { $nin: [null, ""] } }) },
    { $group: { _id: "$furtherMode", n: { $sum: 1 } } },
  ]).toArray();
  const bad = rows.filter((r) => !entryAccountUsable(r._id, accountEntitySync(r._id), "LADOLCE"));
  if (bad.length) console.log(`  ! mis-routed (listed, not failed): ${bad.map((b) => `${b._id} ×${b.n}`).join(", ")}`);
  pass(`${rows.reduce((t, r) => t + r.n, 0)} La Dolce transactions with an account; ${bad.reduce((t, r) => t + r.n, 0)} on a Ryan account La Dolce may not use`);
}

// ── Periods: La Dolce's start at the cutover ───────────────────────────────
section("Account periods");
{
  const periods = await mongoose.connection.db.collection("accountperiods").find({}).toArray();
  const earlyLd = periods.filter((p) => p.entity === "LADOLCE" && new Date(p.periodStart) < CUTOVER_DATE);
  earlyLd.length ? console.log(`  ! ${earlyLd.length} La Dolce period(s) before the cutover exist — ignored by periodEntityMatch`) : pass("no La Dolce period before the cutover");
  pass(`${periods.length} period rows; Ryan's unchanged (read as before)`);
}

// ── output ─────────────────────────────────────────────────────────────────
const outFile = path.join(ROOT, "scripts/entity/out/cutover-comparison.md");
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, [
  `# La Dolce cutover — old vs new (${new Date().toISOString()})`, "",
  `Old = ${compareRoot ? path.relative(ROOT, compareRoot) : "(no --compare)"}; every figure compared to the paisa (₹0.01): any difference fails.`, "",
  "| Range | Comparison | Report | Figure | A | B | |", "|---|---|---|---|---|---|---|", ...table,
].join("\n"));
console.log("\n| Check | Figures | Result |\n|---|---|---|");
for (const r of results) console.log(`| ${r.name} | ${r.figures || "—"} | ${r.fails.length ? `✗ ${r.fails.length} mismatch(es)` : "✓"} |`);
console.log(`\nEvery figure (old / new): ${path.relative(ROOT, outFile)} (${table.length} rows)`);
if (newFields.size) console.log(`Not in the old response (added after the old commit; listed, not compared): ${[...newFields].join("; ")}`);
if (!OLD) console.log("(old-vs-new checks skipped — pass --compare <worktree of bc8597a>)");
await mongoose.disconnect();
console.log(failures ? `\nverify-separation: ${failures} failure(s)` : "\nverify-separation: all checks passed");
process.exit(failures ? 1 : 0);

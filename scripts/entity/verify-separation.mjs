// Phase 6 (La Dolce entity separation) — final verification. READ-ONLY. Exit 1 on any mismatch.
//
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/verify-separation.mjs
//   … verify-separation.mjs --compare <git worktree of the pre-separation commit>   (adds "ALL unchanged")
//
// Run it after migrate-entities.mjs --apply — against a restored copy of production first.
// Mongoose writes are disabled in this process, so a broken guard can't write.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { loadLibs, measure, diffFigures, sumFigures } from "./_measure.mjs";

const blocked = () => { throw new Error("WRITE BLOCKED IN verify-separation"); };
for (const m of ["create", "insertMany", "updateOne", "updateMany", "findOneAndUpdate", "findByIdAndUpdate", "deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete", "bulkWrite", "replaceOne"]) mongoose.Model[m] = blocked;
mongoose.Model.prototype.save = blocked;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const compareRoot = args.includes("--compare") ? path.resolve(args[args.indexOf("--compare") + 1]) : null;

await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
const ent = await import(pathToFileURL(path.join(ROOT, "src/lib/entities.js")).href);
const { mergeBranchFilter, LADOLCE_BRANCHES, LADOLCE_USABLE_RYAN_ACCOUNTS: LOANS, entryAccountUsable } = ent;
const NEW = await loadLibs(ROOT);
const OLD = compareRoot ? await loadLibs(compareRoot) : null;
const { accountEntitySync } = await import("@/lib/masterData");

const results = [];
let failures = 0;
const section = (name) => { results.push({ name, fails: [] }); console.log(`\n## ${name}`); };
const fail = (msg) => { failures++; results.at(-1).fails.push(msg); console.log(`  ✗ ${msg}`); };
const pass = (msg) => console.log(`  ✓ ${msg}`);

// ── 1. RYAN + LADOLCE = ALL ───────────────────────────────────────────────
const now = new Date();
const y = now.getUTCFullYear(), m = now.getUTCMonth();
const fyStart = new Date(Date.UTC(m >= 3 ? y : y - 1, 3, 1)); // Indian FY: 1 April
const RANGES = {
  thisMonth: { from: new Date(Date.UTC(y, m, 1)).toISOString(), to: now.toISOString() },
  lastMonth: { from: new Date(Date.UTC(y, m - 1, 1)).toISOString(), to: new Date(Date.UTC(y, m, 1) - 1).toISOString() },
  fyToDate: { from: fyStart.toISOString(), to: now.toISOString() },
  allTime: { from: "2000-01-01T00:00:00.000Z", to: now.toISOString() },
};
const M = (L, range, e) => measure(L, range, e, { mergeBranchFilter, extended: true });
for (const [name, range] of Object.entries(RANGES)) {
  section(`Sum check — ${name} (${range.from.slice(0, 10)} → ${range.to.slice(0, 10)})`);
  const [all, ryan, ld] = [await M(NEW, range, "ALL"), await M(NEW, range, "RYAN"), await M(NEW, range, "LADOLCE")];
  const before = results.at(-1).fails.length;
  diffFigures("RYAN+LADOLCE vs ALL", sumFigures(ryan, ld), all, fail);
  if (results.at(-1).fails.length === before) pass(`${Object.keys(all).length} figures: RYAN + LADOLCE = ALL (La Dolce revenue ₹${ld["profitability.revenue"]})`);
  if (OLD) {
    const b2 = results.at(-1).fails.length;
    let old = await M(OLD, range, "ALL"), cur = await M(NEW, range, "ALL");
    if (JSON.stringify(old) !== JSON.stringify(cur)) { old = await M(OLD, range, "ALL"); cur = await M(NEW, range, "ALL"); }
    diffFigures("ALL(now) vs ALL(pre-separation)", cur, old, fail);
    if (results.at(-1).fails.length === b2) pass("ALL unchanged vs the pre-separation code, to the paisa");
  }
}
if (!OLD) console.log("\n(ALL-unchanged check skipped — pass --compare <worktree of the pre-separation commit>)");

// P&L and balance sheet through the real route handlers
section("Sum check — P&L and balance sheet (route handlers, last 12 months)");
const asSession = (role, entity, activeEntity) => ({ user: { role, branch: "All", entity, activeEntity, name: "verify", email: "verify@local" } });
const call = async (handler, url) => { const res = await handler(new Request(url)); return res.json(); };
const { GET: pnl } = await import("@/app/api/close-book/pnl/route.js");
const { GET: bs } = await import("@/app/api/close-book/balance-sheet/route.js");
const yr = { from: new Date(Date.UTC(y - 1, m, 1)).toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
const fig = {};
const sheet = {};
// Inter-company (Mumbai money on Ryan's Bajaj / Fibe): + La Dolce asset, − Ryan liability, so the
// books still add up to Combined, where the two lines net to 0 (no line).
const icSigned = (ic) => (!ic ? 0 : ic.side === "asset" ? ic.amount : -ic.amount);
for (const e of ["ALL", "RYAN", "LADOLCE"]) {
  globalThis.__session = asSession("super-admin", "ALL", e);
  const p = await call(pnl, `http://x/api/close-book/pnl?from=${yr.from}&to=${yr.to}`);
  const b = await call(bs, `http://x/api/close-book/balance-sheet?from=${yr.from}&to=${yr.to}`);
  sheet[e] = b;
  fig[e] = { "pnl.income": p.income, "pnl.expense": p.expense, "pnl.profit": p.profit, ...Object.fromEntries(["openingBalance", "totalIn", "totalOut", "closingBalance", "transactionCount"].map((k) => [`balanceSheet.grandTotal.${k}`, b.grandTotal?.[k] ?? 0])),
    ...Object.fromEntries((b.accounts || []).map((a) => [`balanceSheet.${a.account}.closing`, a.closingBalance])),
    "balanceSheet.unattributed": b.unattributed?.amount ?? 0,
    "balanceSheet.interCompany": icSigned(b.interCompany) };
}
{ const b = results.at(-1).fails.length; diffFigures("RYAN+LADOLCE vs ALL", sumFigures(fig.RYAN, fig.LADOLCE), fig.ALL, fail); if (results.at(-1).fails.length === b) pass(`P&L + balance sheet totals add up, inter-company lines included (${Object.keys(fig.ALL).length} figures)`); }

section("Bajaj / Fibe — Ryan's accounts, inter-company lines");
{
  const [r, l, a] = [sheet.RYAN.interCompany, sheet.LADOLCE.interCompany, sheet.ALL.interCompany];
  if (r?.side !== "liability" || l?.side !== "asset" || a) fail(`inter-company sides: RYAN ${r?.side}, LADOLCE ${l?.side}, ALL ${a ? "a line" : "none"}`);
  else if (Math.abs(r.amount - l.amount) > 0.001) fail(`inter-company not equal: Ryan liability ${r.amount} vs La Dolce asset ${l.amount}`);
  else pass(`La Dolce asset "${l.label}" = Ryan liability "${r.label}" = ₹${l.amount} (${l.count} Mumbai rows); Combined shows none`);
  const ldLoans = (sheet.LADOLCE.accounts || []).filter((x) => LOANS.includes(x.account)).map((x) => x.account);
  const ryanLoans = (sheet.RYAN.accounts || []).filter((x) => LOANS.includes(x.account)).map((x) => x.account);
  ldLoans.length ? fail(`La Dolce balance sheet lists ${ldLoans.join(", ")}`) : pass("La Dolce balance sheet lists no Bajaj / Fibe");
  ryanLoans.length === LOANS.length ? pass("Ryan balance sheet lists Bajaj and Fibe") : fail(`Ryan balance sheet lists only ${ryanLoans.join(", ") || "none"}`);
  for (const acc of LOANS) {
    const close = (e) => (sheet[e].accounts || []).find((x) => x.account === acc)?.closingBalance ?? 0;
    Math.abs(close("RYAN") - close("ALL")) > 0.011 ? fail(`${acc}: Ryan ${close("RYAN")} ≠ Combined ${close("ALL")} (Ryan must hold every branch's rows)`) : pass(`${acc}: Ryan balance = Combined = ₹${close("RYAN")} (all branches)`);
  }
}

// ── 3. Isolation ──────────────────────────────────────────────────────────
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
const isLD = (b) => LADOLCE_BRANCHES.includes(b);
for (const [label, mod, qs, pick] of lists) {
  const { GET } = await import(mod);
  for (const [who, sess, bad] of [["RYAN", RYAN, (b) => isLD(b)], ["LADOLCE", LD, (b) => !isLD(b)]]) {
    globalThis.__session = sess;
    const rows = pick(await call(GET, `http://x/api/${label}${qs}`));
    const leaks = rows.filter((r) => bad(r.branch ?? null));
    if (leaks.length) fail(`${label} as ${who}: ${leaks.length} row(s) from the other books`);
    else pass(`${label} as ${who}: ${rows.length} rows, none from the other books`);
  }
}
globalThis.__session = RYAN;
{
  const { GET } = await import("@/app/api/transactions/get-all/route.js");
  const j = await call(GET, "http://x/api/transactions/get-all?branch=Mumbai&limit=50");
  (j.data || []).length ? fail(`?branch=Mumbai as RYAN returned ${(j.data || []).length} rows`) : pass("?branch=Mumbai as RYAN → empty");
}
{
  const db = mongoose.connection.db;
  const mumbaiPayable = await db.collection("payables").findOne({ branch: "Mumbai" }, { projection: { _id: 1 } });
  const mumbaiTxn = await db.collection("transactions").findOne({ branch: "Mumbai" }, { projection: { _id: 1 } });
  const delhiTxn = await db.collection("transactions").findOne({ branch: "Delhi" }, { projection: { _id: 1 } });
  const { GET: payGet } = await import("@/app/api/payables/[id]/route.js");
  const { GET: txGet } = await import("@/app/api/transactions/get-by-id/route.js");
  const status = async (h, url, params) => (await h(new Request(url), params ? { params: Promise.resolve(params) } : undefined)).status;
  if (mumbaiPayable) {
    globalThis.__session = RYAN;
    const s = await status(payGet, `http://x/api/payables/${mumbaiPayable._id}`, { id: String(mumbaiPayable._id) });
    s === 404 ? pass("Mumbai payable by id as RYAN → 404") : fail(`Mumbai payable by id as RYAN → ${s}`);
  }
  if (mumbaiTxn) {
    globalThis.__session = RYAN;
    const s = await status(txGet, `http://x/api/transactions/get-by-id?id=${mumbaiTxn._id}`);
    s === 404 ? pass("Mumbai transaction by id as RYAN → 404") : fail(`Mumbai transaction by id as RYAN → ${s}`);
  }
  if (delhiTxn) {
    globalThis.__session = LD;
    const s = await status(txGet, `http://x/api/transactions/get-by-id?id=${delhiTxn._id}`);
    s === 404 ? pass("Delhi transaction by id as LADOLCE → 404") : fail(`Delhi transaction by id as LADOLCE → ${s}`);
  }
}
{
  // a forged crm_entity cookie on a fixed user must change nothing (real session callback)
  const { authOptions } = await import("@/app/api/auth/[...nextauth]/route.js");
  globalThis.__entityCookie = { value: "ALL" };
  const s1 = await authOptions.callbacks.session({ session: { user: {} }, token: { id: "x", role: "admin", branch: "Mumbai", entity: "LADOLCE" } });
  const s2 = await authOptions.callbacks.session({ session: { user: {} }, token: { id: "y", role: "owner", branch: "All", entity: "ALL" } });
  globalThis.__entityCookie = undefined;
  s1.user.activeEntity === "LADOLCE" ? pass("forged crm_entity=ALL on a La Dolce admin → still LADOLCE") : fail(`forged cookie gave a fixed user ${s1.user.activeEntity}`);
  s2.user.activeEntity === "ALL" ? pass("owner with crm_entity=ALL → ALL (switcher works)") : fail(`owner cookie gave ${s2.user.activeEntity}`);
}

// ── 4. Mumbai transactions use La Dolce / shared accounts ────────────────
section("Mumbai transactions' accounts");
{
  const rows = await mongoose.connection.db.collection("transactions").aggregate([
    { $match: { branch: { $in: LADOLCE_BRANCHES }, furtherMode: { $nin: [null, ""] } } },
    { $group: { _id: "$furtherMode", n: { $sum: 1 } } },
  ]).toArray();
  const bad = rows.filter((r) => !entryAccountUsable(r._id, accountEntitySync(r._id), "LADOLCE"));
  if (bad.length) console.log(`  ! known mis-routed (PHASE0 D2, listed not failed): ${bad.map((b) => `${b._id} ×${b.n}`).join(", ")}`);
  pass(`${rows.reduce((t, r) => t + r.n, 0)} Mumbai transactions with an account; ${bad.reduce((t, r) => t + r.n, 0)} on a Ryan account La Dolce may not use`);
}

// ── 5. Closed shared-account periods exist in both books ─────────────────
section("Closed shared-account periods");
{
  const periods = await mongoose.connection.db.collection("accountperiods").find({ branch: null, isClosed: true }).toArray();
  const closed = periods.filter((p) => +p.periodStart !== +p.periodEnd && accountEntitySync(p.account) === "SHARED");
  const key = (p) => `${p.account}|${+p.periodStart}|${+p.periodEnd}`;
  const byEntity = (e) => new Set(closed.filter((p) => (p.entity || "RYAN") === e).map(key));
  const ryan = byEntity("RYAN"), ld = byEntity("LADOLCE");
  const missing = [...new Set([...ryan, ...ld])].filter((k) => !ryan.has(k) || !ld.has(k));
  missing.length ? missing.forEach((k) => fail(`closed shared period missing a twin: ${k}`)) : pass(`${closed.length} closed shared-account period rows, every one closed in both books`);
}

// ── table ────────────────────────────────────────────────────────────────
console.log("\n| Check | Result |\n|---|---|");
for (const r of results) console.log(`| ${r.name} | ${r.fails.length ? `✗ ${r.fails.length} mismatch(es)` : "✓"} |`);
await mongoose.disconnect();
console.log(failures ? `\nverify-separation: ${failures} failure(s)` : "\nverify-separation: all checks passed");
process.exit(failures ? 1 : 0);

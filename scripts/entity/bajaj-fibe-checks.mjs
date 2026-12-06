// Bajaj / Fibe = Ryan accounts usable by La Dolce entries: entries, views, balances, inter-company.
// Run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/bajaj-fibe-checks.mjs
//
// Safe against the live DB (same harness as phase4-checks): every Mongoose write is disabled for
// this process and closed periods are served from memory, so nothing is created or closed.
// Run it after tag-loan-accounts-ryan.mjs --apply (master data must say RYAN).
import assert from "node:assert/strict";
import mongoose from "mongoose";

const blocked = () => { throw new Error("WRITE BLOCKED IN bajaj-fibe-checks"); };
for (const m of ["create", "insertMany", "updateOne", "updateMany", "findOneAndUpdate", "findByIdAndUpdate", "deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete", "bulkWrite", "replaceOne"]) mongoose.Model[m] = blocked;
mongoose.Model.prototype.save = blocked;
mongoose.startSession = blocked;

await mongoose.connect(process.env.MONGODB_URI);
const { default: AccountPeriod } = await import("@/models/AccountPeriod");
const { warmup, accountsForEntitySync, accountEntitySync, expenseTypesSync } = await import("@/lib/masterData");
await warmup();
const { accountDenied } = await import("@/lib/entityContext");
const { getAccountRollup } = await import("@/lib/accountRollup");
const { getInterCompanyDue } = await import("@/lib/interCompany");
const { LADOLCE_USABLE_RYAN_ACCOUNTS: LOANS, CUTOVER_DATE } = await import("@/lib/entities");

// in-memory closed periods for the period-lock path only (balances read the real, unclosed DB)
let CLOSED = [];
const realFind = AccountPeriod.find.bind(AccountPeriod);
AccountPeriod.find = (q, ...rest) => (q && q.isClosed === true && q.branch === null && q.periodStart?.$lte
  ? { lean: async () => CLOSED.filter((p) => p.account === q.account && (!q.entity || [].concat(q.entity.$in || q.entity).includes(p.entity))), sort() { return this; } }
  : realFind(q, ...rest));
// a period after the La Dolce cutover (1 Dec 2026): both books exist there
const NOV = { periodStart: new Date("2026-12-01T00:00:00+05:30"), periodEnd: new Date("2026-12-05T23:59:59+05:30") };

let n = 0;
const ok = (label) => console.log(`  ✓ ${label}`, ++n);
const r2 = (x) => Math.round(x * 100) / 100;
const json = async (res) => ({ status: res.status, body: await res.json() });
const call = async (mod, url, params) => json(await (await import(mod)).GET(new Request(url), params));
const RYAN = { user: { role: "admin", branch: "Delhi", entity: "RYAN", activeEntity: "RYAN", name: "check", email: "check@local" } };
const LD = { user: { role: "admin", branch: "Mumbai", entity: "LADOLCE", activeEntity: "LADOLCE", name: "check", email: "check@local" } };
const ALL = { user: { role: "super-admin", branch: "All", entity: "ALL", activeEntity: "ALL", name: "check", email: "check@local" } };

for (const a of LOANS) assert.equal(accountEntitySync(a), "RYAN", `${a} must be tagged RYAN (run tag-loan-accounts-ryan.mjs --apply)`);
ok("Bajaj Loan / Fibe Loan are tagged RYAN in master data");

console.log("Entries");
assert.equal(accountDenied("Bajaj Loan", "Mumbai"), null);
assert.equal(accountDenied("Fibe Loan", "Mumbai"), null);
ok("La Dolce (Mumbai) entry on Bajaj / Fibe → allowed");
assert.equal(accountDenied("HDFC Skin", "Mumbai"), "HDFC Skin is a Ryan Medihub account; this entry belongs to La Dolce.");
assert.match(accountDenied("Mumbai Receipts", "Delhi"), /La Dolce account/);
ok("La Dolce entry on HDFC Skin → still refused; Delhi on Mumbai Receipts → still refused");
const others = accountsForEntitySync("RYAN").filter((a) => !LOANS.includes(a)).filter((a) => !accountDenied(a, "Mumbai"));
assert.deepEqual(others, [], `Ryan accounts La Dolce may use besides Bajaj / Fibe: ${others}`);
ok("no other Ryan account is usable by La Dolce");

globalThis.__session = { user: { ...ALL.user, activeEntity: "LADOLCE" } };
const { POST: expensePOST } = await import("@/app/api/transactions/expense/create/route.js");
const expense = (extra) => new Request("http://x/api/transactions/expense/create", {
  method: "POST",
  body: JSON.stringify({ expenseCategory: "Rent", expenseType: expenseTypesSync("Rent")[0], amount: 100, method: "cash", branch: "Mumbai", date: "2026-12-03", remarks: "bajaj-fibe check", ...extra }),
});
CLOSED = [{ account: "Bajaj Loan", entity: "RYAN", branch: null, isClosed: true, ...NOV }];
let r = await json(await expensePOST(expense({ furtherMode: "Bajaj Loan" })));
assert.equal(r.status, 423, JSON.stringify(r.body));
ok("route: Mumbai expense on Bajaj passes the account check, then Ryan's closed 1–5 Dec locks it (423)");
CLOSED = [{ account: "Bajaj Loan", entity: "LADOLCE", branch: null, isClosed: true, ...NOV }];
const { checkPeriodLock } = await import("@/lib/periodLock");
assert.equal(await checkPeriodLock({ furtherMode: "Bajaj Loan", date: new Date("2026-12-03"), branch: "Mumbai" }), null);
ok("a stray La Dolce close of Bajaj locks nothing — only Ryan's closes count");
CLOSED = [];
r = await json(await expensePOST(expense({ furtherMode: "HDFC Skin" })));
assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.error, /HDFC Skin is a Ryan Medihub account/);
ok("route: Mumbai expense on HDFC Skin → 400");

console.log("La Dolce views list / count no Bajaj / Fibe");
globalThis.__session = LD;
const noLoans = (rows, key, label) => {
  const hit = (rows || []).filter((x) => LOANS.includes(x[key]));
  assert.deepEqual(hit.map((x) => x[key]), [], label);
};
r = await call("@/app/api/close-book/accounts/route.js", "http://x/api/close-book/accounts");
noLoans(r.body.rows, "key", "close-book accounts");
r = await call("@/app/api/close-book/accounts/route.js", "http://x/api/close-book/accounts?filter=loans");
assert.deepEqual(r.body.rows, []);
ok("Close Book accounts + Loan Accounts page: none (loan filter empty)");
r = await call("@/app/api/close-book/balance-sheet/route.js", "http://x/api/close-book/balance-sheet?from=2026-04-01&to=2026-12-05");
noLoans(r.body.accounts, "account", "balance sheet");
assert.equal(r.body.interCompany?.side, "asset");
ok("Balance sheet: no Bajaj / Fibe rows; has the asset line instead");
for (const metric of ["loans", "cash-bank", "assets"]) {
  r = await call("@/app/api/admin/dashboard/drilldown/route.js", `http://x/api/admin/dashboard/drilldown?metric=${metric}&to=2026-12-05`);
  for (const s of r.body.sections || []) if (s.shape === "accounts") noLoans(s.rows, "account", `drilldown ${metric}`);
}
ok("Dashboard Loan/financing + Cash & Bank drawers: no Bajaj / Fibe");
r = await call("@/app/api/close-book/overview/route.js", "http://x/api/close-book/overview?side=assets");
assert.ok(!(r.body.sections || []).some((s) => s.key === "loan-accounts"));
ok("Assets overview: no Loan Accounts section");
r = await call("@/app/api/close-book/ledger/route.js", "http://x/api/close-book/ledger?account=Bajaj%20Loan&from=2026-04-01&to=2026-12-05");
assert.equal(r.status, 404);
ok("Bajaj ledger as La Dolce → 404");
assert.ok(!accountsForEntitySync("LADOLCE").some((a) => LOANS.includes(a)));
ok("La Dolce close book account list: no Bajaj / Fibe");
r = await call("@/app/api/receipts-payments/reconciliation/route.js", "http://x/api/receipts-payments/reconciliation?from=2026-04-01&to=2026-12-05");
assert.equal(r.body.loanIsInterCompany, true);
ok("Payments reconciliation: the La Dolce loan tile is the inter-company (Due from Ryan) tile");

console.log("Ryan balances include Mumbai rows; inter-company lines equal and opposite");
const to = new Date().toISOString();
const due = await getInterCompanyDue({ to });
assert.ok(due.count > 0 && due.amount !== 0, "expected Mumbai rows on Bajaj / Fibe");
// the due counts only Mumbai rows dated on/after the cutover (earlier Mumbai rows are Ryan's own)
const mumbaiPart = await getAccountRollup({ entity: "RYAN", branch: "Mumbai", accountsParam: LOANS.join(","), from: CUTOVER_DATE.toISOString(), to });
assert.equal(r2(mumbaiPart.reduce((s, x) => s + x.movement - x.settled, 0)), due.amount);
const preDue = await getInterCompanyDue({ to: new Date(CUTOVER_DATE.getTime() - 1).toISOString() });
assert.equal(preDue.amount, 0, "no inter-company due before the cutover");
ok(`Ryan's Bajaj + Fibe hold the Mumbai rows: Mumbai movement from 1 Dec ₹${due.amount} = inter-company due (${due.count} rows); 0 as of 30 Nov`);
const ryan = await getAccountRollup({ entity: "RYAN", filter: "loans", to });
const all = await getAccountRollup({ entity: "ALL", filter: "loans", to });
for (const a of LOANS) assert.equal(ryan.find((x) => x.key === a)?.closing, all.find((x) => x.key === a)?.closing, a);
ok("Ryan Bajaj / Fibe balance = Combined (every branch)");
const sheets = {};
for (const [e, s] of [["RYAN", RYAN], ["LADOLCE", LD], ["ALL", ALL]]) {
  globalThis.__session = s;
  sheets[e] = (await call("@/app/api/close-book/balance-sheet/route.js", "http://x/api/close-book/balance-sheet?from=2026-04-01&to=2026-12-05")).body.interCompany;
}
assert.equal(sheets.RYAN.side, "liability"); assert.equal(sheets.LADOLCE.side, "asset"); assert.equal(sheets.ALL, null);
assert.equal(sheets.RYAN.amount, sheets.LADOLCE.amount);
ok(`inter-company: La Dolce asset ₹${sheets.LADOLCE.amount} = Ryan liability ₹${sheets.RYAN.amount}; Combined nets to 0`);
globalThis.__session = LD;
r = await call("@/app/api/admin/dashboard/drilldown/route.js", "http://x/api/admin/dashboard/drilldown?metric=inter-company&to=2026-12-05");
assert.equal(r.body.sections[0].total, sheets.LADOLCE.amount);
assert.ok(r.body.sections[0].rows.every((x) => x.branch === "Mumbai" && LOANS.includes(x.account)));
ok("clicking the line lists those Mumbai rows (drill total = line)");

await mongoose.disconnect();
console.log(`\nbajaj-fibe-checks: ${n} checks passed`);

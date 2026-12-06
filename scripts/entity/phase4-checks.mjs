// Phase 4 (La Dolce entity separation) — accounts per books, per-entity period lock, close book.
// Run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase4-checks.mjs
//
// Safe against the live DB: every Mongoose write is disabled for this process (a broken guard
// throws instead of writing), and closed periods are served from memory (AccountPeriod.find is
// replaced), because no real period may be closed for a test.
import assert from "node:assert/strict";
import mongoose from "mongoose";

const blocked = () => { throw new Error("WRITE BLOCKED IN phase4-checks"); };
for (const m of ["create", "insertMany", "updateOne", "updateMany", "findOneAndUpdate", "findByIdAndUpdate", "deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete", "bulkWrite", "replaceOne"]) mongoose.Model[m] = blocked;
mongoose.Model.prototype.save = blocked;
mongoose.startSession = blocked;

await mongoose.connect(process.env.MONGODB_URI);
const { default: AccountPeriod } = await import("@/models/AccountPeriod");
const { warmup } = await import("@/lib/masterData");
await warmup();
const { checkPeriodLock, blockReasonFromSnapshot } = await import("@/lib/periodLock");
const { accountDenied } = await import("@/lib/entityContext");
const { accountsForEntitySync, expenseTypesSync } = await import("@/lib/masterData");

// ── in-memory closed periods ──────────────────────────────────────────────
let CLOSED = [];
// a period after the La Dolce cutover (1 Dec 2026): both books exist there
const NOV = { periodStart: new Date("2026-12-01T00:00:00+05:30"), periodEnd: new Date("2026-12-05T23:59:59+05:30") };
const matches = (row, q) => Object.entries(q).every(([k, v]) => {
  const val = row[k] ?? null;
  if (k === "$expr") return true;
  if (k === "$and") return v.every((c) => matches(row, c));
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("$in" in v) return v.$in.includes(val);
    if ("$lte" in v) return new Date(val) <= new Date(v.$lte);
    if ("$gte" in v) return new Date(val) >= new Date(v.$gte);
  }
  return v instanceof Date ? +new Date(val) === +v : val === v;
});
AccountPeriod.find = (q) => ({ lean: async () => CLOSED.filter((r) => matches(r, q)), sort() { return this; } });
const close = (account, entity) => ({ account, entity, branch: null, isClosed: true, ...NOV });
const novDate = new Date("2026-12-03T10:00:00Z");
let n = 0;
const ok = (label) => console.log(`  ✓ ${label}`, ++n);

console.log("Period lock per entity");
CLOSED = [close("Mumbai Receipts", "LADOLCE")];
assert.match(await checkPeriodLock({ furtherMode: "Mumbai Receipts", date: novDate, branch: "Mumbai" }), /Mumbai Receipts is closed/);
assert.equal(await checkPeriodLock({ furtherMode: "Mumbai Receipts", date: novDate, branch: "Delhi" }), null);
ok("Mumbai Receipts closed for 1–5 Dec as LADOLCE → Mumbai entry locked, a (mis-routed) Delhi one isn't");
CLOSED = [close("Bajaj Loan", "RYAN")];
assert.match(await checkPeriodLock({ furtherMode: "Bajaj Loan", date: novDate, branch: "Mumbai" }), /Bajaj Loan is closed/);
assert.match(await checkPeriodLock({ furtherMode: "Bajaj Loan", date: novDate, branch: "Delhi" }), /Bajaj Loan is closed/);
ok("Bajaj Loan (Ryan's) closed for 1–5 Dec as RYAN → Mumbai and Delhi Bajaj entries in Dec both locked");
CLOSED = [close("Bajaj Loan", "LADOLCE")];
assert.equal(await checkPeriodLock({ furtherMode: "Bajaj Loan", date: novDate, branch: "Mumbai" }), null);
ok("a La Dolce close of Bajaj locks nothing — Bajaj follows Ryan's closes");
CLOSED = [{ ...close("Cash Book", "RYAN"), entity: undefined }];
assert.match(await checkPeriodLock({ furtherMode: "Cash Book", date: novDate, branch: "Delhi" }), /closed/);
ok("pre-migration period (no entity) counts as RYAN");
CLOSED = [close("Bajaj Loan", "RYAN")];
assert.match(
  await checkPeriodLock({ furtherMode: "Bajaj Loan", date: new Date("2026-12-06T10:00:00Z"), branch: "Mumbai" }, { branch: "Delhi", date: novDate }),
  /move this transaction into a closed period/,
);
ok("edit moving a Mumbai entry to Delhi inside Ryan's closed 1–5 Dec → locked (target books checked)");
assert.match(blockReasonFromSnapshot(CLOSED, "Bajaj Loan", novDate, "LADOLCE"), /closed/);
assert.match(blockReasonFromSnapshot(CLOSED, "Bajaj Loan", novDate, "ALL"), /closed/);
CLOSED = [close("Mumbai Receipts", "LADOLCE")];
assert.equal(blockReasonFromSnapshot(CLOSED, "Mumbai Receipts", novDate, "RYAN"), null);
assert.match(blockReasonFromSnapshot(CLOSED, "Mumbai Receipts", novDate, "ALL"), /closed/);
ok("snapshot badges: per entity (Bajaj → Ryan's), ALL = either books");
{
  // Before the cutover (1 Dec 2026) every Mumbai row is Ryan's: Ryan's closes lock it, La Dolce's don't.
  const pre = new Date("2026-11-15T10:00:00Z");
  const novClose = (account, entity) => ({ account, entity, branch: null, isClosed: true, periodStart: new Date("2026-11-01T00:00:00+05:30"), periodEnd: new Date("2026-11-30T23:59:59.999+05:30") });
  CLOSED = [novClose("Mumbai Receipts", "RYAN")];
  assert.match(await checkPeriodLock({ furtherMode: "Mumbai Receipts", date: pre, branch: "Mumbai" }), /Mumbai Receipts is closed/);
  CLOSED = [novClose("Mumbai Receipts", "LADOLCE")];
  assert.equal(await checkPeriodLock({ furtherMode: "Mumbai Receipts", date: pre, branch: "Mumbai" }), null);
  ok("November Mumbai entry: locked by Ryan's November close, not by a La Dolce one (it is Ryan's)");
  assert.equal(accountDenied("HDFC Skin", { branch: "Mumbai", date: pre }), null);
  assert.equal(accountDenied("Mumbai Receipts", { branch: "Delhi", date: pre }), null);
  ok("November entries may use any account (every account was Ryan's before the cutover)");
}

console.log("Accounts per books");
assert.equal(accountDenied("HDFC Skin", "Mumbai"), "HDFC Skin is a Ryan Medihub account; this entry belongs to La Dolce.");
ok("Mumbai expense paid from HDFC Skin → 400 message");
assert.equal(accountDenied("Mumbai Receipts", "Mumbai"), null);
assert.equal(accountDenied("Bajaj Loan", "Mumbai"), null);
ok("Mumbai entry into a LADOLCE (Mumbai Receipts) account or Ryan's Bajaj Loan (La Dolce-usable) → ok");
assert.match(accountDenied("Mumbai Receipts", "Delhi"), /La Dolce account; this entry belongs to Ryan Medihub/);
assert.equal(accountDenied("", "Mumbai"), null);
ok("Delhi entry into Mumbai Receipts → 400; no account (non-cash) → no check");
const ldAccounts = accountsForEntitySync("LADOLCE");
assert.ok(ldAccounts.includes("Mumbai Receipts") && !ldAccounts.some((a) => ["Bajaj Loan", "Fibe Loan"].includes(a)), String(ldAccounts));
assert.ok(!accountsForEntitySync("RYAN").includes("Mumbai Receipts") && accountsForEntitySync("RYAN").includes("Bajaj Loan"));
ok("accountsForEntity: LADOLCE has Mumbai Receipts, no Bajaj / Fibe; RYAN includes Bajaj, excludes Mumbai Receipts");
const { default: literalRouting } = await import("@/constants/bankRouting");
for (const [cat, methods] of Object.entries(literalRouting.Mumbai)) {
  for (const [m, cell] of Object.entries(methods)) assert.equal(accountDenied(cell.furtherMode, "Mumbai"), null, `Mumbai ${cat}/${m} → ${cell.furtherMode}`);
}
ok("every literal Mumbai bank-routing default lands in an account La Dolce may use (own / SHARED / Bajaj, Fibe)");

console.log("Routes (writes disabled)");
const superAdmin = (activeEntity) => ({ user: { role: "super-admin", branch: "All", entity: "ALL", activeEntity, name: "check", email: "check@local" } });
const json = async (res) => ({ status: res.status, body: await res.json() });

globalThis.__session = superAdmin("ALL");
const { POST: closePOST, GET: closeGET } = await import("@/app/api/close-book/close/route.js");
let r = await json(await closePOST(new Request("http://x/api/close-book/close", { method: "POST", body: JSON.stringify({ from: "2026-11-01", to: "2026-11-30" }) })));
assert.equal(r.status, 400); assert.match(r.body.error, /Choose Ryan Medihub or La Dolce/);
r = await json(await closeGET(new Request("http://x/api/close-book/close?from=2026-11-01&to=2026-11-30")));
assert.equal(r.status, 400);
ok("close as super-admin with active entity ALL → 400 (preview too)");
const { POST: reopenPOST } = await import("@/app/api/close-book/reopen/route.js");
r = await json(await reopenPOST(new Request("http://x/api/close-book/reopen", { method: "POST", body: JSON.stringify({ periodId: "000000000000000000000000", reason: "x" }) })));
assert.equal(r.status, 400);
ok("reopen with active entity ALL → 400");

globalThis.__session = superAdmin("RYAN");
CLOSED = [close("Cash Book", "RYAN")];
const { POST: expensePOST } = await import("@/app/api/transactions/expense/create/route.js");
const expense = (extra) => new Request("http://x/api/transactions/expense/create", {
  method: "POST",
  body: JSON.stringify({ expenseCategory: "Rent", expenseType: expenseTypesSync("Rent")[0], amount: 100, method: "cash", furtherMode: "Cash Book", branch: "Delhi", date: "2026-12-03", remarks: "phase4 check", ...extra }),
});
r = await json(await expensePOST(expense({})));
assert.equal(r.status, 423, JSON.stringify(r.body)); assert.equal(r.body.periodLocked, true);
ok("legacy transactions/expense/create into a closed period → 423 (audit F2 fixed)");
r = await json(await expensePOST(expense({ branch: "Mumbai", furtherMode: "HDFC Skin" })));
assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.error, /HDFC Skin is a Ryan Medihub account/);
ok("legacy expense: Mumbai + HDFC Skin → 400");

await mongoose.disconnect();
console.log(`\nphase4-checks: ${n} checks passed`);

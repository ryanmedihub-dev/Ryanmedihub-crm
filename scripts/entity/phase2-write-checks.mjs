// Phase 2 (La Dolce entity separation) — write-guard checks.
// Run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase2-write-checks.mjs
//
// Exercises the exact guard functions every write route uses (no route handler is called, so
// nothing is written even if a guard were broken). Only the bulk-upload check touches the DB,
// and runValidatePipeline only reads (master data, refs, existing payables, period locks).
// How routes map guard results to HTTP: writeDenied → 403, !canAccessRow on a loaded doc
// → the route's own 404, settlementDenied → its { status } (404 / 403 / 400).
// Rows are { branch, date }: La Dolce's books start on 1 Dec 2026, earlier Mumbai rows are Ryan's.
import assert from "node:assert/strict";

const { writeDenied, canAccessRow, settlementDenied } = await import("@/lib/entityContext");
const { runGuards, GuardError } = await import("@/lib/entryCore/guards");
const { CROSS_ENTITY_SETTLEMENT_ERROR, CUTOVER_DATE } = await import("@/lib/entities");
const NOV = new Date(CUTOVER_DATE.getTime() - 1), DEC = CUTOVER_DATE; // 30 Nov 23:59:59.999 / 1 Dec 00:00 IST
const at = (branch, date = DEC) => ({ branch, date });

const RYAN_ADMIN = { user: { role: "admin", branch: "All", entity: "RYAN", name: "t", email: "t@t" } };
const LD_ADMIN = { user: { role: "admin", branch: "Mumbai", entity: "LADOLCE", name: "t", email: "t@t" } };
const SUPER = { user: { role: "super-admin", branch: "All", entity: "ALL", name: "t", email: "t@t" } };
const status = (msg) => (msg ? 403 : 200);
let n = 0;
const ok = (label) => console.log(`  ✓ ${label}`, ++n);

console.log("RYAN admin");
assert.equal(status(writeDenied(RYAN_ADMIN, at("Mumbai"))), 403); ok("create Mumbai transaction dated from 1 Dec → 403");
assert.equal(status(writeDenied(RYAN_ADMIN, at("Mumbai", NOV))), 200); ok("create Mumbai transaction dated 30 Nov → allowed (a Ryan entry)");
const existing = at("Delhi"); // update routes: writeDenied(session, nextRow(existing, { branch, date }))
assert.equal(canAccessRow(RYAN_ADMIN, existing), true);
assert.equal(status(writeDenied(RYAN_ADMIN, at("Mumbai"))), 403); ok("edit Delhi → Mumbai (December) → 403 (new branch + date checked)");
assert.equal(canAccessRow(RYAN_ADMIN, { branch: "Mumbai", createdAt: DEC }), false); ok("delete a December Mumbai payable → 404 (doc not accessible)");
assert.equal(canAccessRow(RYAN_ADMIN, { branch: "Mumbai", createdAt: NOV }), true); ok("November Mumbai payable → Ryan's");
assert.equal(status(writeDenied(RYAN_ADMIN, at("Delhi"))), 200); ok("create Delhi transaction → allowed");
assert.equal(status(writeDenied(RYAN_ADMIN, null)), 200); ok("company-level (no branch) → Ryan → allowed");

console.log("LA DOLCE admin");
assert.equal(status(writeDenied(LD_ADMIN, at("Mumbai", NOV))), 403); ok("create Mumbai entry dated 30 Nov → 403 (a Ryan entry)");
assert.deepEqual(
  settlementDenied(LD_ADMIN, { doc: { branch: "Mumbai", createdAt: NOV }, entry: at("Mumbai"), notFound: "Payable not found" }),
  { status: 404, error: "Payable not found" },
); ok("December Mumbai payment against a November Mumbai payable → 404 for La Dolce (Ryan's payable)");
assert.match(writeDenied(LD_ADMIN, at("Delhi")), /belongs to Ryan Medihub\. Your account can only record La Dolce entries/); ok("create Delhi expense → 403");
assert.deepEqual(
  settlementDenied(LD_ADMIN, { doc: { branch: "Delhi", createdAt: DEC }, entry: at("Mumbai"), notFound: "Receivable not found" }),
  { status: 404, error: "Receivable not found" },
); ok("settle a Ryan receivable from a Mumbai receipt → 404 (Ryan receivable is invisible to La Dolce)");
globalThis.__session = LD_ADMIN;
await assert.rejects(runGuards({ typeKey: "collab.case", draft: { clinic: "Patna" } }), (e) => e instanceof GuardError && e.status === 403);
ok("collab case → 403");
await assert.rejects(runGuards({ typeKey: "revenue.transplant", draft: { branch: "Delhi" } }), (e) => e instanceof GuardError && e.status === 403);
ok("runGuards: Delhi revenue → 403");
assert.equal(status(writeDenied(LD_ADMIN, at("Mumbai"))), 200); ok("create Mumbai entry dated from 1 Dec → allowed");

console.log("SUPER-ADMIN");
for (const b of ["Mumbai", "Delhi", "Patna", null]) assert.equal(writeDenied(SUPER, at(b)), null);
assert.ok(canAccessRow(SUPER, at("Mumbai")) && canAccessRow(SUPER, at("Delhi"))); ok("writes / sees every branch");
assert.deepEqual(
  settlementDenied(SUPER, { doc: { branch: "Delhi", createdAt: DEC }, entry: at("Mumbai") }),
  { status: 400, error: CROSS_ENTITY_SETTLEMENT_ERROR },
); ok("settle a Ryan receivable from a December Mumbai receipt → 400 (books never cross, even for super-admin)");
assert.equal(settlementDenied(SUPER, { doc: { branch: "Mumbai", createdAt: DEC }, entry: at("Mumbai") }), null); ok("same-books settlement → allowed");
assert.equal(settlementDenied(SUPER, { doc: { branch: "Mumbai", createdAt: NOV }, entry: at("Mumbai") }), null); ok("December Mumbai payment against a November Mumbai payable → allowed (Ryan's: follows the payable)");
assert.equal(status(writeDenied(RYAN_ADMIN, { ...at("Mumbai"), settles: { branch: "Mumbai", createdAt: NOV } })), 200); ok("…and a Ryan admin may record it");

console.log("BULK UPLOAD as RYAN admin (read-only DB)");
const mongoose = (await import("mongoose")).default;
await mongoose.connect(process.env.MONGODB_URI);
const { runValidatePipeline } = await import("@/lib/uploads/validatePipeline");
const row = (branch) => ({
  purpose: "OTHER", payeeKind: "OTHER", payeeLabel: "Phase2 check party", expenseCategory: "", amount: "1000",
  dueDate: "", branch, remarks: "phase2 check — validation only",
});
const { results } = await runValidatePipeline([row("Delhi"), row("Mumbai"), row("Noida")], { session: RYAN_ADMIN });
const entityErr = (r) => r.errors.some((e) => /belongs to La Dolce/.test(e));
assert.equal(entityErr(results[1]), true); assert.equal(results[1].status, "error"); ok("Mumbai row → row-level error");
assert.equal(entityErr(results[0]) || entityErr(results[2]), false); ok("Delhi / Noida rows → no entity error");
console.log("    other-row statuses:", results[0].status, results[2].status, results[0].errors, results[2].errors);
await mongoose.disconnect();

console.log(`\nphase2-write-checks: ${n} checks passed`);

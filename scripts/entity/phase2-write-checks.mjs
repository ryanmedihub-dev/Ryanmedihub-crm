// Phase 2 (La Dolce entity separation) — write-guard checks.
// Run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase2-write-checks.mjs
//
// Exercises the exact guard functions every write route uses (no route handler is called, so
// nothing is written even if a guard were broken). Only the bulk-upload check touches the DB,
// and runValidatePipeline only reads (master data, refs, existing payables, period locks).
// How routes map guard results to HTTP: writeDenied → 403, !canAccessBranch on a loaded doc
// → the route's own 404, settlementDenied → its { status } (404 / 403 / 400).
import assert from "node:assert/strict";

const { writeDenied, canAccessBranch, settlementDenied } = await import("@/lib/entityContext");
const { runGuards, GuardError } = await import("@/lib/entryCore/guards");
const { CROSS_ENTITY_SETTLEMENT_ERROR } = await import("@/lib/entities");

const RYAN_ADMIN = { user: { role: "admin", branch: "All", entity: "RYAN", name: "t", email: "t@t" } };
const LD_ADMIN = { user: { role: "admin", branch: "Mumbai", entity: "LADOLCE", name: "t", email: "t@t" } };
const SUPER = { user: { role: "super-admin", branch: "All", entity: "ALL", name: "t", email: "t@t" } };
const status = (msg) => (msg ? 403 : 200);
let n = 0;
const ok = (label) => console.log(`  ✓ ${label}`, ++n);

console.log("RYAN admin");
assert.equal(status(writeDenied(RYAN_ADMIN, "Mumbai")), 403); ok("create Mumbai transaction → 403");
const existing = { branch: "Delhi" }, newBranch = "Mumbai"; // update routes: writeDenied(session, newBranch || existing.branch)
assert.equal(canAccessBranch(RYAN_ADMIN, existing.branch), true);
assert.equal(status(writeDenied(RYAN_ADMIN, newBranch || existing.branch)), 403); ok("edit Delhi → Mumbai → 403 (new branch checked)");
assert.equal(canAccessBranch(RYAN_ADMIN, "Mumbai"), false); ok("delete a Mumbai payable → 404 (doc not accessible)");
assert.equal(status(writeDenied(RYAN_ADMIN, "Delhi")), 200); ok("create Delhi transaction → allowed");
assert.equal(status(writeDenied(RYAN_ADMIN, null)), 200); ok("company-level (no branch) → Ryan → allowed");

console.log("LA DOLCE admin");
assert.match(writeDenied(LD_ADMIN, "Delhi"), /belongs to Ryan Medihub\. Your account can only record La Dolce entries/); ok("create Delhi expense → 403");
assert.deepEqual(
  settlementDenied(LD_ADMIN, { docBranch: "Delhi", entryBranch: "Mumbai", notFound: "Receivable not found" }),
  { status: 404, error: "Receivable not found" },
); ok("settle a Ryan receivable from a Mumbai receipt → 404 (Ryan receivable is invisible to La Dolce)");
globalThis.__session = LD_ADMIN;
await assert.rejects(runGuards({ typeKey: "collab.case", draft: { clinic: "Patna" } }), (e) => e instanceof GuardError && e.status === 403);
ok("collab case → 403");
await assert.rejects(runGuards({ typeKey: "revenue.transplant", draft: { branch: "Delhi" } }), (e) => e instanceof GuardError && e.status === 403);
ok("runGuards: Delhi revenue → 403");
assert.equal(status(writeDenied(LD_ADMIN, "Mumbai")), 200); ok("create Mumbai entry → allowed");

console.log("SUPER-ADMIN");
for (const b of ["Mumbai", "Delhi", "Patna", null]) assert.equal(writeDenied(SUPER, b), null);
assert.ok(canAccessBranch(SUPER, "Mumbai") && canAccessBranch(SUPER, "Delhi")); ok("writes / sees every branch");
assert.deepEqual(
  settlementDenied(SUPER, { docBranch: "Delhi", entryBranch: "Mumbai" }),
  { status: 400, error: CROSS_ENTITY_SETTLEMENT_ERROR },
); ok("settle a Ryan receivable from a Mumbai receipt → 400 (books never cross, even for super-admin)");
assert.equal(settlementDenied(SUPER, { docBranch: "Mumbai", entryBranch: "Mumbai" }), null); ok("same-books settlement → allowed");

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

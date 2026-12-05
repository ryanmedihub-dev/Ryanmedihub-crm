import assert from "node:assert/strict";
import {
  ENTITY, entityOfBranch, branchesOfEntity, entityBranchFilter, mergeBranchFilter,
  branchAllowed, isMultiEntityRole, defaultEntityFor, parseEntity, sessionEntity, entityWriteBypassed,
  NO_ROWS, accountRowsEntity, entryAccountUsable, periodBooksOf, LADOLCE_USABLE_RYAN_ACCOUNTS,
} from "./entities.js";
import { ALL_BRANCHES } from "./branches.js";

// entityOfBranch: null / unknown / collab city / "All" → RYAN
assert.equal(entityOfBranch("Mumbai"), "LADOLCE");
for (const b of [null, undefined, "", "Delhi", "Patna", "All", "Collab", "Nowhere"]) assert.equal(entityOfBranch(b), "RYAN");

// branchesOfEntity
assert.deepEqual(branchesOfEntity("LADOLCE"), ["Mumbai"]);
assert.equal(branchesOfEntity("RYAN").length, ALL_BRANCHES.length - 1);
assert.ok(!branchesOfEntity("RYAN").includes("Mumbai") && branchesOfEntity("RYAN").includes("Patna"));
assert.deepEqual(branchesOfEntity("ALL"), ALL_BRANCHES);

// entityBranchFilter
assert.deepEqual(entityBranchFilter("ALL"), {});
assert.deepEqual(entityBranchFilter("LADOLCE"), { branch: { $in: ["Mumbai"] } });
assert.deepEqual(entityBranchFilter("RYAN", "personal.branch"), { "personal.branch": { $nin: ["Mumbai"] } });

// mergeBranchFilter
const NONE = { $in: [] };
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: "Delhi" }), { branch: NONE }); // impossible
assert.deepEqual(mergeBranchFilter("RYAN", { branch: "Mumbai" }), { branch: NONE }); // impossible
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: "Mumbai" }), { branch: "Mumbai" });
assert.deepEqual(mergeBranchFilter("RYAN", { branch: "Delhi", isCancelled: false }), { branch: "Delhi", isCancelled: false });
assert.deepEqual(mergeBranchFilter("RYAN", { branch: { $in: ["Delhi", "Mumbai", "Patna"] } }), { branch: { $in: ["Delhi", "Patna"] } });
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: { $in: ["Patna", "Pune"] } }), { branch: NONE }); // collab-only ∩ La Dolce
assert.deepEqual(mergeBranchFilter("LADOLCE", {}), { branch: { $in: ["Mumbai"] } });
assert.deepEqual(mergeBranchFilter("RYAN", undefined), { branch: { $nin: ["Mumbai"] } });
assert.deepEqual(mergeBranchFilter("ALL", { branch: "Delhi" }), { branch: "Delhi" });
assert.deepEqual(mergeBranchFilter("ALL", {}), {});
// nested (dotted) field, other keys kept
assert.deepEqual(
  mergeBranchFilter("LADOLCE", { "personal.branch": "Delhi", status: "x" }, "personal.branch"),
  { "personal.branch": NONE, status: "x" },
);
assert.deepEqual(
  mergeBranchFilter("RYAN", { status: "x" }, "personal.branch"),
  { status: "x", "personal.branch": { $nin: ["Mumbai"] } },
);
// unknown operator shape → $and, existing $and preserved
assert.deepEqual(
  mergeBranchFilter("LADOLCE", { branch: { $ne: "Delhi" }, $and: [{ a: 1 }] }),
  { $and: [{ a: 1 }, { branch: { $ne: "Delhi" } }, { branch: { $in: ["Mumbai"] } }] },
);
// input not mutated
const input = { branch: "Delhi" };
mergeBranchFilter("LADOLCE", input);
assert.deepEqual(input, { branch: "Delhi" });

// branchAllowed — null branch counts as Ryan
assert.equal(branchAllowed("RYAN", null), true);
assert.equal(branchAllowed("LADOLCE", null), false);
assert.equal(branchAllowed("LADOLCE", "Mumbai"), true);
assert.equal(branchAllowed("RYAN", "Mumbai"), false);
assert.equal(branchAllowed("ALL", "Mumbai"), true);

// roles / defaults / parsing
assert.equal(isMultiEntityRole("owner"), true);
assert.equal(isMultiEntityRole("super-admin"), true);
assert.equal(isMultiEntityRole("admin"), false);
assert.equal(defaultEntityFor({ role: "super-admin", branch: "Mumbai" }), "ALL");
assert.equal(defaultEntityFor({ role: "reception", branch: "Mumbai" }), "LADOLCE");
assert.equal(defaultEntityFor({ role: "admin", branch: "All" }), "RYAN");
assert.equal(defaultEntityFor({ role: "collab", branch: "Collab" }), "RYAN");
assert.equal(parseEntity("ladolce"), "LADOLCE");
assert.equal(parseEntity("ALL"), "ALL");
assert.equal(parseEntity("x"), null);
assert.equal(parseEntity(undefined), null);

// sessionEntity: activeEntity > entity > derived (old tokens)
assert.equal(sessionEntity({ user: { role: "owner", entity: "ALL", activeEntity: "LADOLCE" } }), "LADOLCE");
assert.equal(sessionEntity({ user: { role: "admin", entity: "LADOLCE" } }), "LADOLCE");
assert.equal(sessionEntity({ user: { role: "reception", branch: "Mumbai" } }), "LADOLCE");
assert.equal(sessionEntity(null), "RYAN");
assert.equal(ENTITY.ALL, "ALL");

// HOTFIX switch: ENTITY_WRITE_ENFORCE
{
  const warns = [];
  const origWarn = console.warn;
  console.warn = (line) => warns.push(line);
  const info = { user: "a@b.c", role: "sales", branch: "Mumbai", account: "HDFC Skin", route: "/api/x" };
  const readsBefore = [entityBranchFilter("LADOLCE"), entityBranchFilter("RYAN"), mergeBranchFilter("LADOLCE", { a: 1 })];
  try {
    for (const v of [undefined, "", "true", "TRUE", "0", "no"]) {
      if (v === undefined) delete process.env.ENTITY_WRITE_ENFORCE; else process.env.ENTITY_WRITE_ENFORCE = v;
      assert.equal(entityWriteBypassed("writeDenied", info), false, `enforced when ${v}`);
    }
    assert.equal(warns.length, 0);

    process.env.ENTITY_WRITE_ENFORCE = "false";
    assert.equal(entityWriteBypassed("accountDenied", info), true);
    assert.equal(warns.length, 1);
    assert.deepEqual(JSON.parse(warns[0]), { entityWriteBypass: true, rule: "accountDenied", ...info });
    assert.deepEqual(JSON.parse((entityWriteBypassed("writeDenied"), warns[1])), {
      entityWriteBypass: true, rule: "writeDenied", user: null, role: null, branch: null, account: null, route: null,
    });

    // reads unchanged while bypassing
    assert.deepEqual([entityBranchFilter("LADOLCE"), entityBranchFilter("RYAN"), mergeBranchFilter("LADOLCE", { a: 1 })], readsBefore);
    assert.equal(branchAllowed("RYAN", "Mumbai"), false);
    assert.equal(branchAllowed("LADOLCE", "Delhi"), false);
  } finally {
    console.warn = origWarn;
    delete process.env.ENTITY_WRITE_ENFORCE;
  }
}

// Bajaj / Fibe: Ryan accounts La Dolce entries may use
assert.deepEqual(LADOLCE_USABLE_RYAN_ACCOUNTS, ["Bajaj Loan", "Fibe Loan"]);
assert.ok(entryAccountUsable("Bajaj Loan", "RYAN", "LADOLCE"));            // La Dolce entry on Bajaj: allowed
assert.ok(entryAccountUsable("Fibe Loan", "RYAN", "LADOLCE"));
assert.ok(!entryAccountUsable("HDFC Skin", "RYAN", "LADOLCE"));            // any other Ryan account: still refused
assert.ok(entryAccountUsable("Bajaj Loan", "RYAN", "RYAN"));
assert.ok(!entryAccountUsable("Mumbai Receipts", "LADOLCE", "RYAN"));
assert.ok(entryAccountUsable("Bajaj Loan", "SHARED", "LADOLCE"));          // before the tag script ran
// balance rows: every branch for Ryan / Combined, none for La Dolce; other accounts unchanged
assert.equal(accountRowsEntity("Bajaj Loan", "RYAN"), "ALL");
assert.equal(accountRowsEntity("Fibe Loan", "ALL"), "ALL");
assert.equal(accountRowsEntity("Bajaj Loan", "LADOLCE"), NO_ROWS);
assert.equal(accountRowsEntity("Bajaj Loan", NO_ROWS), NO_ROWS);           // idempotent: never widens
assert.equal(accountRowsEntity("Cash Book", "RYAN"), "RYAN");
assert.equal(accountRowsEntity("Mumbai Receipts", "LADOLCE"), "LADOLCE");
assert.deepEqual(mergeBranchFilter(NO_ROWS, { furtherMode: "Bajaj Loan" }), { furtherMode: "Bajaj Loan", branch: NONE });
assert.deepEqual(mergeBranchFilter(NO_ROWS, { branch: "Mumbai" }), { branch: NONE });
assert.deepEqual(mergeBranchFilter("ALL", { furtherMode: "Bajaj Loan" }), { furtherMode: "Bajaj Loan" });
// period lock: Bajaj / Fibe rows follow Ryan's closes, whatever the branch
assert.equal(periodBooksOf("Bajaj Loan", "LADOLCE"), "RYAN");
assert.equal(periodBooksOf("Fibe Loan", "ALL"), "RYAN");
assert.equal(periodBooksOf("Mumbai Receipts", "LADOLCE"), "LADOLCE");

console.log("entities.test.mjs: all assertions passed");

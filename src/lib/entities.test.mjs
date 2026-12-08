import assert from "node:assert/strict";
import {
  ENTITY, entityOfBranch, branchesOfEntity, entityBranchFilter, mergeBranchFilter,
  branchAllowed, isMultiEntityRole, isMultiEntityUser, defaultEntityFor, parseEntity, sessionEntity, entityWriteBypassed,
  NO_ROWS, accountRowsEntity, entryAccountUsable, periodBooksOf, LADOLCE_USABLE_RYAN_ACCOUNTS,
  ENTITY_CUTOVER, CUTOVER_DATE, entityOfRow, isLegacyDocument, rowAllowed, setLegacySettlements,
} from "./entities.js";
import { ALL_BRANCHES } from "./branches.js";

// entityOfBranch: null / unknown / collab city / "All" → RYAN
assert.equal(entityOfBranch("Mumbai"), "LADOLCE");
for (const b of [null, undefined, "", "Delhi", "Patna", "All", "Collab", "Nowhere"]) assert.equal(entityOfBranch(b), "RYAN");

// branchesOfEntity: Ryan's books hold every branch (La Dolce's branches before the cutover)
assert.deepEqual(branchesOfEntity("LADOLCE"), ["Mumbai"]);
assert.deepEqual(branchesOfEntity("RYAN"), ALL_BRANCHES);
assert.deepEqual(branchesOfEntity("ALL"), ALL_BRANCHES);

// ── Cutover (1 Dec 2026 00:00 IST) ──
assert.equal(ENTITY_CUTOVER, "2026-12-01");
assert.equal(CUTOVER_DATE.toISOString(), "2026-11-30T18:30:00.000Z");
const NOV = new Date("2026-11-30T18:29:59.999Z"); // 30 Nov 23:59:59.999 IST
const DEC = new Date("2026-11-30T18:30:00.000Z"); // 1 Dec 00:00 IST
assert.equal(entityOfRow({ branch: "Mumbai", date: NOV }), "RYAN");
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC }), "LADOLCE");
assert.equal(entityOfRow({ branch: "Delhi", date: DEC }), "RYAN");
assert.equal(entityOfRow({ branch: "Mumbai", createdAt: NOV }), "RYAN"); // payables: createdAt
assert.equal(entityOfRow({ branch: "Mumbai" }), "LADOLCE"); // no date = a new entry dated now
assert.equal(entityOfRow("Mumbai"), "LADOLCE");
assert.equal(entityOfRow({ branch: null, date: DEC }), "RYAN");
// settlements follow the document: December Mumbai payment against a November Mumbai payable → Ryan
const novPayable = { _id: "p1", branch: "Mumbai", createdAt: NOV };
const decPayable = { _id: "p2", branch: "Mumbai", createdAt: DEC };
assert.equal(isLegacyDocument(novPayable), true);
assert.equal(isLegacyDocument(decPayable), false);
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC, settles: novPayable }), "RYAN");
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC, settles: decPayable }), "LADOLCE");
setLegacySettlements({ docIds: ["p1"], rowIds: ["t9"] });
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC, payableId: "p1" }), "RYAN");
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC, settlement: { linkedPayableId: "p1" } }), "RYAN");
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC, receivableAllocations: [{ receivableId: "x" }, { receivableId: "p1" }] }), "RYAN");
assert.equal(entityOfRow({ _id: "t9", branch: "Mumbai", date: DEC }), "RYAN");
assert.equal(entityOfRow({ branch: "Mumbai", date: DEC, payableId: "p2" }), "LADOLCE");
assert.equal(rowAllowed("LADOLCE", { branch: "Mumbai", date: NOV }), false);
assert.equal(rowAllowed("RYAN", { branch: "Mumbai", date: NOV }), true);
assert.equal(rowAllowed("ALL", { branch: "Mumbai", date: DEC }), true);

// entityBranchFilter: La Dolce = its branches from the cutover minus legacy settlement rows; Ryan = the complement
assert.deepEqual(entityBranchFilter("ALL"), {});
assert.deepEqual(entityBranchFilter("LADOLCE"), { branch: { $in: ["Mumbai"] }, date: { $gte: CUTOVER_DATE }, _id: { $nin: ["t9"] } });
assert.deepEqual(entityBranchFilter("RYAN", "personal.branch", "surgery.surgeryDate"), {
  $or: [{ "personal.branch": { $nin: ["Mumbai"] } }, { "surgery.surgeryDate": { $not: { $gte: CUTOVER_DATE } } }, { _id: { $in: ["t9"] } }],
});
setLegacySettlements({});
assert.deepEqual(entityBranchFilter("LADOLCE", "branch", "createdAt"), { branch: { $in: ["Mumbai"] }, createdAt: { $gte: CUTOVER_DATE } });
const RY = { $or: [{ branch: { $nin: ["Mumbai"] } }, { date: { $not: { $gte: CUTOVER_DATE } } }] };
const LD = { branch: { $in: ["Mumbai"] }, date: { $gte: CUTOVER_DATE } };
assert.deepEqual(entityBranchFilter("RYAN"), RY);

// mergeBranchFilter
const NONE = { $in: [] };
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: "Delhi" }), { branch: NONE }); // impossible
assert.deepEqual(mergeBranchFilter("RYAN", { branch: "Mumbai" }), { branch: "Mumbai", $and: [RY] }); // Mumbai before the cutover
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: "Mumbai" }), { branch: "Mumbai", $and: [LD] });
assert.deepEqual(mergeBranchFilter("RYAN", { branch: "Delhi", isCancelled: false }), { branch: "Delhi", isCancelled: false }); // no date clause needed
assert.deepEqual(mergeBranchFilter("RYAN", { branch: { $in: ["Delhi", "Patna"] } }), { branch: { $in: ["Delhi", "Patna"] } });
assert.deepEqual(mergeBranchFilter("RYAN", { branch: { $in: ["Delhi", "Mumbai"] } }), { branch: { $in: ["Delhi", "Mumbai"] }, $and: [RY] });
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: { $in: ["Delhi", "Mumbai"] } }), { branch: { $in: ["Mumbai"] }, $and: [LD] });
assert.deepEqual(mergeBranchFilter("LADOLCE", { branch: { $in: ["Patna", "Pune"] } }), { branch: NONE }); // collab-only ∩ La Dolce
assert.deepEqual(mergeBranchFilter("LADOLCE", {}), { $and: [LD] });
assert.deepEqual(mergeBranchFilter("RYAN", undefined), { $and: [RY] });
assert.deepEqual(mergeBranchFilter("ALL", { branch: "Delhi" }), { branch: "Delhi" });
assert.deepEqual(mergeBranchFilter("ALL", {}), {});
// a date range and an $or already in the filter are kept
assert.deepEqual(
  mergeBranchFilter("LADOLCE", { date: { $lte: NOV }, $or: [{ a: 1 }] }),
  { date: { $lte: NOV }, $or: [{ a: 1 }], $and: [LD] },
);
// nested (dotted) field + its date field, other keys kept
assert.deepEqual(
  mergeBranchFilter("LADOLCE", { "personal.branch": "Delhi", status: "x" }, "personal.branch"),
  { "personal.branch": NONE, status: "x" },
);
// unknown operator shape → ANDed, existing $and preserved
assert.deepEqual(
  mergeBranchFilter("LADOLCE", { branch: { $ne: "Delhi" }, $and: [{ a: 1 }] }),
  { branch: { $ne: "Delhi" }, $and: [{ a: 1 }, LD] },
);
// input not mutated
const input = { branch: "Delhi" };
mergeBranchFilter("LADOLCE", input);
assert.deepEqual(input, { branch: "Delhi" });

// branchAllowed: could the branch hold rows of these books — Ryan every branch, La Dolce its own
assert.equal(branchAllowed("RYAN", null), true);
assert.equal(branchAllowed("LADOLCE", null), false);
assert.equal(branchAllowed("LADOLCE", "Mumbai"), true);
assert.equal(branchAllowed("RYAN", "Mumbai"), true);
assert.equal(branchAllowed("ALL", "Mumbai"), true);


// roles / defaults / parsing
assert.equal(isMultiEntityRole("owner"), true);
assert.equal(isMultiEntityRole("super-admin"), true);
assert.equal(isMultiEntityRole("admin"), false);
assert.equal(isMultiEntityUser({ role: "admin", entity: "RYAN" }), true);
assert.equal(isMultiEntityUser({ role: "admin", branch: "All" }), true);
assert.equal(isMultiEntityUser({ role: "admin", entity: "LADOLCE" }), false);
assert.equal(isMultiEntityUser({ role: "admin", branch: "Mumbai" }), false);
assert.equal(isMultiEntityUser({ role: "reception", entity: "RYAN" }), false);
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
    assert.equal(rowAllowed("RYAN", { branch: "Mumbai", date: DEC }), false);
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

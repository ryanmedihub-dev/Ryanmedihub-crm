import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canWriteTransaction as can, branchInScope } from "./transactionPermissions.js";

const ACTIONS = ["create", "update", "delete"];
const user = (role, branch = "Delhi") => ({ role, branch });
const row = (over = {}) => ({ transactionCategory: "SERVICE", branch: "Delhi", ...over });
const ok = (...a) => assert.equal(can(...a), null);
const denied = (...a) => assert.equal(typeof can(...a), "string");

test("role x action", () => {
  for (const action of ACTIONS) {
    for (const r of ["admin", "super-admin", "sales", "reception", "collab", "stock"]) ok(user(r), action, row());
    for (const r of ["surgery", "counsellor", "hr", "hr-admin", "owner", "", undefined]) denied(user(r, "All"), action, row());
    denied(undefined, action, row());
  }
});

test("admins are never limited by branch or row kind", () => {
  for (const action of ACTIONS) ok(user("admin", "Mumbai"), action, row({ branch: "Noida", payableId: "p", isSettlement: true, isReversed: true }));
});

test("branch scope", () => {
  for (const action of ACTIONS) {
    ok(user("collab", "Collab"), action, row({ branch: "Patna" }));
    denied(user("collab", "Collab"), action, row());
    denied(user("stock", "Noida"), action, row());
    ok(user("sales", "All"), action, row({ branch: "Gurgaon" }));
  }
  ok(user("reception"), "update", row(), { branch: "Delhi" });
  denied(user("reception"), "update", row(), { branch: "Noida" });
  denied(user("reception"), "update", row({ branch: "Noida" }), { branch: "Delhi" });
  denied(user("reception"), "delete", row({ branch: undefined }));
  ok(user("reception"), "create", row({ branch: undefined })); // falls back to their own branch
  assert.equal(branchInScope({}, undefined), false);
});

test("scoped roles: settlements and reversals are admin work", () => {
  for (const action of ACTIONS) {
    denied(user("reception"), action, row({ payableId: "p" }));
    denied(user("collab"), action, row({ isSettlement: true }));
  }
  for (const action of ["update", "delete"]) {
    denied(user("reception"), action, row({ isReversed: true }));
    denied(user("reception"), action, row({ reversalOf: "t" }));
  }
});

test("scoped roles: payee type is limited on create only", () => {
  const expense = (type) => row({ transactionCategory: "EXPENSE", expenseGiver: type && { type } });
  for (const type of ["VENDOR", "MANUAL"]) ok(user("reception"), "create", expense(type));
  for (const type of ["EMPLOYEE", undefined]) denied(user("reception"), "create", expense(type));
  ok(user("reception"), "update", expense("EMPLOYEE"));
  ok(user("admin"), "create", expense("EMPLOYEE"));
});

test("every write route and get-by-id use the helper", () => {
  const routes = ["transplant", "service", "medicine", "expense"].flatMap((k) => ACTIONS.map((a) => `${k}/${a}`));
  for (const r of routes) {
    const src = readFileSync(new URL(`../app/api/transactions/${r}/route.js`, import.meta.url), "utf8");
    assert.match(src, /canWriteTransaction\(session\.user/, r);
  }
  assert.match(readFileSync(new URL("../app/api/transactions/get-by-id/route.js", import.meta.url), "utf8"), /branchInScope\(/);
});

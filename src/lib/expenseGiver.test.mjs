import { test } from "node:test";
import assert from "node:assert/strict";
import { expenseGiverPayload as payload } from "./expenseGiver.js";

const form = (over) => ({ isVendor: false, vendorId: "", expenseGiverName: "Asha", ...over });
const employee = { type: "EMPLOYEE", refId: "e1", name: "Asha" };

test("an untouched employee / patient payee keeps its type and link", () => {
  assert.deepEqual(payload(form(), undefined, employee), { type: "EMPLOYEE", vendorId: "", refId: "e1", name: "Asha" });
  assert.equal(payload(form(), undefined, { ...employee, type: "PATIENT" }).refId, "e1");
});

test("a changed payee is sent as the form says", () => {
  assert.deepEqual(payload(form({ expenseGiverName: "Ravi" }), undefined, employee), { type: "MANUAL", vendorId: "", name: "Ravi" });
  assert.deepEqual(payload(form({ isVendor: true, vendorId: "v1" }), "Acme", employee), { type: "VENDOR", vendorId: "v1", name: "Acme" });
  assert.equal(payload(form(), undefined, { type: "MANUAL", name: "Asha" }).type, "MANUAL");
});

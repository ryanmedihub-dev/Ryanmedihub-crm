// Run: MONGODB_URI=mongodb://unused node --import ./scripts/entity/alias-loader.mjs scripts/uploads-empid-check.mjs  (models stubbed, never connects)
import assert from "node:assert/strict";
const { default: Employee } = await import("@/models/Employee");
const { default: Vendor } = await import("@/models/Vendor");
const { default: Payable } = await import("@/models/Payable");
const { default: Patient } = await import("@/models/Patient");
const { resolveRefs, resolvePayeeForRow } = await import("@/lib/uploads/resolveRefs");

const emps = [
  { _id: "e1", name: "Kannu", employeeId: "1070", phone: "9999999999" },
  { _id: "e2", name: "Jyoti Gautam", employeeId: "1051" },
  { _id: "e3", name: "Panav", employeeId: "RM-0194" },
  { _id: "e4", name: "Dinesh", employeeId: "497" },
  { _id: "e5", name: "Dinesh Kumar", employeeId: "497" },
];
const chain = (rows) => ({ select: () => ({ lean: async () => rows }) });
let empQuery;
Employee.find = (q) => { empQuery = q; return chain(emps); };
Vendor.find = () => chain([]);
Payable.find = () => chain([]);
Patient.find = () => chain([]);

const refs = await resolveRefs([{ purpose: "SALARY", payeeLookup: "1070" }]);
assert.deepEqual(empQuery, { isactive: true, mergedInto: null });
const opts = { defaultKindForPurpose: () => "EMPLOYEE", deriveRequirements: () => ({ needsSubType: false }) };
const run = (payeeLabel, payeeLookup) => resolvePayeeForRow({ purpose: "SALARY", payeeLabel, payeeLookup }, refs, opts);

let r = run("Kannu", "1070");
assert.equal(r.refId, "e1"); assert.equal(r.warnings.length, 0); assert.equal(r.errors.length, 0);
r = run("Jyoti", "1051");
assert.equal(r.refId, "e2"); assert.equal(r.label, "Jyoti Gautam"); assert.match(r.warnings[0], /belongs to "Jyoti Gautam"/);
r = run("Panav", "rm-0194");
assert.equal(r.refId, "e3");
r = run("dinesh", "497");
assert.equal(r.refId, null); assert.match(r.errors[0], /e4.*e5.*consider merging/);
r = run("Nobody", "5555");
assert.equal(r.refId, null); assert.match(r.errors[0], /not found/);
r = run("Kannu", "9999999999");
assert.equal(r.refId, "e1");
console.log("uploads-empid-check: all assertions passed");

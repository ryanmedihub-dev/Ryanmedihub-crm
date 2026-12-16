import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLeadRows, creditLeads, parseLeadDate, planSpend } from "./marketing.js";

const P = (id, phone, createdAt) => ({ id, phone, createdAt: new Date(createdAt) });
const L = (id, phone, leadDate) => ({ id, phone, leadDate: new Date(leadDate) });

test("lead before the patient is credited", () => {
  const m = creditLeads([L("a", "9999999999", "2026-11-01")], [P("p", "9999999999", "2026-11-05")]);
  assert.deepEqual(m.get("a"), { patientId: "p", credited: true, alreadyPatient: false });
});

test("lead after the patient is 'already a patient'", () => {
  const m = creditLeads([L("a", "9999999999", "2026-11-10")], [P("p", "9999999999", "2026-11-05")]);
  assert.deepEqual(m.get("a"), { patientId: "p", credited: false, alreadyPatient: true });
});

test("two campaigns: the most recent lead before the patient wins", () => {
  const m = creditLeads([L("old", "9", "2026-10-01"), L("recent", "9", "2026-11-01"), L("after", "9", "2026-11-20")], [P("p", "9", "2026-11-05")]);
  assert.equal(m.get("recent").credited, true);
  assert.equal(m.get("old").credited, false);
  assert.equal(m.get("old").alreadyPatient, false);
  assert.equal(m.get("after").alreadyPatient, true);
});

test("no patient, no entry; the earliest patient with the phone counts", () => {
  const m = creditLeads([L("a", "1", "2026-11-01"), L("b", "2", "2026-11-01")], [P("late", "2", "2026-12-01"), P("early", "2", "2026-11-02")]);
  assert.equal(m.has("a"), false);
  assert.equal(m.get("b").patientId, "early");
});

test("phone formats normalise the same", () => {
  const rows = checkLeadRows([{ Phone: "+91 98765-43210" }, { Phone: "098765 43210" }, { Phone: "919876543210" }, { Phone: "9876543210" }], { today: new Date("2026-12-16T06:00:00Z") });
  assert.deepEqual(rows.map((r) => r.lead.phoneNormalized), Array(4).fill("9876543210"));
  assert.deepEqual(rows.map((r) => r.status), ["new", "duplicateInFile", "duplicateInFile", "duplicateInFile"]);
});

test("row checks", () => {
  const today = new Date("2026-12-16T06:00:00Z");
  const [bad, exists, blankDate, future, extra] = checkLeadRows([
    { Phone: "12345", "Lead date": "01/12/2026" },
    { Phone: "9000000001", "Lead date": "2026-12-01" },
    { Phone: "9000000002", "Lead date": "" },
    { Phone: "9000000003", "Lead date": "01/01/2027" },
    { Phone: "9000000004", "Lead date": "46000", Budget: "50k" },
  ], { existingPhones: new Set(["9000000001"]), today });
  assert.equal(bad.status, "invalid");
  assert.equal(exists.status, "exists");
  assert.equal(blankDate.status, "new");
  assert.match(blankDate.warnings[0], /today/);
  assert.equal(future.status, "invalid");
  assert.deepEqual(extra.lead.extraDetails, [{ label: "Budget", value: "50k" }]);
});

test("lead dates", () => {
  const ist = (d) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  assert.equal(ist(parseLeadDate("05/11/2026")), "2026-11-05");
  assert.equal(ist(parseLeadDate("5-11-26")), "2026-11-05");
  assert.equal(ist(parseLeadDate("2026-11-05")), "2026-11-05");
  assert.equal(ist(parseLeadDate("46000")), "2025-12-09");
  assert.equal(parseLeadDate("31/02/2026"), null);
  assert.equal(parseLeadDate("tomorrow"), null);
});

test("entering spend twice for a day keeps one row", () => {
  const first = planSpend([], [{ campaignId: "c1", amount: 500 }]);
  assert.equal(first.inserts.length, 1);
  const second = planSpend([{ _id: "r1", campaignId: "c1" }], [{ campaignId: "c1", amount: 700 }]);
  assert.deepEqual(second, { updates: [{ _id: "r1", entry: { campaignId: "c1", amount: 700 } }], inserts: [], removes: [] });
  const dupes = planSpend([{ _id: "r1", campaignId: "c1" }, { _id: "r2", campaignId: "c1" }], [{ campaignId: "c1", amount: 1 }]);
  assert.deepEqual(dupes.removes, ["r2"]);
  assert.deepEqual(planSpend([{ _id: "r1", campaignId: "c1" }], [{ campaignId: "c1", amount: "" }]).removes, ["r1"]);
});

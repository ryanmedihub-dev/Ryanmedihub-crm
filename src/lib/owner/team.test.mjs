import { test } from "node:test";
import assert from "node:assert/strict";
import { roleGroupOf } from "./definitions.js";
import { formatTenure } from "./format.js";
import { columnSetFor } from "./teamColumns.js";

test("role groups from free-text roles", () => {
  const want = {
    Agent: "agents", "Tele Caller": "agents", telecaller: "agents", Counsellor: "counsellors", "Executive Consultant": "counsellors",
    Doctor: "doctors", "Medical Director": "doctors", Driver: "other", "OT Staff": "technicians", Implanter: "technicians", "Sr Lab Technician": "technicians",
    Receptionist: "reception", Cordinator: "reception", HR: "hr", "HR Recruiter": "hr", Accountant: "finance", "MIS Executive": "finance",
    "Digital Marketer": "marketing", "Team Leader": "management", CEO: "management", "Office Boy": "other", "": "other", undefined: "other",
  };
  for (const [role, group] of Object.entries(want)) assert.equal(roleGroupOf(role === "undefined" ? undefined : role), group, role);
});

test("tenure", () => {
  const now = new Date("2026-12-16T10:00:00Z");
  assert.equal(formatTenure("2025-09-10", now), "1 yr 3 mo");
  assert.equal(formatTenure("2026-07-20", now), "4 mo");
  assert.equal(formatTenure("2025-12-16", now), "1 yr");
  assert.equal(formatTenure("2026-12-15", now), "1 day");
  assert.equal(formatTenure(null, now), "—");
});

test("columns per role tab", () => {
  assert.ok(columnSetFor("agents").includes("revenue"));
  assert.ok(columnSetFor("counsellors").includes("packageValue"));
  assert.deepEqual(columnSetFor("doctors"), columnSetFor("technicians"));
  assert.deepEqual(columnSetFor("hr"), columnSetFor(""));
  for (const g of ["agents", "counsellors", "doctors", "hr"]) assert.equal(columnSetFor(g)[0], "name");
});

import { LOW_STOCK_UNITS, stockState, stockValue } from "./definitions.js";

test("stock expiry and level", () => {
  const now = new Date("2026-12-16T06:00:00Z");
  const at = (d) => stockState({ totalQuantity: 5, expiry: d }, now);
  assert.equal(at("2026-12-16T00:00:00Z").expired, true); // expiry date reached
  assert.equal(at("2026-12-17T00:00:00Z").expired, false);
  assert.equal(at("2026-12-17T00:00:00Z").expiring30, true);
  assert.equal(at("2027-02-01T00:00:00Z").expiring30, false);
  assert.equal(at("2027-02-01T00:00:00Z").expiring90, true);
  assert.equal(at(null).expired, false); // no expiry recorded is not expired
  assert.equal(at(null).daysToExpiry, null);
  assert.deepEqual([0, -2, 1, LOW_STOCK_UNITS, LOW_STOCK_UNITS + 1].map((q) => { const s = stockState({ totalQuantity: q }, now); return [s.out, s.low]; }),
    [[true, false], [true, false], [false, true], [false, true], [false, false]]);
});

test("stock value with missing cost", () => {
  assert.deepEqual(stockValue([{ totalQuantity: 2, purchaseAmt: 100, mrp: 150 }, { totalQuantity: 3, mrp: 10 }, { totalQuantity: -4, purchaseAmt: 50, mrp: 60 }]), { cost: 200, mrp: 330, noCost: 1 });
});

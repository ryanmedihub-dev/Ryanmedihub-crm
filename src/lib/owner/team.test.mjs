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

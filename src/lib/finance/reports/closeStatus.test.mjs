import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused";
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { closeStatusFromPeriods } = await import("./closeStatus.js");

const d = (s) => new Date(`${s}T00:00:00+05:30`);
const seed = { branch: "Delhi", periodStart: d("2026-04-01"), periodEnd: d("2026-04-01"), isClosed: true };
const nov = { periodStart: d("2026-11-01"), periodEnd: d("2026-11-30"), isClosed: true, closedAt: d("2026-12-02"), closedBy: { name: "A" } };

test("close status labels", () => {
  assert.equal(closeStatusFromPeriods([]).label, "Never closed");
  const s = closeStatusFromPeriods([seed]);
  assert.equal(s.label, "Opening set on 1 Apr 2026 · never closed");
  assert.equal(s.lastClosedPeriod, null);
  const c = closeStatusFromPeriods([seed, nov]);
  assert.equal(c.label, "Closed up to 30 Nov 2026");
  assert.equal(c.lastClosedPeriod.closedBy, "A");
  assert.ok(c.openingSetOn);
  // a branch filter picks that branch's seed; a branch-level close isn't an account close
  assert.equal(closeStatusFromPeriods([seed], "Pune").label, "Never closed");
  assert.equal(closeStatusFromPeriods([seed], "Delhi").label, "Opening set on 1 Apr 2026 · never closed");
  assert.equal(closeStatusFromPeriods([seed, { ...nov, branch: "Delhi" }]).label, "Opening set on 1 Apr 2026 · never closed");
  // a reopened (not closed) period doesn't count
  assert.equal(closeStatusFromPeriods([seed, { ...nov, isClosed: false }]).label, "Opening set on 1 Apr 2026 · never closed");
});

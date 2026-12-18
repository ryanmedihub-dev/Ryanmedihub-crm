import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { matrixOf, reconcile } = await import("./marketingDept.js");

const at = (day) => new Date(`${day}T00:00:00+05:30`); // stored as IST midnight
const S = (day, campaignId, platform, amount, branch = "Delhi") => ({ date: at(day), campaignId, platform, amount, branch, campaignName: `c${campaignId}` });

test("spend matrix: IST days, two entries of a day added, totals agree", () => {
  const rows = [S("2026-11-01", "a", "Meta", 100), S("2026-11-01", "a", "Meta", 50), S("2026-11-30", "b", "Google", 70.5, "Mumbai"), S("2026-12-01", "a", "Meta", 999)];
  const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
  const m = matrixOf(days, rows, new Map([["a", { name: "Hair FUE" }]]));
  assert.equal(m.days[0].amounts.a, 150);
  assert.equal(m.days[29].amounts.b, 70.5);
  assert.deepEqual(m.campaigns.map((c) => [c.name, c.total]), [["Hair FUE", 150], ["cb", 70.5]]);
  assert.equal(m.total, 1219.5); // the caller passes the month's rows; a day outside is not in a column
  assert.equal(m.days.reduce((s, d) => s + d.total, 0), 220.5);
  assert.deepEqual(m.byBranch.map((b) => b.key), ["Delhi", "Mumbai"]);
});

test("reconciliation: per month and platform, newest first; other Marketing types kept apart", () => {
  const spend = [S("2026-10-31", "a", "Meta", 100), S("2026-11-01", "a", "Meta", 40), S("2026-11-02", "b", "Google", 10)];
  const pays = [{ month: "2026-11", type: "Meta ads", amount: 200 }, { month: "2026-11", type: "Ai Sensy", amount: 5 }, { month: "2026-10", type: "Google ads", amount: 30 }];
  const r = reconcile(["2026-10", "2026-11"], spend, pays);
  assert.deepEqual(r.rows.map((x) => [x.month, x.platform, x.entered, x.paid, x.difference]), [
    ["2026-11", "Meta", 40, 200, 160], ["2026-11", "Google", 10, 0, -10], ["2026-10", "Meta", 100, 0, -100], ["2026-10", "Google", 0, 30, 30],
  ]);
  assert.deepEqual(r.totals, { entered: 150, paid: 230, difference: 80 });
  assert.equal(r.otherPayments, 5);
});

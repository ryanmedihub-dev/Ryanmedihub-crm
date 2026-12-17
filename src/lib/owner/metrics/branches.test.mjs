import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused";
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { targetMonth } = await import("./branches.js");
const { contextBlock, parsePageContext } = await import("../ai/pageContext.js");

test("branch targets show only for this month so far or one whole month", () => {
  const now = new Date("2026-12-17T08:00:00Z");
  const m = (from, to) => targetMonth({ from, to }, now);
  assert.deepEqual(m("2026-12-01", "2026-12-17"), { year: 2026, month: 12 }); // This month
  assert.deepEqual(m("2026-11-01", "2026-11-30"), { year: 2026, month: 11 }); // Last month
  assert.equal(m("2026-12-17", "2026-12-17"), null); // Today
  assert.equal(m("2026-12-01", "2026-12-10"), null); // part of the month
  assert.equal(m("2026-11-01", "2026-12-17"), null); // two months
});

test("the assistant reads an open branch page with branches.detail, by branch name", () => {
  const pc = parsePageContext({ route: "/owner/branches/Delhi", record: { type: "branch", id: "Delhi", label: "Delhi" } });
  assert.match(contextBlock(pc, "ask"), /branches_detail \(branch: "Delhi"\)/);
});

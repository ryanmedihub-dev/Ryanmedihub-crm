import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";

process.env.MONGODB_URI ||= "mongodb://unused";
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { monthWindow, progressOf, parseMonth, parseTargetSheet, SCOPE_METRICS, METRIC_LABELS, TARGET_METRICS } = await import("./targets.js");

const dec17 = new Date("2026-12-17T08:00:00Z"); // 17 Dec, 13:30 IST

test("pace on day 17 of a 31-day month is 54.8%", () => {
  const w = monthWindow(2026, 12, dec17);
  assert.deepEqual([w.state, w.from, w.to, w.days, w.elapsed, w.pace], ["current", "2026-12-01", "2026-12-17", 31, 17, 54.8]);
});

test("IST day decides the month and the elapsed days", () => {
  const w = monthWindow(2026, 12, new Date("2026-11-30T19:00:00Z")); // 1 Dec 00:30 IST
  assert.deepEqual([w.state, w.elapsed, w.to], ["current", 1, "2026-12-01"]);
  assert.equal(monthWindow(2026, 11, new Date("2026-11-30T19:00:00Z")).state, "past");
});

test("past month uses the full month; future month has no pace", () => {
  const past = monthWindow(2026, 11, dec17);
  assert.deepEqual([past.state, past.to, past.elapsed, past.pace], ["past", "2026-11-30", 30, 100]);
  const p = progressOf(200, 150, past);
  assert.deepEqual([p.achievement, p.projected, p.status], [75, 150, "behind"]); // 75 < 100 − 20
  const fut = monthWindow(2027, 1, dec17);
  assert.deepEqual([fut.state, fut.elapsed, fut.pace], ["future", 0, 0]);
  assert.equal(progressOf(100, 0, fut).status, null);
});

test("projection and status thresholds", () => {
  const w = monthWindow(2026, 12, dec17); // pace 54.8
  const p = progressOf(310, 85, w);
  assert.equal(p.projected, 155); // 85 / 17 × 31
  assert.equal(p.achievement, 27.4);
  assert.equal(p.status, "behind"); // 27.4 < 34.8
  assert.equal(progressOf(100, 35, w).status, "on track"); // 35 ≥ 34.8
  assert.equal(progressOf(100, 64.7, w).status, "on track"); // under 64.8
  assert.equal(progressOf(100, 64.8, w).status, "ahead");
  assert.equal(progressOf(0, 5, w).achievement, null);
});

test("parseMonth defaults to this IST month and refuses nonsense", () => {
  assert.deepEqual(parseMonth({}, dec17), { year: 2026, month: 12 });
  assert.deepEqual(parseMonth({ year: "2026", month: "3" }, dec17), { year: 2026, month: 3 });
  assert.throws(() => parseMonth({ year: 2026, month: 13 }));
});

test("sheet import: values read, unknown rows and non-numbers reported, n/a metrics ignored", () => {
  const items = { company: [{ id: "", name: "Whole company" }], branch: [{ id: "Delhi", name: "Delhi" }], tl: [], agent: [{ id: "a1", name: "Asha" }], counsellor: [] };
  const head = ["Scope", "ID", "Name", ...TARGET_METRICS.map((m) => METRIC_LABELS[m])];
  const col = (m) => head.indexOf(METRIC_LABELS[m]);
  const row = (scope, id, name, vals) => { const r = [scope, id, name, ...TARGET_METRICS.map(() => "")]; for (const [m, v] of Object.entries(vals)) r[col(m)] = v; return r; };
  const ws = XLSX.utils.aoa_to_sheet([head,
    row("company", "", "Whole company", { revenue: 21000000 }),
    row("branch", "Delhi", "Delhi", { converted: 40, revenue: "₹5,00,000" }),
    row("agent", "a1", "Asha", { converted: 8, surgeries: 3 }), // surgeries: not an agent target
    row("agent", "zz", "Gone", { converted: 1 }),
    row("branch", "Delhi", "Delhi", { appointments: "lots" }),
  ]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "T");
  const { rows, errors, errorCount } = parseTargetSheet(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }), items);
  assert.deepEqual(rows, [
    { scope: "company", scopeId: "", metric: "revenue", value: 21000000 },
    { scope: "branch", scopeId: "Delhi", metric: "converted", value: 40 },
    { scope: "branch", scopeId: "Delhi", metric: "revenue", value: 500000 },
    { scope: "agent", scopeId: "a1", metric: "converted", value: 8 },
  ]);
  assert.equal(errorCount, 2);
  assert.match(errors[0], /unknown agent "zz"/);
  assert.ok(!SCOPE_METRICS.agent.includes("surgeries"));
});

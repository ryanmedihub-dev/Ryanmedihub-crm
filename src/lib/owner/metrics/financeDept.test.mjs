import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { dailyBalances, lastMonthEnd, periodRows } = await import("./financeDept.js");
const { expenseTreeOf } = await import("./financeDocs.js");

test("ledger: daily closing balance = opening + Σ in − Σ out up to that day, carried over empty days", () => {
  const opening = 1000;
  const moves = [["2026-11-01", 500], ["2026-11-01", -200], ["2026-11-03", -1500.25], ["2026-11-04", 300]];
  // computeLedger byDay: the running delta after each day's last entry.
  let run = 0;
  const byDay = new Map();
  for (const [day, signed] of moves) { run += signed; byDay.set(day, opening + run); }
  const rows = [...byDay].map(([_id, runningBalance]) => ({ _id, runningBalance }));
  const out = dailyBalances(opening, rows, ["2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]);
  assert.deepEqual(out.map((r) => r.balance), [1000, 1300, 1300, -200.25, 99.75, 99.75]);
  const totalIn = moves.filter(([, v]) => v > 0).reduce((s, [, v]) => s + v, 0), totalOut = -moves.filter(([, v]) => v < 0).reduce((s, [, v]) => s + v, 0);
  assert.equal(out.at(-1).balance, Math.round((opening + totalIn - totalOut) * 100) / 100);
});

test("period status: last close, seeds apart, reopen history, behind when not closed up to last month", () => {
  assert.equal(lastMonthEnd("2026-12-18"), "2026-11-30");
  assert.equal(lastMonthEnd("2027-01-01"), "2026-12-31");
  const d = (s) => new Date(`${s}T00:00:00Z`);
  const periods = [
    { account: "Cash Book", periodStart: d("2026-04-01"), periodEnd: d("2026-04-01"), isClosed: true, openingBalance: 500, closingBalance: 500 }, // opening seed
    { account: "Cash Book", periodStart: d("2026-10-01"), periodEnd: d("2026-10-31"), isClosed: true, openingBalance: 700, closingBalance: 900, closedBy: { name: "A" }, closedAt: d("2026-11-02") },
    { account: "Cash Book", periodStart: d("2026-11-01"), periodEnd: d("2026-11-30"), isClosed: false, openingBalance: 900, closingBalance: 950, log: [{ action: "Reopened", performedBy: { name: "B" }, reason: "late bill" }] },
    { account: "HDFC Skin", periodStart: d("2026-11-01"), periodEnd: d("2026-11-30"), isClosed: true, openingBalance: 1, closingBalance: 2 },
  ];
  const [cash, hdfc, paytm] = periodRows(["Cash Book", "HDFC Skin", "Paytm"], periods, "2026-12-18");
  assert.equal(cash.lastClosed.opening, 700);
  assert.equal(cash.lastClosed.by, "A");
  assert.deepEqual(cash.opening, { amount: 500, asOf: d("2026-04-01") });
  assert.equal(cash.reopens.length, 1);
  assert.equal(cash.reopens[0].reason, "late bill");
  assert.equal(cash.behind, true); // closed up to October only
  assert.equal(hdfc.behind, false);
  assert.equal(paytm.lastClosed, null);
  assert.equal(paytm.behind, true);
  assert.equal(cash.closeLabel, "Closed up to 31 Oct 2026");
  assert.equal(paytm.closeLabel, "Never closed");
});

test("expense tree: heads and sub-types add up, previous period kept, biggest first", () => {
  const cur = [{ _id: { h: "Rent", s: "Delhi" }, amount: 100, count: 1 }, { _id: { h: "Rent", s: "Noida" }, amount: 50.5, count: 2 }, { _id: { h: "Marketing", s: "Meta ads" }, amount: 300, count: 3 }];
  const prev = [{ _id: { h: "Rent", s: "Delhi" }, amount: 90, count: 1 }, { _id: { h: "Salary", s: "Unspecified" }, amount: 40, count: 1 }];
  const tree = expenseTreeOf(cur, prev);
  assert.deepEqual(tree.map((h) => h.key), ["Marketing", "Rent", "Salary"]);
  const rent = tree[1];
  assert.equal(rent.amount, 150.5);
  assert.equal(rent.count, 3);
  assert.equal(rent.previous, 90);
  assert.equal(rent.subTypes.reduce((s, x) => s + x.amount, 0), rent.amount);
  assert.deepEqual(tree[2], { key: "Salary", amount: 0, count: 0, previous: 40, subTypes: [{ key: "Unspecified", amount: 0, count: 0, previous: 40 }] });
});

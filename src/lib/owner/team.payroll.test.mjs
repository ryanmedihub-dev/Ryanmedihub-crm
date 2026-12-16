import { test } from "node:test";
import assert from "node:assert/strict";
import { mergePayroll } from "./payroll.js";

const m = (raised, pending) => ({ raised, paid: raised - pending, pending });
const emp = (id, extra) => ({ id, name: id, employeeId: "", branch: "Delhi", role: "Agent", ...extra });

test("incentive only + salary not raised → one row", () => {
  const { rows, totals } = mergePayroll([emp("a", { salary: m(0, 0), incentive: m(5000, 5000) })], [emp("a", { baseSalary: 30000 })]);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].notRaised, rows[0].baseSalary, rows[0].incentive.raised], [true, 30000, 5000]);
  assert.deepEqual([totals.notRaised, totals.notRaisedSalary, totals.incentive.raised], [1, 30000, 5000]);
});
test("salary + incentive → one row", () => {
  const { rows, totals } = mergePayroll([emp("a", { salary: m(20000, 0), incentive: m(3000, 1000) })], []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].notRaised, false);
  assert.deepEqual([totals.salary.raised, totals.incentive.pending, totals.notRaised], [20000, 1000, 0]);
});
test("not raised only → one row; ids never repeat", () => {
  const { rows, totals } = mergePayroll([emp("b", { salary: m(1, 1) })], [emp("a", { baseSalary: 9000 }), emp("c", { baseSalary: 1000 })]);
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map((r) => r.id)).size, 3);
  assert.deepEqual([totals.notRaised, totals.notRaisedSalary], [2, 10000]);
});

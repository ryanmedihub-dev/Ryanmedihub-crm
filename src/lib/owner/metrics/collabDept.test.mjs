import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { statementRows } = await import("./collabDept.js");
const { expiryBuckets } = await import("./inventoryDept.js");

const d = (day) => new Date(`${day}T00:00:00Z`);
const doc = (id, side, day, total, done) => ({ id, side, createdAt: d(day), total, done, case: null });

test("collab statement: closing = Σ receivable pending − Σ payable pending, overpaid and other settlements kept apart", () => {
  const docs = [
    doc("r1", "R", "2026-11-02", 20000, 5000), // they owe 15,000
    doc("p1", "P", "2026-11-03", 30000, 30000), // paid in full
    doc("p2", "P", "2026-11-04", 10000, 12000), // paid 2,000 beyond: pending 0
    doc("r2", "R", "2026-11-05", 8000, 3000), // 1,000 of it settled by an advance, not a listed payment
  ];
  const lines = [
    { id: "t1", docId: "r1", date: d("2026-11-10"), amount: 5000, kind: "Payment" },
    { id: "t2", docId: "p1", date: d("2026-11-11"), amount: 30000, kind: "Settlement" },
    { id: "t3", docId: "p2", date: d("2026-11-12"), amount: 12000, kind: "Payment" },
    { id: "t4", docId: "r2", date: d("2026-11-12"), amount: 2000, kind: "Payment" },
  ];
  const rows = statementRows(docs, lines);
  const pending = (x) => Math.max(x.total - x.done, 0);
  const want = docs.reduce((s, x) => s + (x.side === "R" ? 1 : -1) * pending(x), 0);
  assert.equal(want, 20000);
  assert.equal(rows.at(-1).balance, want);
  assert.ok(rows.some((r) => r.kind.startsWith("Paid beyond") && r.amount === -2000));
  assert.ok(rows.some((r) => r.kind.startsWith("Settled another way") && r.amount === -1000));
  for (let i = 1; i < rows.length; i += 1) assert.ok(new Date(rows[i].date) >= new Date(rows[i - 1].date), "oldest first");
  let run = 0;
  for (const r of rows) { run += r.amount; assert.equal(r.balance, Math.round(run * 100) / 100); }
});

test("expiry buckets: each item in one bucket by days left, value at cost of what is left", () => {
  const S = (daysToExpiry, totalQuantity, purchaseAmt) => ({ daysToExpiry, totalQuantity, purchaseAmt, mrp: 1 });
  const b = expiryBuckets([S(-3, 2, 10), S(0, 1, 5), S(29, 4, 1), S(30, 1, 100), S(89, 1, 7), S(90, 9, 9), S(null, 5, 5), S(10, -2, 3), S(45, 3, 0)]);
  assert.deepEqual(b.map((x) => [x.key, x.count, x.value, x.noCost]), [["expired", 1, 20, 0], ["30", 3, 9, 0], ["60", 2, 100, 1], ["90", 1, 7, 0]]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalId, foldMerged } from "./merged.js";

const map = new Map([["dup", "mid"], ["mid", "main"], ["x", "y"], ["y", "x"]]);

test("a merged employee counts as the one who was kept", () => {
  assert.equal(canonicalId(map, "dup"), "main"); // merged twice
  assert.equal(canonicalId(map, "other"), "other");
  canonicalId(map, "x"); // a loop must not hang
  const rows = [{ who: "dup", revenue: 10, payments: 1 }, { who: "main", revenue: 5, payments: 2 }, { who: "other", revenue: 1, payments: 1 }];
  assert.deepEqual(foldMerged(rows, map, "who", ["revenue", "payments"]), [{ who: "main", revenue: 15, payments: 3 }, { who: "other", revenue: 1, payments: 1 }]);
  assert.equal(rows[0].revenue, 10); // input untouched
});

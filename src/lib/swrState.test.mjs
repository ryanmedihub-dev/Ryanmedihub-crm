import { test } from "node:test";
import assert from "node:assert/strict";
import { swrState } from "./swrState.js";

test("swrState: fresh, stale by age or by a CRM write, gone by hard age or a panel write", () => {
  const at = 1_000_000, W = { v: "1", sv: "a", soft: 60, hard: 900 };
  const e = { v: "1", sv: "a", at };
  assert.equal(swrState(e, { ...W, now: at + 59_000 }), "HIT");
  assert.equal(swrState(e, { ...W, now: at + 60_000 }), "STALE");
  assert.equal(swrState(e, { ...W, v: "2", now: at + 1_000 }), "STALE"); // a CRM write bumped "owner"
  assert.equal(swrState(e, { ...W, now: at + 900_000 }), "MISS");
  assert.equal(swrState(e, { ...W, sv: "b", now: at + 1_000 }), "MISS"); // the panel's own write
  assert.equal(swrState(e, { ...W, fresh: true, now: at }), "MISS");
  assert.equal(swrState(null, { ...W, now: at }), "MISS");
  assert.equal(swrState({ v: "1", sv: "a" }, { ...W, now: at }), "MISS"); // old-format entry (no "at")
});

import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { ageBucket, boardState, packageBand } = await import("./clinic.js");

test("board: not seen is waiting until the day is over", () => {
  const today = "2026-12-17";
  assert.equal(boardState("NOT_VISITED", today, today), "waiting");
  assert.equal(boardState("NEW", "2026-12-18", today), "waiting");
  assert.equal(boardState("NOT_VISITED", "2026-12-16", today), "missed");
  assert.equal(boardState("NOT_CONVERTED", today, today), "came");
  for (const s of ["BOOKING_DONE", "SURGERY_BOOKED", "CLOSED"]) assert.equal(boardState(s, today, today), "converted");
});

test("dues age and package bands at their edges", () => {
  assert.deepEqual([null, 0, 30, 31, 60, 61, 90, 91].map(ageBucket), ["none", "0-30", "0-30", "31-60", "31-60", "61-90", "61-90", "90+"]);
  assert.deepEqual([0, null, 24_999, 25_000, 99_999, 1_00_000, 1_50_000].map(packageBand), [-1, -1, 0, 1, 3, 4, 5]);
});

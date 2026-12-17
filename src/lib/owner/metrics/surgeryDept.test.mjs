import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { graftBand, isOlderThan, waitBucket, waitingKind } = await import("./surgeryDept.js");

test("likely operated: records that follow a surgery, not a PRP patient's sessions", () => {
  assert.equal(waitingKind({ technique: "FUE" }), "surgery");
  assert.equal(waitingKind({ technique: "" }), "surgery");
  assert.equal(waitingKind({ technique: "FUE", sessions: 2 }), "operated");
  assert.equal(waitingKind({ technique: "PRP", sessions: 6 }), "sessions");
  assert.equal(waitingKind({ technique: "GFC" }), "sessions");
  for (const sign of [{ headwash: new Date() }, { bandage: new Date() }, { grafts: 2500 }, { team: true }]) assert.equal(waitingKind({ technique: "PRP", ...sign }), "operated");
  assert.equal(waitingKind({ technique: "FUE", grafts: 0, team: false }), "surgery");
});

test("waiting ages and graft bands at their edges; no payment on record counts as older", () => {
  assert.deepEqual([null, 0, 14, 15, 30, 31, 60, 61].map(waitBucket), ["none", "0-14", "0-14", "15-30", "15-30", "31-60", "31-60", "60+"]);
  assert.deepEqual([null, 14, 15].map((d) => isOlderThan(14)({ daysSincePayment: d })), [true, false, true]);
  assert.deepEqual([null, 0, 1499, 1500, 4500].map(graftBand), [-1, -1, 0, 1, 4]);
});

import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { validatePipeline, redact, booksKeysKnown } = await import("./queryData.js");
const mongoose = (await import("mongoose")).default;

const v = (c, p, o) => validatePipeline(c, JSON.stringify(p), o);
const throws = (fn, rx) => assert.throws(fn, rx);

test("denies $out nested in $facet", () => throws(() => v("transactions", [{ $facet: { a: [{ $match: {} }, { $out: "x" }] } }]), /\$out is not allowed/));
test("denies $lookup from users", () => throws(() => v("patients", [{ $lookup: { from: "users", localField: "a", foreignField: "b", as: "u" } }]), /users.*not allowed/));
test("denies $lookup pipeline with a denied stage", () => throws(() => v("patients", [{ $lookup: { from: "transactions", pipeline: [{ $merge: "x" }], as: "t" } }]), /\$merge/));
test("denies $where deep in a $match", () => throws(() => v("leads", [{ $match: { $and: [{ $where: "1" }] } }]), /\$where/));
test("denies a collection that isn't allowed", () => throws(() => v("users", []), /not allowed/));
test("denies reading medical fields", () => {
  throws(() => v("patients", [{ $project: { x: "$medical.history" } }]), /not available/);
  throws(() => v("patients", [{ $match: { "medical.diabetes": true } }]), /not available/);
});

test("converts $date and $oid", () => {
  const id = "6b0d68676e31f21ea7e268cd";
  const [m] = v("leads", [{ $match: { createdAt: { $gte: { $date: "2026-11-30T18:30:00Z" } }, _id: { $oid: id } } }]);
  assert.ok(m.$match.createdAt.$gte instanceof Date);
  assert.equal(m.$match.createdAt.$gte.toISOString(), "2026-11-30T18:30:00.000Z");
  assert.ok(m.$match._id instanceof mongoose.Types.ObjectId);
  throws(() => v("leads", [{ $match: { n: { $numberLong: "1" } } }]), /not supported/);
});

test("appends $limit, keeps a smaller final one", () => {
  assert.deepEqual(v("leads", [{ $match: {} }]).at(-1), { $limit: 200 });
  assert.deepEqual(v("leads", [{ $limit: 10 }]).at(-1), { $limit: 10 });
  assert.deepEqual(v("leads", [{ $limit: 5000 }]).at(-1), { $limit: 200 });
});

test("finance collections get the books first", () => {
  const p = v("transactions", [{ $match: {} }], { entity: "LADOLCE" });
  assert.ok(Object.keys(p[0].$match).length > 0);
  assert.equal(v("leads", [{ $count: "n" }], { entity: "LADOLCE" })[0].$count, "n");
  assert.ok(booksKeysKnown());
});

test("redacts nested medical", () => {
  const out = redact([{ name: "A", medical: { x: 1 }, nested: { list: [{ medical: 2, documents: [1], ok: 3 }] } }]);
  assert.deepEqual(out, [{ name: "A", nested: { list: [{ ok: 3 }] } }]);
});

test("rejects 16 stages and non-arrays", () => {
  throws(() => v("leads", Array.from({ length: 16 }, () => ({ $match: {} }))), /At most 15/);
  throws(() => v("leads", { $match: {} }), /JSON array/);
  throws(() => validatePipeline("leads", "{nope"), /not valid JSON/);
  throws(() => v("leads", [{ $match: {}, $sort: { a: 1 } }]), /exactly one operator/);
});

test("metric results keep money receipts, lose medical and documents", async () => {
  const { METRIC_REDACTED } = await import("./queryData.js");
  const out = redact({ receipts: 5, medical: { hiv: "x" }, documents: { images: ["u"] }, name: "A" }, METRIC_REDACTED);
  assert.deepEqual(out, { receipts: 5, name: "A" });
});

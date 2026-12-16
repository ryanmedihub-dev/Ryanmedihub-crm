import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PERIOD_PROPS, validateParams } from "./params.js";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { listDatasets, listMetrics, runMetric } = await import("./registry.js");

const schema = {
  type: "object",
  properties: { ...PERIOD_PROPS, groupBy: { type: "string", enum: ["day", "week"] }, limit: { type: "integer", minimum: 1, maximum: 5 }, ids: { type: "array", items: { type: "string" } } },
  required: ["from"],
  additionalProperties: false,
};
const bad = (params, message) => assert.throws(() => validateParams(schema, params), { name: "OwnerParamError", message });

test("validator", () => {
  assert.deepEqual(validateParams(schema, { from: "2026-12-01", groupBy: "day", limit: 5, to: undefined }), { from: "2026-12-01", groupBy: "day", limit: 5 });
  bad({}, /from is required/);
  bad({ from: "" }, /from is required/);
  bad({ from: "1 Dec" }, /from is not valid/);
  bad({ from: "2026-12-01", groupBy: "year" }, /one of: day, week/);
  bad({ from: "2026-12-01", limit: 0 }, /at least 1/);
  bad({ from: "2026-12-01", limit: 6 }, /at most 5/);
  bad({ from: "2026-12-01", limit: 1.5 }, /must be integer/);
  bad({ from: "2026-12-01", limit: "5" }, /must be integer/);
  bad({ from: "2026-12-01", ids: ["a", 1] }, /ids\[1\]/);
  bad({ from: "2026-12-01", constructor: "x" }, /not a known parameter/);
});

test("every metric and dataset is complete", () => {
  for (const m of listMetrics()) {
    assert.ok(m.id && m.department && m.title && m.description && typeof m.run === "function", m.id);
    assert.equal(m.params.type, "object", m.id);
    assert.equal(m.params.additionalProperties, false, m.id);
    for (const k of m.params.required || []) assert.ok(m.params.properties[k], `${m.id}: ${k}`);
  }
  for (const d of listDatasets()) {
    assert.ok(d.id && d.title && d.description && d.columns.length && typeof d.query === "function", d.id);
    assert.equal(new Set(d.columns.map((c) => c.key)).size, d.columns.length, `${d.id}: duplicate column`);
  }
});

test("runMetric refuses bad input before touching the database", async () => {
  const run = (params, id = "sales.kpis") => runMetric(id, params, { entity: "ALL" });
  await assert.rejects(run({}, "nope"), /Unknown metric/);
  await assert.rejects(run({ from: "2026-02-30", to: "2026-03-01" }), /not a real date/);
  await assert.rejects(run({ from: "2026-12-02", to: "2026-12-01" }), /must not be after/);
  await assert.rejects(run({ from: "2026-12-01", to: "2026-12-02", branch: "Atlantis" }), /Unknown branch/);
});

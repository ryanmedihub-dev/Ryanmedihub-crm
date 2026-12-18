import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { buildTools, capOutput, makeDispatcher, resolveDates, toolName } = await import("./tools.js");

test("tool names: dots become underscores, all valid and unique", () => {
  assert.equal(toolName("sales.byGroup"), "sales_byGroup");
  const names = buildTools().map((t) => t.name);
  assert.ok(names.includes("sales_byGroup") && names.includes("query_data"));
  for (const n of names) assert.match(n, /^[a-zA-Z0-9_-]{1,64}$/);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.length <= 128, `${names.length} tools: OpenAI takes at most 128`);
  for (const t of buildTools()) assert.equal(t.parameters.type, "object");
});

test("freeform off: no query tools", () => {
  const names = buildTools({ freeform: false }).map((t) => t.name);
  assert.ok(!names.includes("query_data") && !names.includes("describe_data") && !names.includes("export_query"));
});

test("output capping: 50 rows, totals, always whole JSON", () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({ i }));
  const { text, rows: n } = capOutput({ rows, sum: 7 });
  const out = JSON.parse(text);
  assert.equal(out.rows.length, 50);
  assert.equal(out.totalRows, 120);
  assert.equal(out.truncated, true);
  assert.equal(out.sum, 7);
  assert.equal(n, 120);
  // A metric that already cut to 50 keeps its real total.
  assert.equal(JSON.parse(capOutput({ rows: rows.slice(0, 50), totalRows: 90 }).text).totalRows, 90);
  // Wide rows: fewer rows, still valid JSON with the totals after them.
  const wide = { rows: Array.from({ length: 50 }, (_, i) => ({ i, pad: "x".repeat(400) })), unattributed: { revenue: 5 }, totalRows: 90 };
  const w = JSON.parse(capOutput(wide).text);
  assert.ok(w.rows.length < 50 && w.rows.length >= 6);
  assert.equal(w.unattributed.revenue, 5);
  assert.equal(w.totalRows, 90);
  assert.match(JSON.parse(capOutput({ text: "x".repeat(20_000) }).text).error, /too long/);
  assert.equal(JSON.parse(capOutput(Array.from({ length: 60 }, () => 1)).text).totalRows, 60);
});

test("dates", () => {
  const now = new Date("2026-12-16T06:00:00Z"); // Wed 16 Dec IST
  assert.deepEqual(resolveDates("pichle mahine ki sales", now), { from: "2026-11-01", to: "2026-11-30", label: "Last month" });
  assert.deepEqual(resolveDates("last 7 din", now), { from: "2026-12-10", to: "2026-12-16", label: "Last 7 days" });
  assert.deepEqual(resolveDates("last week", now), { from: "2026-12-07", to: "2026-12-13", label: "Last week (Mon–Sun)" });
  assert.equal(resolveDates("this financial year", now).from, "2026-04-01");
  assert.equal(resolveDates("aaj", now).from, "2026-12-16");
  assert.equal(resolveDates("Diwali", now), null);
});

test("dispatcher: errors go back to the model, calls are traced", async () => {
  const trace = [];
  const run = makeDispatcher({ entity: "ALL" }, { trace, now: () => new Date("2026-12-16T06:00:00Z") });
  assert.match(await run("nope", "{}"), /Unknown tool/);
  assert.match(await run("resolve_dates", "{bad"), /not valid JSON/);
  assert.match(await run("query_data", JSON.stringify({ collection: "users", pipeline_json: "[]" })), /not allowed/);
  assert.equal(JSON.parse(await run("resolve_dates", JSON.stringify({ phrase: "aaj" }))).from, "2026-12-16");
  assert.equal(trace.length, 4);
  assert.deepEqual(trace.map((t) => !!t.error), [true, true, true, false]);
});

import { register, registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused";
register("../../../scripts/entity/alias-hooks.mjs", import.meta.url);
// The ES build the app bundles; plain Node would pick the CommonJS one.
const esBuild = new URL("../../../node_modules/xlsx/xlsx.mjs", import.meta.url).href;
registerHooks({ resolve: (spec, ctx, next) => next(spec === "xlsx" ? esBuild : spec, ctx) });
const XLSX = await import("xlsx");
const { buildExport } = await import("./export.js");

const filters = { preset: "custom", from: "2026-12-01", to: "2026-12-31", branch: "MAIN", compare: true, agent: "Asha" };
const ctx = { entity: "LADOLCE", actor: { name: "Owner" } };

test("xlsx: typed cells, IST dates, frozen header, About sheet", async () => {
  const f = await buildExport("debug.ping", filters, ctx);
  assert.equal(f.fileName, "Export test_LaDolce_2026-12-01_to_2026-12-31.xlsx");
  const wb = XLSX.read(f.buffer, { cellNF: true, cellFormula: true });
  assert.deepEqual(wb.SheetNames, ["Export test", "About"]);
  const ws = wb.Sheets["Export test"];
  assert.equal(ws.B2.v, 1234567.5);
  assert.equal(ws.B2.z, "#,##,##0.00");
  assert.equal(XLSX.SSF.format("yyyy-mm-dd hh:mm", ws.C2.v), "2026-12-01 00:00");
  assert.equal(XLSX.SSF.format("yyyy-mm-dd hh:mm", ws.C4.v), "2026-12-31 23:59");
  assert.equal(ws.A3.v, "=1+1"); // text, not a formula
  assert.equal(ws.A3.f, undefined);
  const xml = Buffer.from(XLSX.CFB.find(XLSX.CFB.read(f.buffer, { type: "buffer" }), "/xl/worksheets/sheet1.xml").content).toString();
  assert.match(xml, /<pane ySplit="1"[^>]*state="frozen"\/>/);
  const about = Object.fromEntries(XLSX.utils.sheet_to_json(wb.Sheets.About, { header: 1 }));
  assert.equal(about.Books, "La Dolce");
  assert.equal(about.Filters, "Branch: Main branches · agent: Asha");
  assert.equal(about.Rows, 3);
});

test("csv neutralises formulas; a lower limit is reported as truncated", async () => {
  const f = await buildExport("debug.ping", filters, ctx, { format: "csv", limit: 2 });
  const lines = f.buffer.toString("utf8").split("\r\n");
  assert.equal(lines[0], "﻿Name,Amount,At");
  assert.equal(lines[2], "'=1+1,0,");
  assert.deepEqual([f.rowCount, f.truncated, f.format], [2, true, "csv"]);
  await assert.rejects(buildExport("nope", filters, ctx), /Unknown download/);
});

test("hide drops a grid's hidden columns; unknown keys are ignored", async () => {
  const f = await buildExport("debug.ping", filters, ctx, { format: "csv", hide: ["amount", "notADatasetColumn"] });
  assert.equal(f.buffer.toString("utf8").split("\r\n")[0], "﻿Name,At");
});

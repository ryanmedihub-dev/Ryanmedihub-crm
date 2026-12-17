import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused";
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { figures, mainTarget, managerOf, sumOf } = await import("./salesOrg.js");
const { tlKey } = await import("../people.js");
const { cleanViews } = await import("../views.js");
const { contextBlock, parsePageContext } = await import("../ai/pageContext.js");

test("team figures: conversion comes from the sums, not from averaging agents", () => {
  const f = figures(sumOf([{ consulted: 10, converted: 1, revenue: 1000.004 }, { consulted: 2, converted: 2, revenue: 500 }]));
  assert.equal(f.conversionRate, 25);
  assert.equal(f.revenue, 1500);
  assert.equal(f.avgPerConverted, 500);
  assert.equal(figures(sumOf([])).conversionRate, null);
  assert.equal(figures(sumOf([])).avgPerConverted, null);
});

test("a team's manager: the map wins, then the most common; others are mismatches", () => {
  const m = [{ manager: "Asha" }, { manager: "asha" }, { manager: "Ravi" }, { manager: "Asha" }, { manager: "" }];
  assert.deepEqual(managerOf(m), { manager: "Asha", mismatches: 1 });
  assert.deepEqual(managerOf(m, "Ravi"), { manager: "Ravi", mismatches: 3 });
  assert.deepEqual(managerOf([{ manager: "" }]), { manager: "", mismatches: 0 });
});

test("team leader names match whatever the case and spacing", () => {
  assert.equal(tlKey("  Core   Team "), "core team");
  assert.equal(tlKey(""), "none");
  assert.equal(tlKey(undefined), "none");
});

test("converted stands for a person's targets before money", () => {
  assert.equal(mainTarget([{ metric: "revenue" }, { metric: "converted" }]).metric, "converted");
  assert.equal(mainTarget([]), null);
});

test("saved views are cleaned and names are unique", () => {
  const [v] = cleanViews([{ name: "  Delhi ", query: "preset=thisMonth&branch=Delhi", hidden: ["tl", 5], sort: { key: "revenue", dir: "x" }, extra: 1 }]);
  assert.deepEqual(v, { name: "Delhi", query: "preset=thisMonth&branch=Delhi", hidden: ["tl"], sort: { key: "revenue", dir: "desc" } });
  assert.throws(() => cleanViews([{ name: "A" }, { name: "a" }]), /already a view/);
  assert.throws(() => cleanViews([{ name: " " }]), /name/);
  assert.throws(() => cleanViews("x"), /At most/);
});

test("the assistant reads an open team page by the leader's name", () => {
  const pc = parsePageContext({ route: "/owner/sales/teams/core%20team", record: { type: "teamLeader", id: "core team", label: "Core Team" } });
  assert.match(contextBlock(pc, "ask"), /salesOrg_team \(tl: "core team"\)/);
});

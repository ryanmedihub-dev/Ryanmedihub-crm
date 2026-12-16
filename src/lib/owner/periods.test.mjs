import { test } from "node:test";
import assert from "node:assert/strict";
import { autoGroup, bucketOf, bucketPeriod, bucketsOf, previousPeriod, resolvePreset, toUtcRange } from "./periods.js";

const at = (ist) => new Date(`${ist}+05:30`);
const p = (from, to) => ({ from, to });

test("presets on 16 Dec 2026", () => {
  const now = at("2026-12-16T10:00:00");
  const want = {
    today: p("2026-12-16", "2026-12-16"), yesterday: p("2026-12-15", "2026-12-15"), last7: p("2026-12-10", "2026-12-16"),
    thisMonth: p("2026-12-01", "2026-12-16"), lastMonth: p("2026-11-01", "2026-11-30"), thisYear: p("2026-01-01", "2026-12-16"),
  };
  for (const [preset, period] of Object.entries(want)) assert.deepEqual(resolvePreset(preset, now), period, preset);
});

test("presets across month and year edges, and IST midnight", () => {
  const newYear = at("2027-01-01T00:05:00"); // still 31 Dec in UTC
  assert.deepEqual(resolvePreset("today", newYear), p("2027-01-01", "2027-01-01"));
  assert.deepEqual(resolvePreset("yesterday", newYear), p("2026-12-31", "2026-12-31"));
  assert.deepEqual(resolvePreset("last7", newYear), p("2026-12-26", "2027-01-01"));
  assert.deepEqual(resolvePreset("lastMonth", newYear), p("2026-12-01", "2026-12-31"));
  assert.deepEqual(resolvePreset("thisYear", newYear), p("2027-01-01", "2027-01-01"));
  assert.deepEqual(resolvePreset("lastMonth", at("2028-03-31T12:00:00")), p("2028-02-01", "2028-02-29"));
});

test("previous period", () => {
  assert.deepEqual(previousPeriod(p("2026-12-01", "2026-12-16")), p("2026-11-01", "2026-11-16"));
  assert.deepEqual(previousPeriod(p("2026-11-01", "2026-11-30")), p("2026-10-01", "2026-10-31"));
  assert.deepEqual(previousPeriod(p("2027-01-01", "2027-01-31")), p("2026-12-01", "2026-12-31"));
  assert.deepEqual(previousPeriod(p("2026-03-01", "2026-03-30")), p("2026-02-01", "2026-02-28"));
  assert.deepEqual(previousPeriod(p("2026-01-01", "2026-12-16")), p("2025-01-01", "2025-12-16"));
  assert.deepEqual(previousPeriod(p("2026-12-10", "2026-12-16")), p("2026-12-03", "2026-12-09"));
  assert.deepEqual(previousPeriod(p("2026-12-01", "2026-12-01")), p("2026-11-30", "2026-11-30")); // "Today" on the 1st
});

test("UTC range covers whole IST days, end exclusive", () => {
  const r = toUtcRange(p("2026-12-01", "2026-12-01"));
  assert.equal(r.start.toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(r.end.toISOString(), "2026-12-01T18:30:00.000Z");
});

test("trend buckets", () => {
  assert.equal(autoGroup(p("2026-12-01", "2026-12-31")), "day");
  assert.equal(autoGroup(p("2026-01-01", "2026-12-31")), "week");
  assert.equal(autoGroup(p("2025-01-01", "2026-12-31")), "month");
  assert.deepEqual(bucketPeriod("2026-12-14", "week", p("2026-12-01", "2026-12-16")), p("2026-12-14", "2026-12-16"));
  assert.deepEqual(bucketPeriod("2026-11-30", "week", p("2026-12-01", "2026-12-16")), p("2026-12-01", "2026-12-06"));
  assert.deepEqual(bucketPeriod("2026-12", "month", p("2026-01-01", "2026-12-31")), p("2026-12-01", "2026-12-31"));
  assert.equal(bucketOf("2026-12-16", "week"), "2026-12-14"); // Monday
  assert.equal(bucketOf("2026-12-20", "week"), "2026-12-14"); // Sunday
  assert.deepEqual(bucketsOf(p("2026-11-30", "2026-12-02"), "day"), ["2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepEqual(bucketsOf(p("2026-11-30", "2027-01-02"), "month"), ["2026-11", "2026-12", "2027-01"]);
});

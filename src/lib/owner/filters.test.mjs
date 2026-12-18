import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_BRANCH, branchLabel, branchMatch, parseOwnerFilters, toSearchParams } from "./filters.js";

const now = new Date("2026-12-16T10:00:00+05:30");
const parse = (s, opts) => parseOwnerFilters(new URLSearchParams(s), { now, ...opts });

test("defaults and bad values", () => {
  assert.deepEqual(parse(""), { preset: "thisMonth", from: "2026-12-01", to: "2026-12-16", branch: "All", compare: true });
  assert.equal(parse("", { defaultPreset: "today" }).from, "2026-12-16");
  for (const bad of ["preset=x", "preset=custom", "preset=custom&from=2026-02-30&to=2026-03-01", "from=2026-12-01"]) assert.equal(parse(bad).preset, "thisMonth", bad);
  assert.equal(parse("branch=Atlantis").branch, "All");
  assert.equal("books" in parse("books=RYAN"), false);
});

test("a preset wins over stale from / to; a custom period in the wrong order is swapped", () => {
  assert.equal(parse("preset=today&from=2020-01-01&to=2020-01-02").from, "2026-12-16");
  const c = parse("from=2026-05-10&to=2026-05-01");
  assert.deepEqual([c.preset, c.from, c.to], ["custom", "2026-05-01", "2026-05-10"]);
});

test("round trip", () => {
  for (const s of ["preset=today", "preset=custom&from=2026-05-01&to=2026-05-10&branch=COLLAB", "preset=last7&branch=Delhi&compare=0"]) {
    assert.equal(toSearchParams(parse(s)).toString(), s);
    assert.deepEqual(parse(toSearchParams(parse(s)).toString()), parse(s));
  }
});

test("branch filter", () => {
  assert.deepEqual(branchMatch("All"), {});
  assert.deepEqual(branchMatch("Delhi", "personal.branch"), { "personal.branch": "Delhi" });
  assert.equal(branchMatch("MAIN").branch.$in.length, 5);
  assert.equal(branchMatch("COLLAB").branch.$in.length, 19);
  assert.deepEqual(branchMatch(NO_BRANCH, "personal.branch"), { "personal.branch": { $in: [null, ""] } });
  assert.equal(parse("branch=__none__").branch, NO_BRANCH);
  assert.equal(parse("branch=Nowhere").branch, "All");
  assert.equal(branchLabel(NO_BRANCH), "No branch recorded");
});

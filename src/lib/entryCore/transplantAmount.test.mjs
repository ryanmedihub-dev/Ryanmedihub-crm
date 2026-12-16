// node --test src/lib/entryCore/transplantAmount.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { transplantAmount } from "./transplantAmount.js";

test("keeps paise, rounds to two decimals", () => {
  assert.equal(transplantAmount(10000.5), 10000.5);
  assert.equal(transplantAmount("10000.499"), 10000.5);
  assert.equal(transplantAmount("10000"), 10000);
});

test("rejects anything that isn't a positive number", () => {
  for (const bad of [0, "0", -5, "abc", "", null, undefined, NaN, Infinity, 0.001]) {
    assert.equal(transplantAmount(bad), null, String(bad));
  }
});

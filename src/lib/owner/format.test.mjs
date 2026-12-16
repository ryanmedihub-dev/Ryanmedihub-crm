import { test } from "node:test";
import assert from "node:assert/strict";
import { changePercent, percentOf, compactMoney, formatBucket, formatDate, formatMoney, formatValue, shortNumber } from "./format.js";

test("rupees: Indian grouping, lakh and crore", () => {
  assert.equal(formatMoney(1234567), "₹12,34,567");
  assert.equal(formatMoney(-1234.5), "−₹1,234.50");
  assert.equal(formatMoney(undefined), "₹0");
  assert.equal(compactMoney(99999), null);
  assert.equal(compactMoney(1234567), "₹12.3 L");
  assert.equal(compactMoney(9999999), "₹1 Cr"); // not "₹100 L"
  assert.equal(compactMoney(-25000000), "−₹2.5 Cr");
  assert.equal(shortNumber(150000), "1.5L");
});

test("missing values and IST dates", () => {
  assert.equal(formatValue(null, "money"), "—");
  assert.equal(formatValue(0, "money"), "₹0");
  assert.match(formatDate("2026-11-30T18:30:00Z"), /^01 Dec,? 2026$/);
  assert.equal(formatBucket("2026-12", "month"), "Dec 2026");
  assert.equal(formatBucket("2026-12-16"), "Wed, 16 Dec");
  assert.equal(formatBucket("2026-12-14", "week"), "14–20 Dec");
  assert.equal(formatBucket("2026-12-28", "week"), "28 Dec – 3 Jan");
});

test("change against the previous period", () => {
  assert.equal(changePercent(150, 100), 50);
  assert.equal(changePercent(-50, -100), 50);
  assert.equal(changePercent(10, 0), null);
  assert.equal(changePercent(10, null), null);
  assert.equal(percentOf(1, 3), 33.3);
  assert.equal(percentOf(0, 5), 0);
  assert.equal(formatValue(percentOf(0, 0), "percent"), "—");
});

import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { groupFindings, finding, reconcile, effectiveRule, booksFilter, booksOf, ITEM_CAP } = await import("./findings.js");
const { istDayRange, istHour, istDayOfMonth } = await import("./time.js");
const { RULES } = await import("./registry.js");
const { missedWorthAlert } = await import("./rules/clinic.js");
const { conversionDropped } = await import("./rules/sales.js");
const { cplSpiked } = await import("./rules/marketing.js");
const { bigDiscount, expenseSpiked, notClosedSince } = await import("./rules/finance.js");
const { previousMonth } = await import("./rules/people.js");
const { allNavEntries } = await import("../nav.js");

const rule = { id: "t.rule", department: "clinic", defaultSeverity: "warning" };
const now = new Date("2026-12-17T08:00:00Z"); // 13:30 IST
const H = 3_600_000;

test("rules: unique ids, known departments, defaults, a run function", () => {
  const depts = new Set(allNavEntries().map((n) => n.id));
  assert.ok(RULES.length >= 29);
  for (const r of RULES) {
    assert.match(r.id, /^[a-z]+\.[A-Za-z]+$/);
    assert.ok(depts.has(r.department), `${r.id}: ${r.department}`);
    assert.ok(["info", "warning", "critical"].includes(r.defaultSeverity), r.id);
    assert.equal(typeof r.run, "function");
    assert.ok(r.title && r.description, r.id);
    for (const v of Object.values(r.settings)) assert.equal(typeof v, "number", r.id);
  }
});

test("groupFindings: one finding per scope, La Dolce split off, items capped", () => {
  const rows = [
    ...Array.from({ length: 60 }, (_, i) => ({ id: `d${i}`, branch: "Delhi", date: "2026-12-10" })),
    { id: "m1", branch: "Mumbai", date: "2026-11-20" }, // before the cutover: Ryan's
    { id: "m2", branch: "Mumbai", date: "2026-12-05" }, // La Dolce's
  ];
  const out = groupFindings(rule, rows, {
    scopeOf: (r) => `branch:${r.branch}`, booksOf: (r) => booksOf(r.branch, new Date(`${r.date}T12:00:00+05:30`)),
    build: (list, { label }) => ({ title: `${list.length} at ${label}`, href: "/x", items: list.map((r) => ({ type: "patient", id: r.id, label: r.id })) }),
  });
  const by = Object.fromEntries(out.map((f) => [f.key, f]));
  assert.deepEqual(Object.keys(by).sort(), ["t.rule:branch:Delhi", "t.rule:branch:Mumbai", "t.rule:branch:Mumbai@LADOLCE"]);
  assert.equal(by["t.rule:branch:Delhi"].count, 60);
  assert.equal(by["t.rule:branch:Delhi"].items.length, ITEM_CAP);
  assert.equal(by["t.rule:branch:Mumbai"].entity, "RYAN");
  assert.equal(by["t.rule:branch:Mumbai@LADOLCE"].entity, "LADOLCE");
  assert.equal(by["t.rule:branch:Delhi"].severity, "warning");
  assert.equal(groupFindings(rule, rows, { scopeOf: () => "company", build: () => null }).length, 0);
});

test("reconcile: new, still open, snooze over, person-resolved (24 h), auto-resolved, came back", () => {
  const f = (scope, extra = {}) => finding(rule, { scope, title: scope, count: 2, ...extra });
  const a = (scope, extra) => ({ _id: scope, key: `t.rule:${scope}`, ruleId: "t.rule", status: "open", ...extra });
  const existing = [
    a("open"),
    a("snoozedOver", { status: "snoozed", snoozedUntil: new Date(now - H) }),
    a("snoozedOn", { status: "snoozed", snoozedUntil: new Date(+now + H) }),
    a("resolvedRecently", { status: "resolved", resolvedAt: new Date(now - 2 * H) }),
    a("resolvedLongAgo", { status: "resolved", resolvedAt: new Date(now - 30 * H) }),
    a("autoResolved", { status: "resolved", autoResolved: true, resolvedAt: new Date(now - H) }),
    a("gone"),
    { _id: "other", key: "x.rule:company", ruleId: "x.rule", status: "open" }, // its rule failed: left alone
  ];
  const findings = ["new", "open", "snoozedOver", "snoozedOn", "resolvedRecently", "resolvedLongAgo", "autoResolved"].map((s) => f(s));
  const { inserts, updates } = reconcile(existing, findings, ["t.rule"], now);
  assert.deepEqual(inserts.map((i) => [i.key, i.status]), [["t.rule:new", "open"]]);
  const set = Object.fromEntries(updates.map((u) => [u.id, u.set]));
  assert.equal(set.open.status, undefined); // stays open, content refreshed
  assert.equal(set.open.lastSeenAt, now);
  assert.equal(set.snoozedOver.status, "open");
  assert.equal(set.snoozedOn.status, undefined);
  assert.equal(set.resolvedRecently.status, undefined);
  assert.deepEqual([set.resolvedLongAgo.status, set.resolvedLongAgo.note], ["open", "Still happening"]);
  assert.deepEqual([set.autoResolved.status, set.autoResolved.firstSeenAt], ["open", now]);
  assert.deepEqual([set.gone.status, set.gone.autoResolved], ["resolved", true]);
  assert.equal(set.other, undefined);
});

test("auto-resolve fixture: the data is fixed, the next run resolves it", () => {
  const first = reconcile([], [finding(rule, { scope: "branch:Delhi", title: "3 patients" })], ["t.rule"], now);
  const stored = first.inserts.map((d) => ({ ...d, _id: "1" }));
  const second = reconcile(stored, [], ["t.rule"], new Date(+now + H));
  assert.deepEqual(second.updates, [{ id: "1", set: { status: "resolved", autoResolved: true, resolvedAt: new Date(+now + H) } }]);
  assert.deepEqual(reconcile(stored, [], [], new Date(+now + H)).updates, []); // the rule failed: not resolved
});

test("effectiveRule and books filter", () => {
  const r = effectiveRule({ ...rule, settings: { days: 7, min: 3 } }, { muted: true, severity: "critical", settings: { days: 10 } });
  assert.deepEqual([r.muted, r.severityOverride, r.settings], [true, "critical", { days: 10, min: 3 }]);
  assert.equal(effectiveRule(rule, { severity: "loud" }).severityOverride, null);
  assert.deepEqual(booksFilter("ALL"), {});
  assert.deepEqual(booksFilter("RYAN"), { entity: { $in: ["RYAN", "SHARED"] } });
});

test("IST time helpers", () => {
  const late = new Date("2026-12-31T20:00:00Z"); // 1 Jan 01:30 IST
  assert.equal(istDayRange(late, 0).day, "2027-01-01");
  assert.equal(istDayRange(late, -1).day, "2026-12-31");
  assert.equal(istDayRange(now, 1).start.toISOString(), "2026-12-17T18:30:00.000Z");
  assert.equal(istHour(now), 13);
  assert.equal(istDayOfMonth(late), 1);
  assert.deepEqual(previousMonth(late), { month: 12, year: 2026 });
  assert.deepEqual(previousMonth(now), { month: 11, year: 2026 });
});

test("rule thresholds", () => {
  const S = { minCount: 5, sharePercent: 30 };
  assert.equal(missedWorthAlert({ total: 20, missed: 5 }, S), true);
  assert.equal(missedWorthAlert({ total: 6, missed: 2 }, S), true); // 33%
  assert.equal(missedWorthAlert({ total: 20, missed: 4 }, S), false);
  assert.equal(missedWorthAlert({ total: 0, missed: 0 }, S), false);

  const C = { minAppointments: 10, ratio: 0.5 };
  assert.equal(conversionDropped({ recent: { appointments: 12, consulted: 10, converted: 1 }, earlier: { consulted: 30, converted: 12 } }, C), true); // 10% < 20%
  assert.equal(conversionDropped({ recent: { appointments: 12, consulted: 10, converted: 3 }, earlier: { consulted: 30, converted: 12 } }, C), false);
  assert.equal(conversionDropped({ recent: { appointments: 9, consulted: 9, converted: 0 }, earlier: { consulted: 30, converted: 12 } }, C), false); // too few
  assert.equal(conversionDropped({ recent: { appointments: 12, consulted: 10, converted: 0 }, earlier: { consulted: 30, converted: 0 } }, C), false); // nothing to drop from

  const P = { ratio: 1.5, minLeads: 10 };
  assert.equal(cplSpiked({ recent: { spend: 3000, leads: 3 }, month: { spend: 20000, leads: 40 } }, P), true); // 1000 vs 500
  assert.equal(cplSpiked({ recent: { spend: 2000, leads: 3 }, month: { spend: 20000, leads: 40 } }, P), false);
  assert.equal(cplSpiked({ recent: { spend: 3000, leads: 0 }, month: { spend: 20000, leads: 40 } }, P), false);
  assert.equal(cplSpiked({ recent: { spend: 3000, leads: 1 }, month: { spend: 2000, leads: 5 } }, P), false);

  const D = { sharePercent: 20, minAmount: 25_000 };
  assert.equal(bigDiscount({ amount: 80_000, discount: 20_000 }, D), true); // 20% of gross
  assert.equal(bigDiscount({ amount: 200_000, discount: 25_000 }, D), true);
  assert.equal(bigDiscount({ amount: 90_000, discount: 10_000 }, D), false);

  const E = { weeks: 8, ratio: 2, minAmount: 20_000 };
  assert.equal(expenseSpiked({ last7: 50_000, before: 8 * 20_000 }, E), true);
  assert.equal(expenseSpiked({ last7: 39_000, before: 8 * 20_000 }, E), false);
  assert.equal(expenseSpiked({ last7: 15_000, before: 0 }, E), false);

  assert.equal(notClosedSince(null, now), true);
  assert.equal(notClosedSince(new Date("2026-11-30T18:29:59Z"), now), false); // 30 Nov 23:59 IST
  assert.equal(notClosedSince(new Date("2026-10-31T18:29:59Z"), now), true);
});

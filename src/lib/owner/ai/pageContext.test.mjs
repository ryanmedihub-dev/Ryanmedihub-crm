import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { parsePageContext, logPageContext } = await import("./pageContext.js");
const { NAV, RECORD_TYPES, allNavEntries } = await import("../nav.js");
const { getMetric } = await import("../registry.js");
const { DEFINITIONS } = await import("../definitions.js");

const now = new Date("2026-12-17T06:30:00Z");
const P = (raw) => parsePageContext(raw, { now });
const ID = "6750a1b2c3d4e5f6a7b8c9d0";

test("no context → null", () => {
  assert.equal(P(undefined), null);
  assert.equal(P(null), null);
});

test("unknown routes are rejected", () => {
  for (const route of ["/owner/nope", "/admin/dashboard", "/owner/sales/teams/x/y", "/owner/finance/close-book/123", "/owner/../admin", "javascript:alert(1)"]) {
    assert.throws(() => P({ route }), /pageContext/, route);
  }
});

test("known pages and record pages are accepted", () => {
  const list = P({ route: "/owner/sales/agents" });
  assert.equal(list.department, "sales");
  assert.equal(list.page, "agents");
  assert.ok(list.tools.includes("sales.agentLeaderboard"));
  const detail = P({ route: `/owner/sales/agents/${ID}`, record: { type: "employee", id: ID, label: "Ashu (732)" } });
  assert.equal(detail.pattern, "/owner/sales/agents/[id]");
  assert.equal(detail.page, "agents-detail");
  assert.equal(detail.title, "Sales › Agents › Ashu (732)");
  assert.deepEqual(detail.record, { type: "employee", id: ID, label: "Ashu (732)" });
  assert.equal(P({ route: "/owner/sales" }).page, "overview");
});

test("filters are normalised", () => {
  const def = P({ route: "/owner/finance" }).filters;
  assert.deepEqual(def, { preset: "thisMonth", from: "2026-12-01", to: "2026-12-17", branch: "All", compare: true });
  const custom = P({ route: "/owner/finance", filters: { from: "2026-12-10", to: "2026-12-01", branch: "Atlantis", compare: false } }).filters;
  assert.deepEqual(custom, { preset: "custom", from: "2026-12-01", to: "2026-12-10", branch: "All", compare: false });
  assert.equal(P({ route: "/owner/finance", filters: { preset: "last7", branch: "MAIN" } }).filters.from, "2026-12-11");
});

test("record type allowlist and shape", () => {
  const route = `/owner/clinic/patients/${ID}`;
  assert.throws(() => P({ route, record: { type: "user", id: ID } }), /unknown record type/);
  assert.throws(() => P({ route, record: { type: "patient", id: "a b{}" } }), /record id/);
  assert.throws(() => P({ route, record: { type: "patient", id: ID, extra: 1 } }), /unknown field record.extra/);
  assert.throws(() => P({ route: "/owner/clinic/patients", record: { type: "patient", id: ID } }), /no record/);
  assert.equal(P({ route, record: { type: "patient", id: ID, label: "x".repeat(500) } }).record.label.length, 80);
});

test("unknown fields rejected; visible values capped and kept out of the log", () => {
  assert.throws(() => P({ route: "/owner/finance", books: "ALL" }), /unknown field books/);
  assert.throws(() => P({ route: "/owner/finance", filters: { evil: 1 } }), /unknown field filters.evil/);
  const pc = P({ route: "/owner/finance", visible: Array.from({ length: 30 }, (_, i) => ({ label: `K${i}`, value: "₹1" })) });
  assert.equal(pc.visible.length, 12);
  const log = logPageContext(pc, "ask");
  assert.deepEqual(Object.keys(log).sort(), ["mode", "pattern", "recordId", "recordType", "route"]);
});

test("nav assistant blocks name real tools and definitions, with 3–6 suggestions", () => {
  const blocks = allNavEntries().flatMap((n) => [n.assistant && [n.href, n.assistant], n.detail && [`${n.href}/[id]`, n.detail.assistant]]).filter(Boolean);
  assert.ok(blocks.length > 60);
  for (const [href, a] of blocks) {
    for (const m of a.metrics) assert.ok(getMetric(m), `${href}: unknown metric ${m}`);
    for (const d of a.definitions) assert.ok(DEFINITIONS[d], `${href}: unknown definition ${d}`);
    assert.ok(a.suggestions.length >= 3 && a.suggestions.length <= 6, `${href}: ${a.suggestions.length} suggestions`);
  }
  for (const n of allNavEntries()) if (n.detail) assert.ok(RECORD_TYPES[n.detail.record], n.href);
  // every visible page has a block (its own, or its department's for Overview)
  for (const s of NAV) for (const i of s.items) for (const c of [i, ...(i.children || [])]) {
    if (!c.hidden) assert.ok(c.assistant || c.href === i.href, `${c.href} has no assistant block`);
  }
});

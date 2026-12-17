import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused";
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { buildSystemPrompt } = await import("./systemPrompt.js");
const { parsePageContext } = await import("./pageContext.js");
const { allNavEntries } = await import("../nav.js");

const now = new Date("2026-12-17T06:30:00Z");
const PROMPT_CAP = 12_000; // characters; the v1 prompt is ~6,600
const ID = "6750a1b2c3d4e5f6a7b8c9d0";

test("no page context: no context block", () => {
  assert.ok(!buildSystemPrompt({ now }).includes("Where the owner is"));
});

test("context block: page, filters, record tool, definitions, visible values", () => {
  const pc = parsePageContext({ route: `/owner/sales/agents/${ID}`, filters: { preset: "last7", branch: "Delhi" }, record: { type: "employee", id: ID, label: "Ashu (732)" }, visible: [{ label: "Conversion rate", value: "62.4%" }] }, { now });
  const p = buildSystemPrompt({ now, pageContext: pc });
  assert.match(p, /## Where the owner is/);
  assert.match(p, /Sales › Agents › Ashu \(732\)/);
  assert.match(p, /2026-12-11 to 2026-12-17; branch Delhi/);
  assert.match(p, new RegExp(`team_details \\(id: "${ID}"\\)`));
  assert.match(p, /Conversion rate = 62\.4%/);
  assert.match(p, /"yeh", "is page"/);
  assert.ok(!p.includes("## Explain this page"));
  assert.match(buildSystemPrompt({ now, pageContext: pc, mode: "explain" }), /## Explain this page[\s\S]*250 words/);
});

test("prompt stays under the cap on the longest page", () => {
  let longest = 0, where = "";
  for (const n of allNavEntries()) {
    for (const [route, record] of [[n.href, null], n.detail && [`${n.href}/${ID}`, { type: n.detail.record, id: ID, label: "x".repeat(80) }]].filter(Boolean)) {
      const pc = parsePageContext({ route, record, visible: Array.from({ length: 12 }, (_, i) => ({ label: "L".repeat(60) + i, value: "V".repeat(40) })) }, { now });
      const len = buildSystemPrompt({ now, pageContext: pc, mode: "explain" }).length;
      if (len > longest) [longest, where] = [len, route];
    }
  }
  assert.ok(longest < PROMPT_CAP, `${where}: ${longest} chars`);
});

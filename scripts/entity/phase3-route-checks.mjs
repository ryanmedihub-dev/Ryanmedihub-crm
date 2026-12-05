// Phase 3 — read-path spot check through the real route handlers (GET / read-only POST only).
// Run: node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/entity/phase3-route-checks.mjs
import assert from "node:assert/strict";
import mongoose from "mongoose";
await mongoose.connect(process.env.MONGODB_URI);
const { GET: getAll } = await import("@/app/api/transactions/get-all/route.js");
const { POST: dashboard } = await import("@/app/api/admin/dashboard/route.js");
const { GET: drill } = await import("@/app/api/admin/dashboard/drilldown/route.js");

const users = {
  RYAN: { role: "admin", branch: "All", entity: "RYAN", activeEntity: "RYAN", name: "check", email: "check@local" },
  LADOLCE: { role: "admin", branch: "All", entity: "LADOLCE", activeEntity: "LADOLCE", name: "check", email: "check@local" },
  ALL: { role: "super-admin", branch: "All", entity: "ALL", activeEntity: "ALL", name: "check", email: "check@local" },
};
const body = async (res) => (res.json ? res.json() : res.body);
const from = "2026-11-01", to = "2026-11-30";
const revenue = {};
for (const [k, user] of Object.entries(users)) {
  globalThis.__session = { user };
  const list = await body(await getAll(new Request(`http://x/api/transactions/get-all?limit=200&dateFrom=${from}&dateTo=${to}`)));
  const rows = list.data || list.transactions || list.rows || [];
  const branches = [...new Set(rows.map((r) => r.branch))];
  if (k === "RYAN") assert.ok(!branches.includes("Mumbai"), "Ryan list has Mumbai rows");
  if (k === "LADOLCE") assert.ok(branches.every((b) => b === "Mumbai"), "La Dolce list has non-Mumbai rows");
  const dash = await body(await dashboard(new Request("http://x/api/admin/dashboard", { method: "POST", body: JSON.stringify({ branch: "All", from, to }) })));
  const gross = await body(await drill(new Request(`http://x/api/admin/dashboard/drilldown?metric=gross-sales&from=${from}&to=${to}&limit=200`)));
  const grossBranches = [...new Set((gross.sections?.[0]?.rows || []).map((r) => r.branch))];
  if (k === "RYAN") assert.ok(!grossBranches.includes("Mumbai"));
  if (k === "LADOLCE") assert.ok(grossBranches.every((b) => b === "Mumbai"));
  revenue[k] = JSON.stringify(dash).length;
  console.log(`${k.padEnd(8)} transactions list: ${rows.length} rows, branches [${branches.join(", ")}] | gross-sales drilldown branches [${grossBranches.join(", ")}]`);
}
console.log("phase3-route-checks: Ryan sees no Mumbai rows, La Dolce sees only Mumbai");
await mongoose.disconnect();

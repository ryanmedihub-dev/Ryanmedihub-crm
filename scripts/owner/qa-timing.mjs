// QA timing (read-only): p95 of every department overview and the heaviest lists, uncached, This month, all branches.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/qa-timing.mjs [runs=10]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
console.log = () => {}; // the overview's per-block timing lines
const say = (...a) => process.stdout.write(a.join(" ") + "\n");
const { overview } = await import("@/lib/owner/overview");
const { runMetric } = await import("@/lib/owner/registry");
const { salesOverview } = await import("@/lib/owner/metrics/salesOrg");
const { surgeryOverview } = await import("@/lib/owner/metrics/surgeryDept");
const { clinicOverview } = await import("@/lib/owner/metrics/clinic");
const { marketingOverview } = await import("@/lib/owner/metrics/marketingDept");
const { resolvePreset } = await import("@/lib/owner/periods");
const { todayISTKey } = await import("@/lib/dates");
const runs = Number(args.runs || 10);
const ctx = { entity: "ALL", actor: { name: "qa" } };
const P = { ...resolvePreset("thisMonth"), branch: "All" };
const m = (id, p) => () => runMetric(id, p, ctx);
const CASES = {
  "Home": () => overview(P, ctx, { today: todayISTKey() }),
  "Sales overview": () => salesOverview(P, ctx),
  "Clinic overview": () => clinicOverview(P, ctx),
  "Surgery overview": () => surgeryOverview(P, ctx),
  "Marketing overview": () => marketingOverview(P, ctx),
  "Finance overview": m("finance.overview", P),
  "Collab overview": m("collab.overview", { from: P.from, to: P.to }),
  "HR overview": m("hr.overview", P),
  "Inventory overview": m("inventory.overview", { from: P.from, to: P.to }),
  "Branches": m("branches.list", { from: P.from, to: P.to }),
  "List: patients": m("patients.list", { ...P, pageSize: 25 }),
  "List: finance transactions": m("finance.transactions", { ...P, pageSize: 25 }),
  "List: staff (team.list)": m("team.list", { ...P, pageSize: 25 }),
  "List: sales agents": m("salesOrg.agents", { ...P, pageSize: 25 }),
  "List: payables": m("finance.payableList", { pageSize: 25 }),
  "Collab balance statement (Jaipur)": m("collab.balanceStatement", { clinic: "Jaipur" }),
};
say(`| Endpoint | p50 ms | p95 ms | max ms |\n|---|---|---|---|`);
for (const [name, fn] of Object.entries(CASES)) {
  const t = [];
  for (let i = 0; i < runs; i++) { const s = Date.now(); try { await fn(); } catch (e) { say(`${name}: ERROR ${e.message}`); break; } t.push(Date.now() - s); }
  if (!t.length) continue;
  t.sort((a, b) => a - b);
  const q = (p) => t[Math.min(t.length - 1, Math.ceil(p * t.length) - 1)];
  say(`| ${name} | ${q(0.5)} | ${q(0.95)} | ${t.at(-1)} |`);
}
await mongoose.disconnect();

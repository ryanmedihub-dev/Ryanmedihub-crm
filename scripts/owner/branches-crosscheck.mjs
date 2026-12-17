// Cross-check (read-only): Σ branches = the whole business, for each set of books; and timings.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/branches-crosscheck.mjs [from=2026-12-01 to=2026-12-17]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { runMetric } = await import("@/lib/owner/registry");
const from = args.from || "2026-12-01", to = args.to || "2026-12-17";
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
let bad = 0;
const check = (label, a, b) => { const ok = Math.abs((a || 0) - (b || 0)) < 0.05; if (!ok) bad++; console.log(`${ok ? "ok  " : "DIFF"} ${label}: ${a} vs ${b}`); };
const time = async (label, fn) => { const t = Date.now(); const v = await fn(); console.log(`time ${label}: ${Date.now() - t} ms`); return v; };

for (const entity of ["ALL", "RYAN", "LADOLCE"]) {
  const ctx = { entity }, P = { from, to, branch: "All" };
  console.log(`\n== ${entity} ${from}..${to}`);
  const l = await time("branches.list", () => runMetric("branches.list", { from, to }, ctx));
  const s = await runMetric("sales.kpis", P, ctx), f = await runMetric("patients.funnel", P, ctx), g = await runMetric("surgery.kpis", P, ctx), d = await runMetric("patients.pendingDues", { pageSize: 1 }, ctx), fin = await runMetric("finance.kpis", P, ctx);
  check("revenue (+ unlisted branches)", sum(l.rows, "revenue") + l.other.revenue, s.revenue);
  check("appointments (+ unlisted)", sum(l.rows, "appointments") + l.other.appointments, f.appointments);
  check("surgeries", sum(l.rows, "surgeries"), g.surgeries);
  check("dues pending", sum(l.rows, "duesPending"), d.totalAmount);
  check("expenses (books)", sum(l.rows, "expenses"), fin.expenses);
  check("profit (books)", sum(l.rows, "profit"), fin.profit);
  console.log("unlisted branches:", JSON.stringify(l.other));
}
const b = await time("branches.detail Delhi", () => runMetric("branches.detail", { from, to, branch: "Delhi" }, { entity: "ALL" }));
check("Delhi trend sums to its revenue", sum(b.trend, "revenue"), b.revenue);
const { branchList } = await import("@/lib/owner/metrics/branches");
await time("branchList without P&L (Home strip)", () => branchList({ from, to, full: false }, { entity: "ALL" }));
console.log(bad ? `\n${bad} differences` : "\nall equal");
await mongoose.disconnect();

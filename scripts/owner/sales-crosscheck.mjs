// Cross-check (read-only): the Sales department against the panel's own totals; data gaps; timings.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/sales-crosscheck.mjs [from=2026-12-01 to=2026-12-17]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { runMetric } = await import("@/lib/owner/registry");
const { salesOverview } = await import("@/lib/owner/metrics/salesOrg");
const from = args.from || "2026-12-01", to = args.to || "2026-12-17";
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
let bad = 0;
const check = (label, a, b) => { const ok = Math.abs((a || 0) - (b || 0)) < 0.05; if (!ok) bad++; console.log(`${ok ? "ok  " : "DIFF"} ${label}: ${a} vs ${b}`); };
const times = [];
const time = async (label, fn) => { const t = performance.now(); const v = await fn(); times.push(`${label} ${performance.now() - t | 0} ms`); return v; };

for (const [entity, branch] of [["ALL", "All"], ["RYAN", "All"], ["LADOLCE", "All"], ["ALL", "Delhi"]]) {
  const ctx = { entity }, P = { from, to, branch };
  console.log(`\n== ${entity} · ${branch} · ${from}..${to}`);
  const list = await time("agents", () => runMetric("salesOrg.agents", { ...P, pageSize: 200 }, ctx));
  const tree = await time("tree", () => runMetric("salesOrg.tree", { ...P, withAgents: true }, ctx));
  const over = await time("overview", () => salesOverview({ ...P, compare: true }, ctx));
  const s = await runMetric("sales.kpis", P, ctx), f = await runMetric("patients.funnel", P, ctx), added = await runMetric("patients.newAdded", P, ctx);
  const rest = (k) => (tree.direct[k] || 0) + (tree.unattributed[k] || 0) + (tree.otherStaff[k] || 0);
  check("money: agents + direct + unattributed + other staff = sales.kpis", list.totals.revenue + rest("revenue"), s.revenue);
  for (const k of ["appointments", "consulted", "converted"]) check(`${k}: agents + the rest = patients.funnel`, list.totals[k] + rest(k), f[k]);
  check("patients added = patients.newAdded", list.totals.patientsAdded + rest("patientsAdded"), added.total);
  for (const k of ["converted", "revenue"]) { check(`teams' ${k} = agents'`, sum(tree.rows, k), list.totals[k]); check(`overview ${k} = agents'`, over.total[k], list.totals[k]); }
  check("trend converted = agents'", sum(over.trend, "converted"), list.totals.converted);
  const ids = tree.rows.flatMap((t) => t.members.map((m) => m.id));
  check("no agent twice in the tree", ids.length, new Set(ids).size);
  check("grid rows = tree agents", list.total, ids.length);
  if (entity === "ALL" && branch === "All") {
    console.log("direct", tree.direct.revenue, "unattributed", tree.unattributed.revenue, "other staff", tree.otherStaff.revenue, "| manager mismatches", tree.mismatches);
    for (const t of tree.rows) console.log(`  ${t.tl}: ${t.size} active, ${t.left} left, manager "${t.manager}", converted ${t.converted}, ₹${t.revenue}`);
    // A team leader's target counts the same patients as the team's row (this month or a whole month only).
    const { actualsFor, monthWindow } = await import("@/lib/owner/metrics/targets");
    const [y, m] = from.split("-").map(Number), win = monthWindow(y, m);
    if (from === win.from && to === win.to) {
      const led = tree.rows.filter((t) => !t.noTl), got = await actualsFor(led.flatMap((t) => ["converted", "revenue"].map((metric) => ({ scope: "tl", scopeId: t.tl, metric }))), win, entity);
      for (const t of led) for (const k of ["converted", "revenue"]) check(`target actual of team ${t.tl}, ${k}`, got.get(`tl|${t.tl}|${k}`), t[k]);
    }
    const top = tree.rows[0];
    const one = await time("team", () => runMetric("salesOrg.team", { ...P, tl: top.key }, ctx));
    check(`team "${top.tl}" trend`, sum(one.trend, "converted"), top.converted);
    const brought = await runMetric("patients.list", { ...P, tl: top.key, pageSize: 1 }, ctx);
    check(`patients list of "${top.tl}" = its appointments`, brought.total, top.appointments);
    const none = tree.rows.find((t) => t.noTl);
    if (none) check("patients list with no team leader", (await runMetric("patients.list", { ...P, tl: "none", pageSize: 1 }, ctx)).total, none.appointments);
    check("patients list, anyone recorded", (await runMetric("patients.list", { ...P, agentId: "any", pageSize: 1 }, ctx)).total, f.appointments - tree.unattributed.appointments);
    const a = list.rows[0], d = await time("agent", () => runMetric("salesOrg.agent", { ...P, id: a.id }, ctx));
    check(`agent ${a.name}: by branch = row`, sum(d.byBranch, "converted"), a.converted);
    check(`agent ${a.name}: this month's bar = row`, d.months.at(-1).revenue, a.revenue);
    console.log("ranks", JSON.stringify(d.ranks));
    const perf = await time("performance", () => runMetric("salesOrg.performance", P, ctx));
    check("cohort's last month = agents' converted", perf.cohort.rows.reduce((t, r) => t + r.months[perf.cohort.months.at(-1).key], 0), list.totals.converted);
    const leads = await time("leads", () => runMetric("salesOrg.leads", { from, to }, ctx));
    check("leads = marketing.crmLeads", leads.counts.leads, (await runMetric("marketing.crmLeads", { from, to }, ctx)).total);
    console.log("leads", JSON.stringify(leads.counts));
    const inc = await time("incentives", () => runMetric("salesOrg.incentives", { year: 2026, month: 11 }, ctx));
    console.log("incentives Nov 2026", inc.total, "agents", JSON.stringify(inc.totals));
  }
}
console.log("\n" + times.join(" | "));
console.log(bad ? `\n${bad} differences` : "\nall equal");
await mongoose.disconnect();

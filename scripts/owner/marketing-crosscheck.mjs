// Cross-check (read-only): Marketing pages against the panel's own totals; timings.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/marketing-crosscheck.mjs [from=2026-11-01 to=2026-11-30]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/masterData")).warmup();
const { getDataset, runMetric } = await import("@/lib/owner/registry");
const { marketingOverview } = await import("@/lib/owner/metrics/marketingDept");
const { default: AdSpend } = await import("@/models/AdSpend");
const from = args.from || "2026-11-01", to = args.to || "2026-11-30";
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
let bad = 0, good = 0;
const check = (label, a, b) => { const ok = Math.abs((a || 0) - (b || 0)) < 0.05; if (ok) good++; else bad++; console.log(`${ok ? "ok  " : "DIFF"} ${label}: ${a} vs ${b}`); };
const times = [];
const time = async (label, fn) => { const t = performance.now(); const v = await fn(); times.push(`${label} ${(performance.now() - t) | 0} ms`); return v; };

for (const [entity, branch] of [["ALL", "All"], ["RYAN", "All"], ["LADOLCE", "All"], ["ALL", "Delhi"]]) {
  const ctx = { entity }, P = { from, to, branch }, m = (id, p) => runMetric(id, p, ctx);
  console.log(`\n== ${entity} · ${branch} · ${from}..${to}`);
  const k = await m("marketing.kpis", P), o = await time("overview", () => marketingOverview(P, ctx));
  for (const f of ["spend", "leads", "converted", "revenue", "adPayments"]) check(`overview ${f} = marketing.kpis`, o.kpis[f], k[f]);
  const camps = await time("campaigns", () => m("marketing.campaigns", { ...P, pageSize: 200 }));
  check("Σ campaign spend = overview spend", sum(camps.rows, "spend"), o.kpis.spend);
  check("Σ campaign leads = overview leads", sum(camps.rows, "leads"), o.kpis.leads);
  check("trend spend = overview spend", sum(o.trend, "spend"), o.kpis.spend);
  const pl = await time("platforms", () => m("marketing.platforms", P));
  check("Meta + Google spend = overview", sum(pl.platforms, "spend"), o.kpis.spend);
  for (const x of pl.platforms) check(`${x.platform} ad payments = marketing.kpis(platform)`, x.adPayments, (await m("marketing.kpis", { ...P, platform: x.platform })).adPayments);
  const rec = await time("reconciliation", () => m("marketing.reconciliation", P));
  check("reconciliation entered = overview spend", rec.totals.entered, o.kpis.spend);
  check("reconciliation paid + other = ad payments", rec.totals.paid + rec.otherPayments, o.kpis.adPayments);
  for (const c of camps.rows.slice(0, 5)) {
    const d = await time("campaign", () => m("marketing.campaignDetail", { id: c.id, from, to }));
    for (const f of ["spend", "leads", "converted", "revenue"]) if (branch === "All") check(`${c.name}: page ${f} = grid row`, d.figures[f], c[f]);
    check(`${c.name}: spend log = spend`, sum(d.spendLog, "amount"), d.figures.spend);
  }
  const leads = await m("marketing.campaignLeads", { ...P, pageSize: 1 });
  check("leads list = overview leads", leads.total, o.kpis.leads);
  if (leads.rows[0]) { const l = await time("lead", () => m("marketing.leadDetail", { id: leads.rows[0].id })); check("lead page outcome = list", l.lead.outcome === leads.rows[0].outcome ? 1 : 0, 1); }
  if (entity === "ALL" && branch === "All") {
    const [y, mo] = from.split("-").map(Number), mx = await time("matrix", () => m("marketing.spendMatrix", { year: y, month: mo }));
    const [raw] = await AdSpend.aggregate([{ $match: { date: { $gte: new Date(`${from.slice(0, 7)}-01T00:00:00+05:30`), $lt: new Date(new Date(`${from.slice(0, 7)}-01T00:00:00+05:30`).setUTCMonth(mo)) } } }, { $group: { _id: null, a: { $sum: "$amount" } } }]);
    check("matrix month total = Σ AdSpend of the month", mx.total, raw?.a);
    check("matrix columns = matrix total", sum(mx.days, "total"), mx.total);
    const n = async (id, f) => { let c = 0; for (const r of await getDataset(id).query({ ...P, ...f }, ctx)) c += r ? 1 : 0; return c; };
    check("download: reconciliation", await n("marketing.reconciliation"), rec.rows.length);
    check("download: matrix", await n("marketing.spendMatrix", { year: y, month: mo }), mx.campaigns.length);
    const en = await m("salesOrg.leads", { from, to, pageSize: 1 });
    check("enquiry sources = enquiries", sum(en.sources, "leads"), en.counts.leads);
    check("enquiries = marketing.crmLeads", en.counts.leads, (await m("marketing.crmLeads", { from, to })).total);
    console.log("ad payments", JSON.stringify(o.payments), "| sources", JSON.stringify(en.sources.map((s) => [s.label, s.leads, s.converted])), "| health", JSON.stringify(o.health));
  }
}
console.log("\n" + times.join(" | "));
console.log(bad ? `\n${bad} differences` : `\nall ${good} equal`);
await mongoose.disconnect();

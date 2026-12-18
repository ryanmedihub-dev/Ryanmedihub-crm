// Cross-check (read-only): Home tiles = the department overview tiles for the same period, branch and books.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/home-crosscheck.mjs [from=2026-11-01 to=2026-11-30]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { overview } = await import("@/lib/owner/overview");
const { runMetric } = await import("@/lib/owner/registry");
const { salesOverview } = await import("@/lib/owner/metrics/salesOrg");
const { surgeryOverview } = await import("@/lib/owner/metrics/surgeryDept");
const { clinicOverview } = await import("@/lib/owner/metrics/clinic");
const { marketingOverview } = await import("@/lib/owner/metrics/marketingDept");
const { todayISTKey } = await import("@/lib/dates");
const from = args.from || "2026-11-01", to = args.to || "2026-11-30";

let diffs = 0, n = 0;
const check = (label, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { diffs++; console.log("DIFF", label, JSON.stringify(a), "vs", JSON.stringify(b)); } };
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k]]));

for (const entity of ["ALL", "RYAN", "LADOLCE"]) for (const branch of ["All", "Delhi"]) {
  const ctx = { entity, actor: { name: "qa" } }, P = { from, to, branch }, tag = `${entity}/${branch}`;
  const h = await overview(P, ctx, { today: todayISTKey() });
  const d = (name) => h[name]?.data;
  const [sales, surgery, clinic, marketing, finance, hr, inv] = await Promise.all([
    salesOverview({ ...P, compare: false }, ctx), surgeryOverview(P, ctx), clinicOverview(P, ctx), marketingOverview(P, ctx),
    runMetric("finance.overview", P, ctx), runMetric("hr.overview", P, ctx), runMetric("inventory.overview", { from, to }, ctx),
  ]);
  const money = ["revenue", "cashCollected", "throughFinance", "income", "expenses", "profit", "margin", "cash", "cashBank", "receivablesPending", "payablesPending"];
  check(`${tag} finance tiles`, pick(d("finance"), money), pick(finance.kpis, money));
  check(`${tag} sales money (home = finance)`, d("sales").revenue, finance.kpis.revenue);
  const funnel = ["appointments", "consulted", "converted", "fullyPaid", "surgeryDone", "convertedRate"];
  check(`${tag} patients (home = clinic)`, pick(d("patients"), funnel), pick(clinic.funnel, funnel));
  check(`${tag} sales: total + direct + unattributed + other = appointments`, ["total", "direct", "unattributed", "otherStaff"].reduce((s, k) => s + (sales[k]?.appointments || 0), 0), d("patients").appointments);
  const surg = ["surgeries", "grafts", "waiting", "prpSessions", "scheduled"];
  check(`${tag} surgery`, pick(d("surgery"), surg), pick(surgery.kpis, surg));
  check(`${tag} marketing`, pick(d("marketing"), ["spend", "adPayments", "leads", "converted", "revenue", "roas"]), pick(marketing.kpis, ["spend", "adPayments", "leads", "converted", "revenue", "roas"]));
  check(`${tag} team (home = HR)`, d("team"), hr.headcount);
  check(`${tag} salary pending (home = HR)`, pick(d("payroll"), ["month", "year", "pending", "notRaised"]), pick(hr.salary, ["month", "year", "pending", "notRaised"]));
  if (branch === "All") {
    const stock = ["items", "units", "value", "low", "out", "expired", "expiring30"];
    check(`${tag} inventory`, pick(d("inventory"), stock), pick(inv.kpis ?? inv, stock));
    const collab = await runMetric("collab.overview", { from, to }, ctx);
    const ck = ["appointments", "converted", "revenue", "openCases", "net", "settlements"];
    check(`${tag} collab`, pick(d("collab"), ck), pick(collab.kpis ?? collab, ck));
  }
}
console.log(diffs ? `${diffs} differences of ${n}` : `all ${n} checks equal`);
await mongoose.disconnect();

// Cross-check (read-only): Clinic pages against the panel's own totals and the alert rules; timings.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/clinic-crosscheck.mjs [from=2026-12-01 to=2026-12-17]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { runMetric } = await import("@/lib/owner/registry");
const { clinicOverview, notConvertedCount } = await import("@/lib/owner/metrics/clinic");
const { getRule } = await import("@/lib/owner/alerts/registry");
const { todayISTKey } = await import("@/lib/dates");
const from = args.from || "2026-12-01", to = args.to || "2026-12-17", today = todayISTKey();
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
let bad = 0;
const check = (label, a, b) => { const ok = Math.abs((a || 0) - (b || 0)) < 0.05; if (!ok) bad++; console.log(`${ok ? "ok  " : "DIFF"} ${label}: ${a} vs ${b}`); };
const times = [];
const time = async (label, fn) => { const t = performance.now(); const v = await fn(); times.push(`${label} ${(performance.now() - t) | 0} ms`); return v; };

for (const [entity, branch] of [["ALL", "All"], ["RYAN", "All"], ["LADOLCE", "All"], ["ALL", "Delhi"]]) {
  const ctx = { entity }, P = { from, to, branch }, m = (id, p) => runMetric(id, p, ctx);
  console.log(`\n== ${entity} · ${branch} · ${from}..${to}`);
  const f = await m("patients.funnel", P), day = await m("patients.funnel", { from: today, to: today, branch }), owed = await m("patients.pendingDues", { branch, pageSize: 1 }), s = await m("sales.kpis", P);
  const board = await time("board", () => m("clinic.dayBoard", { branch }));
  check("today's board = Home's appointments", board.totals.booked, day.appointments);
  check("today's board came = Home's", board.totals.came, day.consulted);
  check("today's board converted = Home's", board.totals.converted, day.converted);
  check("board columns add up", sum(board.columns, "booked"), board.totals.booked);
  const cons = await time("consultations", () => m("clinic.consultations", P)), st = await time("consultation stats", () => m("clinic.consultationStats", P));
  check("consultations = came", cons.total, f.consulted);
  for (const k of ["byTechnique", "byCounsellor", "packages"]) { check(`${k} consulted`, sum(st[k], "consulted"), f.consulted); check(`${k} converted`, sum(st[k], "converted"), f.converted); }
  const c = await time("counsellors", () => m("clinic.counsellors", { ...P, pageSize: 200 }));
  check("counsellors' counselled + none = came", c.totals.counselled + c.none.counselled, f.consulted);
  check("counsellors' converted + none = converted", c.totals.converted + c.none.converted, f.converted);
  check("counsellors' money + none = sales.kpis", c.totals.revenue + c.none.revenue, s.revenue);
  const age = await time("dues ageing", () => m("clinic.duesAgeing", { branch })), dues = await time("dues list", () => m("clinic.dues", { branch }));
  for (const [k, v] of [["buckets", age.buckets], ["byBranch", age.byBranch], ["byCounsellor", age.byCounsellor]]) check(`dues ${k} = pendingDues`, sum(v, "amount"), owed.totalAmount);
  check("dues list = pendingDues", dues.total, owed.total);
  const over = await time("overview", () => clinicOverview(P, ctx)), fu = await time("follow-ups", () => m("clinic.followUps", { branch }));
  check("overview follow-ups = the page", over.followUps.count, fu.counts.notConverted);
  check("Home's follow-up count = the page", await time("Home's count", () => notConvertedCount({ branch }, ctx)), fu.counts.notConverted);
  if (entity === "ALL" && branch === "All") {
    console.log("board", JSON.stringify(board.totals), "| no counsellor", JSON.stringify(c.none));
    console.log("dues", JSON.stringify(age.buckets.map((b) => [b.label, b.count, b.amount])));
    const now = new Date(), nc = getRule("clinic.consultedNotConverted"), bk = getRule("clinic.bookingNotCompleted");
    const found = await nc.run({ ...nc.settings, minCount: 1 }, { now }), booked = await bk.run(bk.settings, { now });
    const page = await m("clinic.followUps", { reason: "notConverted", minDays: nc.settings.days, maxDays: nc.settings.lookbackDays }), bookings = await m("clinic.followUps", { reason: "booking", payDays: bk.settings.days });
    check("follow-ups, not converted = the alert rule", page.total, sum(found, "count"));
    check("follow-ups, bookings = the alert rule", bookings.total, sum(booked, "count"));
    check("bookings' money = the alert rule", bookings.pending, sum(booked, "amount"));
    const big = getRule("clinic.highDuesAging"), bigDues = await m("clinic.dues", { minPending: big.settings.minAmount, noPaymentDays: big.settings.days });
    check("dues page from the big-dues alert = the alert rule", bigDues.amount, sum(await big.run(big.settings, { now }), "amount"));
    const { getDataset } = await import("@/lib/owner/registry");
    const rowsOf = async (id, f) => { let n = 0; for await (const r of await getDataset(id).query({ ...P, ...f }, ctx)) n += r ? 1 : 0; return n; };
    check("download: consultations", await rowsOf("clinic.consultations"), cons.total);
    check("download: counsellors", await rowsOf("clinic.counsellors"), c.total);
    check("download: follow-ups", await rowsOf("clinic.followUps"), fu.total);
    check("download: dues", await rowsOf("clinic.dues"), dues.total);
    const stored = await mongoose.connection.db.collection("owneralerts").find({ ruleId: { $in: [nc.id, bk.id] }, status: "open" }).toArray();
    console.log("stored open alerts (last run):", nc.id, sum(stored.filter((a) => a.ruleId === nc.id), "count"), bk.id, sum(stored.filter((a) => a.ruleId === bk.id), "count"));
    console.log("name not recorded:", JSON.stringify(c.rows.find((r) => r.placeholder)), "last in the list:", c.rows.at(-1).placeholder);
    const top = c.rows.find((r) => r.counselled), one = await time("counsellor", () => m("clinic.counsellor", { ...P, id: top.id }));
    for (const k of ["counselled", "converted", "packageValue", "revenue"]) check(`${top.name}: page ${k} = row`, one.figures[k], top[k]);
    check(`${top.name}: by technique`, sum(one.byTechnique, "converted"), top.converted);
    check(`${top.name}: by agent`, sum(one.byAgent, "converted"), top.converted);
    check(`${top.name}: this month's bar`, one.months.at(-1).converted, top.converted);
    check(`${top.name}: this month's money`, one.months.at(-1).revenue, top.revenue);
    console.log("packages", JSON.stringify(one.packages));
  }
}
console.log("\n" + times.join(" | "));
console.log(bad ? `\n${bad} differences` : "\nall equal");
await mongoose.disconnect();

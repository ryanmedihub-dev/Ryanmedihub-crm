// Cross-check (read-only): Surgery pages against the panel's own totals and the alert rules; timings.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/surgery-crosscheck.mjs [from=2026-11-01 to=2026-11-30]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { getDataset, runMetric } = await import("@/lib/owner/registry");
const { surgeryOverview } = await import("@/lib/owner/metrics/surgeryDept");
const { getRule } = await import("@/lib/owner/alerts/registry");
const { todayISTKey } = await import("@/lib/dates");
const { addDays } = await import("@/lib/owner/periods");
const from = args.from || "2026-11-01", to = args.to || "2026-11-30", today = todayISTKey();
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
let bad = 0, good = 0;
const check = (label, a, b) => { const ok = Math.abs((a || 0) - (b || 0)) < 0.05; if (ok) good++; else bad++; console.log(`${ok ? "ok  " : "DIFF"} ${label}: ${a} vs ${b}`); };
const times = [];
const time = async (label, fn) => { const t = performance.now(); const v = await fn(); times.push(`${label} ${(performance.now() - t) | 0} ms`); return v; };

for (const [entity, branch] of [["ALL", "All"], ["RYAN", "All"], ["LADOLCE", "All"], ["ALL", "Delhi"]]) {
  const ctx = { entity }, P = { from, to, branch }, m = (id, p) => runMetric(id, p, ctx);
  console.log(`\n== ${entity} · ${branch} · ${from}..${to}`);
  const k = await m("surgery.kpis", P);
  const st = await time("done stats", () => m("surgery.doneStats", P)), list = await time("done list", () => m("surgery.list", P));
  check("done list = surgery.kpis", list.total, k.surgeries);
  for (const g of ["byTechnique", "byLocation"]) check(`done ${g} = surgery.kpis`, sum(st[g], "surgeries"), k.surgeries);
  check("grafts bands = surgery.kpis", sum(st.grafts, "count"), k.surgeries);
  check("missing details: tile = list", (await m("surgery.list", { ...P, missing: "details" })).total, st.missing);
  check("no doctor: bar = list", (await m("surgery.list", { ...P, doctorId: "none" })).total, st.byDoctor.find((r) => r.key === "none")?.surgeries);
  const week = { from: addDays(to, -6), to, branch }, cal = await time("calendar week", () => m("surgery.schedule", { ...week, all: true }));
  check("calendar week = list of the same range", cal.rows.length, (await m("surgery.schedule", { ...week, pageSize: 10 })).total);
  check("calendar week = surgeries done", cal.counts.done + cal.counts.today, (await m("surgery.kpis", week)).surgeries);
  check("calendar states add up", cal.counts.done + cal.counts.today + cal.counts.scheduled, cal.total);
  const w = await time("waiting", () => m("surgery.waiting", { branch }));
  check("waiting = surgery.kpis", w.total, k.waiting);
  check("waiting reasons add up", w.kinds.surgery + w.kinds.operated + w.kinds.sessions, k.waiting);
  check("waiting ages add up", sum(w.buckets, "count"), k.waiting);
  const team = await time("team", () => m("surgery.teamMembers", { ...P, pageSize: 200 }));
  const a = await time("aftercare", () => m("surgery.aftercare", { branch })), prp = await time("sessions", () => m("surgery.prpSessions", P));
  check("aftercare list = its tile", a.total, a.sessions.none);
  check("sessions = surgery.kpis", prp.summary.total, k.prpSessions);
  const over = await time("overview", () => surgeryOverview(P, ctx));
  check("overview trend = surgery.kpis", sum(over.trend, "surgeries"), k.surgeries);
  if (entity === "ALL" && branch === "All") {
    console.log("waiting", JSON.stringify(w.kinds), JSON.stringify(w.buckets.map((b) => [b.label, b.count])), "| aftercare", JSON.stringify(a.sessions), JSON.stringify(a.wash), "| team", team.total, "others:", team.rows.filter((r) => r.placeholder).map((r) => `${r.name} ${r.surgeries}`).join(", "));
    const staff = await m("team.performance", { from, to, as: "surgery", limit: 500 }), of = new Map(staff.rows.map((r) => [r.id, r]));
    check("team surgeries = the staff pages", sum(team.rows.filter((r) => of.has(r.id)), "surgeries"), sum(staff.rows, "surgeries"));
    check("team grafts = the staff pages", sum(team.rows.filter((r) => of.has(r.id)), "grafts"), sum(staff.rows, "grafts"));
    const top = team.rows[0], one = await time("member", () => m("surgery.memberDetail", { ...P, id: top.id }));
    check(`${top.name}: page = row`, one.figures.surgeries, top.surgeries);
    check(`${top.name}: grafts = row`, one.figures.grafts, top.grafts);
    for (const s of one.slots) check(`${top.name}: ${s.label}`, s.count, top[s.key]);
    const now = new Date(), wait = getRule("surgery.bookedNoDate"), miss = getRule("surgery.doneNoDetails"), noTeam = getRule("surgery.tomorrowNoTeam");
    check("waiting from the alert = the alert rule", (await m("surgery.waiting", { olderThan: wait.settings.days })).total, sum((await wait.run(wait.settings, { now })).map((f) => ({ n: f.items.length + (f.more || 0), c: f.count })).map((x) => ({ v: x.c ?? x.n })), "v"));
    const found = await miss.run(miss.settings, { now });
    check("missing details from the alert = the alert rule", (await m("surgery.list", { from: addDays(today, -miss.settings.lookbackDays), to: addDays(today, -1), missing: "details" })).total, found.reduce((t, f) => t + (f.count ?? f.items.length), 0));
    console.log("missing-details alerts by branch:", found.map((f) => `${f.scope}${f.entity === "LADOLCE" ? " (La Dolce)" : ""} ${f.count ?? f.items.length}`).join(", "), "| tomorrow without a doctor:", (await noTeam.run({}, { now })).length);
    const n = async (id, f) => { let c = 0; for await (const r of await getDataset(id).query({ ...P, ...f }, ctx)) c += r ? 1 : 0; return c; };
    check("download: waiting", await n("surgery.waiting"), w.total);
    check("download: team", await n("surgery.team"), team.total);
    check("download: sessions", await n("surgery.sessions"), prp.total);
    check("download: aftercare", await n("surgery.aftercare"), a.total);
    check("download: schedule", await n("surgery.schedule"), (await m("surgery.schedule", { ...P, pageSize: 1 })).total);
    const T = { from: `${today.slice(0, 8)}01`, to: today }, q = await time("quality", () => m("surgery.quality", T));
    check("download: quality", await n("surgery.quality", T), q.total);
    check("ratings add up", sum(q.ratings, "count"), q.reviews);
    console.log("quality", JSON.stringify({ reviews: q.reviews, average: q.average, ratings: q.ratings, failed: q.failed, running: q.running, doctors: q.byDoctor, issues: q.issues.slice(0, 3) }));
  }
}
console.log("\n" + times.join(" | "));
console.log(bad ? `\n${bad} differences` : `\nall ${good} equal`);
await mongoose.disconnect();

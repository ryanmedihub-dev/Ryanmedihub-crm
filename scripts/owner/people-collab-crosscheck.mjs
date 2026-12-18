// Part 11 checks, READ-ONLY (cache off, nothing written):
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/people-collab-crosscheck.mjs [from] [to]
// 1. Each collab city: the clinic page balance and the balance statement's closing = collab.byClinic balance.
// 2. Payroll paging: pages 1..n = all rows once, no duplicates; totals the same on every page = the unpaged figure.
// 3. Hiring board column counts = hr.byGroup (groupBy status); Selected + Joined = Selected.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 8 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { runMetric } = await import("@/lib/owner/registry");
const { payroll } = await import("@/lib/owner/metrics/team");
const { todayISTKey } = await import("@/lib/dates");
const { addDays } = await import("@/lib/owner/periods");

const lastMonthEnd = addDays(`${todayISTKey().slice(0, 7)}-01`, -1);
const from = process.argv[2] || `${lastMonthEnd.slice(0, 7)}-01`, to = process.argv[3] || lastMonthEnd;
const r2 = (n) => Math.round((n || 0) * 100) / 100;
let failed = 0, ran = 0;
const eq = (label, a, b) => { ran += 1; const ok = JSON.stringify(typeof a === "number" ? r2(a) : a) === JSON.stringify(typeof b === "number" ? r2(b) : b); if (!ok) failed += 1; console.log(`${ok ? "ok  " : "DIFF"} ${label}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };

for (const entity of ["ALL", "RYAN", "LADOLCE"]) {
  globalThis.__session = { user: { role: "super-admin", branch: "All", activeEntity: entity } };
  const ctx = { entity, actor: { name: "crosscheck" } };
  const run = (id, p) => runMetric(id, p, ctx);
  const { rows: cities } = await run("collab.byClinic", { from, to });
  for (const c of cities) {
    const [page, st] = await Promise.all([run("collab.clinicDetail", { from, to, clinic: c.key }), run("collab.balanceStatement", { clinic: c.key })]);
    eq(`${entity} ${c.key} clinic page balance = byClinic`, page.net, c.net);
    eq(`${entity} ${c.key} statement closing = byClinic`, st.rows.length ? st.rows.at(-1).balance : 0, c.net);
  }

  const [y, m] = to.split("-").map(Number);
  const full = await payroll({ month: m, year: y }, ctx);
  for (const only of [undefined, "notRaised"]) {
    const want = full.rows.filter((r) => !only || r.notRaised);
    const seen = [];
    let total = 0, pages = 0;
    for (let page = 1; ; page += 1) {
      const r = await run("team.payroll", { month: m, year: y, page, pageSize: 50, ...(only && { only }) });
      total = r.total; pages += 1;
      eq(`${entity} payroll${only ? " not raised" : ""} page ${page} totals unchanged`, r.totals, full.totals);
      seen.push(...r.rows.map((x) => `${x.id}|${x.notRaised}`));
      if (page * 50 >= r.total) break;
    }
    eq(`${entity} payroll${only ? " not raised" : ""}: ${pages} pages = all ${want.length} rows`, seen.length, want.length);
    eq(`${entity} payroll${only ? " not raised" : ""}: total = rows`, total, want.length);
    eq(`${entity} payroll${only ? " not raised" : ""}: no duplicates`, new Set(seen).size, seen.length);
    eq(`${entity} payroll${only ? " not raised" : ""}: same rows in the same order`, seen.join(","), want.map((x) => `${x.id}|${x.notRaised}`).join(","));
  }
}

globalThis.__session = { user: { role: "super-admin", branch: "All", activeEntity: "ALL" } };
const ctx = { entity: "ALL", actor: { name: "crosscheck" } };
const [board, groups] = await Promise.all([runMetric("hr.pipeline", { from, to, cards: 1 }, ctx), runMetric("hr.byGroup", { from, to, groupBy: "status" }, ctx)]);
const col = (k) => board.columns.find((c) => c.key === k).count;
const grp = (k) => groups.rows.find((r) => r.key === k)?.count || 0;
for (const k of ["Applied", "Interview Scheduled", "Rejected", "On Hold"]) eq(`hiring board ${k} = byGroup`, col(k), grp(k));
eq("hiring board Selected + Joined = byGroup Selected", col("Selected") + col("Joined"), grp("Selected"));
eq("hiring board all columns = all candidates", board.columns.reduce((s, c) => s + c.count, 0) + board.other, groups.rows.reduce((s, r) => s + r.count, 0));

console.log(failed ? `${failed} of ${ran} checks differ` : `all ${ran} checks equal`);
await mongoose.disconnect();
process.exit(failed ? 1 : 0);

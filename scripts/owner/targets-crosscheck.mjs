// Cross-check (read-only): target actuals = the panel's own figures for the same scope and month.
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/targets-crosscheck.mjs [year=2026 month=11 books=ALL]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { actualsFor, monthWindow, scopeItems } = await import("@/lib/owner/metrics/targets");
const { runMetric } = await import("@/lib/owner/registry");
const year = Number(args.year || 2026), month = Number(args.month || 11), books = args.books || "ALL";
const win = monthWindow(year, month);
const items = await scopeItems();
const ctx = { entity: books };

// Pretend every main branch, the company, 5 agents, 3 counsellors and 2 TLs have every target.
const all = (scope, list) => list.flatMap((i) => ["appointments", "consulted", "converted", "revenue", "cashCollected", "surgeries", "newPatients"].map((metric) => ({ scope, scopeId: i.id, metric })));
const targets = [...all("company", items.company), ...all("branch", items.branch.slice(0, 5)), ...all("agent", items.agent.slice(0, 5)), ...all("counsellor", items.counsellor.slice(0, 3)), ...all("tl", items.tl.slice(0, 2))];
let t = Date.now();
const got = await actualsFor(targets, win, books);
console.log(`actualsFor ${year}-${month} ${books}: ${targets.length} targets in ${Date.now() - t} ms`);

let bad = 0;
const check = (label, a, b) => { const ok = Math.abs((a || 0) - (b || 0)) < 0.01; if (!ok) bad++; console.log(`${ok ? "ok  " : "DIFF"} ${label}: target actual ${a} vs metric ${b}`); };
const P = { from: win.from, to: win.to };
for (const b of items.branch.slice(0, 5)) {
  const [s, f, sg] = await Promise.all([runMetric("sales.kpis", { ...P, branch: b.id }, ctx), runMetric("patients.funnel", { ...P, branch: b.id }, ctx), runMetric("surgery.kpis", { ...P, branch: b.id }, ctx)]);
  check(`${b.id} revenue`, got.get(`branch|${b.id}|revenue`), s.revenue);
  check(`${b.id} cash`, got.get(`branch|${b.id}|cashCollected`), s.cashCollected);
  check(`${b.id} converted`, got.get(`branch|${b.id}|converted`), f.converted);
  check(`${b.id} surgeries`, got.get(`branch|${b.id}|surgeries`), sg.surgeries);
}
const s = await runMetric("sales.kpis", { ...P, branch: "All" }, ctx);
check("company revenue", got.get("company||revenue"), s.revenue);
for (const a of items.agent.slice(0, 5)) {
  const r = await runMetric("sales.byGroup", { ...P, branch: "All", groupBy: "agent", agentId: a.id }, ctx);
  check(`agent ${a.name} revenue`, got.get(`agent|${a.id}|revenue`), r.rows.find((x) => x.key === a.id)?.revenue || 0);
}
for (const tl of items.tl.slice(0, 2)) {
  const members = items.agent.filter((a) => a.tl === tl.id).length;
  console.log(`tl ${tl.name}: ${members} agents, converted ${got.get(`tl|${tl.id}|converted`)}, revenue ${got.get(`tl|${tl.id}|revenue`)}`);
}
console.log(bad ? `${bad} differences` : "all equal");
await mongoose.disconnect();

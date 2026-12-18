// Fixes 02 phase 5.1 (READ-ONLY): which DB commands make the slow owner metrics slow, and their plans.
//
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/explain-slow.mjs [top=10]
//
// Runs the slow metrics (This month, all branches, Combined) with command monitoring, takes the slowest
// aggregate / find / distinct / count commands, and runs explain("executionStats") on each one:
// docs examined vs returned and the winning plan (IXSCAN = index used, COLLSCAN = whole collection).
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
const top = Number(Object.fromEntries(process.argv.slice(2).map((a) => a.split("="))).top || 10);

const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 20, monitorCommands: true });
let current = null;
const started = new Map(), seen = [];
const client = mongoose.connection.getClient();
client.on("commandStarted", (e) => current && started.set(e.requestId, { metric: current, name: e.commandName, cmd: e.command }));
client.on("commandSucceeded", (e) => { const s = started.get(e.requestId); if (s) seen.push({ ...s, ms: e.duration }); });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
console.log = () => {};
const say = (s) => process.stdout.write(s + "\n");
const { runMetric } = await import("@/lib/owner/registry");
const { resolvePreset } = await import("@/lib/owner/periods");
const ctx = { entity: "ALL" };
const P = { ...resolvePreset("thisMonth"), branch: "All" };
const METRICS = [["finance.overview", P], ["branches.list", { from: P.from, to: P.to }], ["finance.closeBookOverview", P], ["surgery.kpis", P], ["team.tlTeams", P], ["team.headcount", { branch: "All" }], ["sales.kpis", P], ["patients.funnel", P]];
for (const [id, p] of METRICS) { await runMetric(id, p, ctx); current = id; await runMetric(id, p, ctx); current = null; } // warm, then record

const EXPLAINABLE = ["aggregate", "find", "distinct", "count"];
const slow = seen.filter((s) => EXPLAINABLE.includes(s.name)).sort((a, b) => b.ms - a.ms).slice(0, top);
const db = mongoose.connection.db;
const planOf = (p) => (!p ? "" : p.inputStage ? `${p.stage} ← ${planOf(p.inputStage)}` : p.inputStages ? `${p.stage}(${p.inputStages.map(planOf).join(", ")})` : `${p.stage}${p.indexName ? ` ${p.indexName}` : ""}`);
const statsOf = (x) => x.executionStats || x.stages?.[0]?.$cursor?.executionStats || x.shards && Object.values(x.shards)[0]?.executionStats || x.stages?.find?.((s) => s.$cursor)?.$cursor?.executionStats;
const winningOf = (x) => x.queryPlanner?.winningPlan || x.stages?.[0]?.$cursor?.queryPlanner?.winningPlan || x.stages?.find?.((s) => s.$cursor)?.$cursor?.queryPlanner?.winningPlan;

say("| # | Metric | Command | Collection | ms | First $match / filter | Docs examined | Keys examined | Returned | Winning plan |");
say("|---|---|---|---|---|---|---|---|---|---|");
let i = 0;
for (const s of slow) {
  i++;
  const coll = s.cmd[s.name];
  const { lsid, $clusterTime, $db, txnNumber, signature, ...cmd } = s.cmd; // eslint-disable-line no-unused-vars
  let ex;
  try { ex = await db.command({ explain: cmd, verbosity: "executionStats" }); } catch (e) { say(`| ${i} | ${s.metric} | ${s.name} | ${coll} | ${Math.round(s.ms)} | explain failed: ${e.message} | | | | |`); continue; }
  const st = statsOf(ex) || {};
  const plan = planOf(winningOf(ex)?.queryPlan || winningOf(ex)) || "?";
  const filter = JSON.stringify(s.cmd.pipeline?.[0]?.$match || s.cmd.filter || s.cmd.query || {}).replace(/\|/g, "/").slice(0, 140);
  say(`| ${i} | ${s.metric} | ${s.name} | ${coll} | ${Math.round(s.ms)} | \`${filter}\` | ${st.totalDocsExamined ?? "?"} | ${st.totalKeysExamined ?? "?"} | ${st.nReturned ?? "?"} | ${plan} |`);
}
await mongoose.disconnect();

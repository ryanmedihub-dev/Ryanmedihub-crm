// Runs every alert rule against the database and prints findings, time and 2 sample titles per rule.
// Read-only: nothing is stored (the runner's upsert is not called).
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/alerts-dry-run.mjs [now=2026-12-17T14:00:00Z]
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 10 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { RULES } = await import("@/lib/owner/alerts/registry");
const now = args.now ? new Date(args.now) : new Date();

const rows = [];
for (const rule of RULES) {
  const t = Date.now();
  try {
    const found = await rule.run(rule.settings, { entity: "ALL", now });
    rows.push({ id: rule.id, findings: found.length, ms: Date.now() - t, samples: found.slice(0, 2).map((f) => `${f.severity}: ${f.title}`).join(" / ") });
  } catch (e) {
    rows.push({ id: rule.id, findings: "ERROR", ms: Date.now() - t, samples: e.message });
  }
}
console.log(`Alerts dry run at ${now.toISOString()}\n`);
console.log("| Rule | Findings | ms | Samples |\n|---|---|---|---|");
for (const r of rows) console.log(`| ${r.id} | ${r.findings} | ${r.ms} | ${r.samples.replace(/\|/g, "/")} |`);
await mongoose.disconnect();

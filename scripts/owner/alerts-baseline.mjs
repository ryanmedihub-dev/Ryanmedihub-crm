// Fixes 02 phase 3: "Start fresh" for the owner alerts. DRY RUN by default (reads only).
//
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/alerts-baseline.mjs           # counts
//   node --env-file=.env --import ./scripts/entity/alias-loader.mjs scripts/owner/alerts-baseline.mjs --apply   # writes
//
// --apply: acks every item that matches now (OwnerAlertAck, reason "baseline"), re-runs the alerts,
// resolves what is still open / snoozed, stores alerts:baseline. Same code as the "Start fresh" button.
// Undo: delete the OwnerAlertAck docs with reason "baseline" (the next run raises the alerts again).
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const apply = process.argv.includes("--apply");
const { default: mongoose } = await import("mongoose");
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 8 });
globalThis.mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) };
await (await import("@/lib/legacySettlements")).loadLegacySettlements(mongoose.connection.db);
await (await import("@/lib/masterData")).warmup();
const { baselineAlerts } = await import("@/lib/owner/alerts/run");
const { summary } = await import("@/lib/owner/alerts/store");

const before = await summary("ALL");
console.log(`Open alerts before: ${before.total.critical} critical, ${before.total.warning} warning, ${before.total.info} info (bell ${before.badge})`);
const r = await baselineAlerts({ name: "alerts-baseline script", email: "" }, { apply });
console.table(r.rules.map((x) => ({ rule: x.id, ok: x.ok, items: x.items ?? "", findings: x.findings ?? "", error: x.error || "" })));
console.log(`Items matching now: ${r.items}. Open or snoozed alert docs: ${r.openBefore}.`);
if (apply) {
  const after = await summary("ALL");
  console.log(`Acks written: ${r.acksWritten}. Resolved: ${r.resolved}. Open after: ${r.openAfter}.`);
  console.log(`Open alerts after: ${after.total.critical} critical, ${after.total.warning} warning, ${after.total.info} info (bell ${after.badge})`);
} else console.log("Dry run: nothing written. Add --apply to write.");
await mongoose.disconnect();
